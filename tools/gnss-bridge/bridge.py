"""Relay a Windows COM NMEA stream to an Emprises phone session."""
import argparse
import base64
import getpass
import hashlib
import http.client
import json
import os
import re
import time
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

CODE = re.compile(r"[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]")


def b64(data):
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def pairing(code):
    if not CODE.fullmatch(code):
        raise ValueError("Code de liaison invalide. Copier le code généré par Emprises.")
    topic = "gnss-" + b64(hashlib.sha256(("emprises-gnss-v1:" + code).encode()).digest())
    return topic, AESGCM(base64.urlsafe_b64decode(code + "="))


def packet(cipher, lines, now_ms):
    iv = os.urandom(12)
    text = json.dumps({"at": now_ms, "lines": "\n".join(lines)}).encode()
    return {"iv": b64(iv), "data": b64(cipher.encrypt(iv, text, None))}


class Publisher:
    def __init__(self, host, key, topic):
        self.connection = http.client.HTTPSConnection(host, timeout=8)
        self.path = "/realtime/v1/api/broadcast/" + topic + "/events/gnss"
        self.headers = {"apikey": key, "Content-Type": "application/json"}

    def publish(self, encrypted):
        self.connection.request("POST", self.path, json.dumps(encrypted), self.headers)
        response = self.connection.getresponse()
        response.read()
        if response.status != 202:
            raise OSError(f"Relais GNSS : code HTTP {response.status}.")

    def close(self):
        self.connection.close()


def relay(source, broker, cipher):
    buffer = b""
    lines = []
    sent = time.monotonic()
    while True:
        buffer += source.read(source.in_waiting or 1)
        *frames, buffer = buffer.split(b"\n")
        buffer = buffer[-4096:]
        for frame in frames:
            frame = frame.strip()
            if frame.startswith(b"$") and 9 <= len(frame) <= 512:
                lines.append(frame.decode("ascii", errors="ignore"))
        now = time.monotonic()
        if lines and (now - sent >= 0.2 or len(lines) >= 8):
            for start in range(0, len(lines), 16):
                broker.publish(packet(cipher, lines[start:start + 16], time.time_ns() / 1_000_000))
            lines.clear()
            sent = now


def main():
    import serial
    from serial.tools import list_ports

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", help="Port série Bluetooth sortant, ex. COM9")
    parser.add_argument("--baud", type=int, help="Débit du port série")
    options = parser.parse_args()
    settings = json.loads(Path(__file__).with_name("relais.json").read_text(encoding="utf-8"))
    project = urlsplit(settings["url"])

    print("Passerelle GNSS Emprises")
    print("Ports Windows disponibles :")
    for item in list_ports.comports():
        print(f"  {item.device} · {item.description}")
    port = options.port or input("Port Bluetooth sortant [COM9] : ").strip() or "COM9"
    baud = options.baud or int(input("Débit [9600] : ").strip() or "9600")
    code = getpass.getpass("Code de liaison Emprises (la saisie reste masquée) : ").strip()
    topic, cipher = pairing(code)

    while True:
        publisher = Publisher(project.netloc, settings["key"], topic)
        try:
            with serial.Serial(port, baud, timeout=0.15) as source:
                print(f"{port} ouvert. Envoi au relais dès réception des trames NMEA.")
                relay(source, publisher, cipher)
        except (serial.SerialException, OSError, http.client.HTTPException) as error:
            print(f"Connexion interrompue ({error}). Nouvel essai dans 3 secondes.")
            time.sleep(3)
        finally:
            publisher.close()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nPasserelle arrêtée.")
    except ValueError as error:
        print(error)
