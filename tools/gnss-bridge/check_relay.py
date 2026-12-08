"""Check an encrypted GNSS message against the hosted Realtime service."""
import base64
import json
import os
import time
from urllib.parse import urlencode, urlsplit

from bridge import Publisher, b64, packet, pairing
from websockets.sync.client import connect

project = urlsplit(os.environ["VITE_SUPABASE_URL"])
key = os.environ["VITE_SUPABASE_PUBLISHABLE_KEY"]
socket_url = f"wss://{project.netloc}/realtime/v1/websocket?" + urlencode({"apikey": key, "vsn": "2.0.0"})
topic, cipher = pairing(b64(os.urandom(32)))
publisher = Publisher(project.netloc, key, topic)
with connect(socket_url, open_timeout=10) as receiver:
    receiver.send(json.dumps(["1", "1", "realtime:" + topic, "phx_join", {"config": {
        "private": False, "broadcast": {"ack": False, "self": False},
        "presence": {"enabled": False}, "postgres_changes": [],
    }}]))
    while True:
        frame = receiver.recv(timeout=8)
        if isinstance(frame, str):
            _, ref, _, event, payload = json.loads(frame)
            if ref == "1" and event == "phx_reply":
                assert payload["status"] == "ok", "Le relais a refusé la souscription."
                break
    time.sleep(1)
    payload = packet(cipher, ["$GNTEST,EMPRISES"], time.time_ns() / 1_000_000)
    try:
        publisher.publish(payload)
    finally:
        publisher.close()
    deadline = time.monotonic() + 10
    while True:
        frame = receiver.recv(timeout=max(0, deadline - time.monotonic()))
        if isinstance(frame, bytes):
            kind, topic_len, event_len, meta_len, encoding = frame[:5]
            offset = 5 + topic_len
            if kind != 4 or encoding != 1 or frame[offset:offset + event_len] != b"gnss":
                continue
            encrypted = json.loads(frame[offset + event_len + meta_len:])
        else:
            _, _, _, event, message = json.loads(frame)
            if event != "broadcast" or message["event"] != "gnss":
                continue
            encrypted = message["payload"]
        assert encrypted == payload
        plain = cipher.decrypt(base64.urlsafe_b64decode(encrypted["iv"]), base64.urlsafe_b64decode(encrypted["data"] + "==="), None)
        assert json.loads(plain)["lines"] == "$GNTEST,EMPRISES"
        break
print("Passerelle GNSS : transmission chiffrée vérifiée sur le relais.")
