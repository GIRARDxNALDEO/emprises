"""Relay a Windows COM NMEA stream to an Emprises phone session."""
import argparse
import base64
import getpass
import hashlib
import json
import os
import re
import time
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from websockets.sync.client import connect

CODE = re.compile(r"[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]")


def b64(data):
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def pairing(code):
    if not CODE.fullmatch(code):
        raise ValueError("Code de liaison invalide. Copier le code généré par Emprises.")
    topic = "realtime:gnss-" + b64(hashlib.sha256(("emprises-gnss-v1:" + code).encode()).digest())
    return topic, AESGCM(base64.urlsafe_b64decode(code + "="))


def packet(cipher, lines, now_ms):
    iv = os.urandom(12)
    text = json.dumps({"at": now_ms, "lines": "\n".join(lines)}).encode()
    return {"iv": b64(iv), "data": b64(cipher.encrypt(iv, text, None))}


class Broker:
    def __init__(self, socket, topic):
        self.socket = socket
        self.topic = topic
        self.reference = 0

    def receive(self, timeout):
        frame = self.socket.recv(timeout=timeout)
        if isinstance(frame, bytes):
            kind, topic_len, event_len, meta_len, encoding = frame[:5]
            offset = 5 + topic_len
            if kind == 4 and encoding == 1:
                event = frame[offset:offset + event_len].decode()
                payload = json.loads(frame[offset + event_len + meta_len:])
                return None, "broadcast", {"event": event, "payload": payload}
            return None, "", {}
        _, ref, _, event, payload = json.loads(frame)
        return ref, event, payload

    def send(self, topic, event, payload, join_ref):
        self.reference += 1
        ref = str(self.reference)
        self.socket.send(json.dumps([join_ref, ref, topic, event, payload]))
        return ref

    def await_reply(self, ref):
        deadline = time.monotonic() + 8
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("Le relais GNSS n’a pas confirmé la connexion.")
            reply_ref, event, payload = self.receive(remaining)
            if event == "phx_reply" and reply_ref == ref:
                if payload.get("status") != "ok":
                    reason = payload.get("response", {}).get("reason", "raison inconnue")
                    raise RuntimeError(f"Le relais GNSS a refusé la requête ({reason}).")
                return

    def join(self, ack=False):
        ref = self.send(self.topic, "phx_join", {"config": {
            "private": False, "broadcast": {"ack": ack, "self": False},
            "presence": {"enabled": False}, "postgres_changes": [],
        }}, "1")
        self.await_reply(ref)

    def heartbeat(self):
        self.await_reply(self.send("phoenix", "heartbeat", {}, None))

    def publish(self, encrypted):
        self.reference += 1
        ref = str(self.reference)
        fields = [b"1", ref.encode(), self.topic.encode(), b"gnss", b""]
        header = bytes([3, *(len(part) for part in fields), 1])
        self.socket.send(header + b"".join(fields) + json.dumps(encrypted).encode())
        return ref


def relay(source, broker, cipher):
    buffer = b""
    lines = []
    sent = time.monotonic()
    heartbeat = sent
    while True:
        buffer += source.read(source.in_waiting or 1)
        *frames, buffer = buffer.split(b"\n")
        buffer = buffer[-4096:]
        for frame in frames:
            frame = frame.strip()
            if frame.startswith(b"$") and 9 <= len(frame) <= 512:
                lines.append(frame.decode("ascii", errors="ignore"))
        now = time.monotonic()
        if lines and (now - sent >= 0.1 or len(lines) >= 8):
            for start in range(0, len(lines), 16):
                broker.publish(packet(cipher, lines[start:start + 16], time.time_ns() / 1_000_000))
            lines.clear()
            sent = now
        if now - heartbeat >= 20:
            broker.heartbeat()
            heartbeat = now


def main():
    import serial
    from serial.tools import list_ports

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", help="Port série Bluetooth sortant, ex. COM9")
    parser.add_argument("--baud", type=int, help="Débit du port série")
    options = parser.parse_args()
    settings = json.loads(Path(__file__).with_name("relais.json").read_text(encoding="utf-8"))
    project = urlsplit(settings["url"])
    endpoint = f"wss://{project.netloc}/realtime/v1/websocket?" + urlencode({"apikey": settings["key"], "vsn": "2.0.0"})

    print("Passerelle GNSS Emprises")
    print("Ports Windows disponibles :")
    for item in list_ports.comports():
        print(f"  {item.device} · {item.description}")
    port = options.port or input("Port Bluetooth sortant [COM9] : ").strip() or "COM9"
    baud = options.baud or int(input("Débit [9600] : ").strip() or "9600")
    code = getpass.getpass("Code de liaison Emprises (la saisie reste masquée) : ").strip()
    topic, cipher = pairing(code)

    while True:
        try:
            with serial.Serial(port, baud, timeout=0.15) as source, connect(endpoint, open_timeout=10, close_timeout=2) as socket:
                broker = Broker(socket, topic)
                broker.join()
                print(f"{port} ouvert. Relais connecté. Envoi à la réception des trames NMEA.")
                relay(source, broker, cipher)
        except (serial.SerialException, OSError, RuntimeError) as error:
            # Avoid printing network exceptions containing the connection URL.
            detail = str(error) if isinstance(error, serial.SerialException) else type(error).__name__
            print(f"Connexion interrompue ({detail}). Nouvel essai dans 3 secondes.")
            time.sleep(3)
        except Exception as error:
            if type(error).__module__.startswith("websockets."):
                print(f"Relais indisponible ({type(error).__name__}). Nouvel essai dans 3 secondes.")
                time.sleep(3)
            else:
                raise


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nPasserelle arrêtée.")
    except ValueError as error:
        print(error)
