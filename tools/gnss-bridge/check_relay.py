"""Check the Windows producer against the real Realtime service with synthetic data."""
import base64
import json
import os
import time
from urllib.parse import urlencode, urlsplit

from bridge import Broker, b64, packet, pairing
from websockets.sync.client import connect

project = urlsplit(os.environ["VITE_SUPABASE_URL"])
endpoint = f"wss://{project.netloc}/realtime/v1/websocket?" + urlencode({
    "apikey": os.environ["VITE_SUPABASE_PUBLISHABLE_KEY"], "vsn": "2.0.0",
})
topic, cipher = pairing(b64(os.urandom(32)))
with connect(endpoint, open_timeout=10) as sender, connect(endpoint, open_timeout=10) as receiver:
    producer, observer = Broker(sender, topic), Broker(receiver, topic)
    observer.join()
    producer.join(ack=True)
    payload = packet(cipher, ["$GNTEST,EMPRISES"], time.time_ns() / 1_000_000)
    import base64

    deadline = time.monotonic() + 10
    while True:
        _, event, message = observer.receive(max(0, deadline - time.monotonic()))
        if event == "broadcast" and message.get("event") == "gnss":
            encrypted = message["payload"]
            assert encrypted == payload
            plain = cipher.decrypt(base64.urlsafe_b64decode(encrypted["iv"]), base64.urlsafe_b64decode(encrypted["data"] + "==="), None)
            assert json.loads(plain)["lines"] == "$GNTEST,EMPRISES"
            break
print("Passerelle GNSS : transmission chiffrée vérifiée sur le relais.")
