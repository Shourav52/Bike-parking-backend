"""
Talks to the Node.js backend (NFR-16) and keeps events safe when the network drops (NFR-08).

POST /api/events with header x-service-key. If the backend cannot be reached, the event is saved
as a JSON file in buffer/ with its real detected_at time, and sent again later.
"""
import base64
import glob
import json
import os
import time
import uuid
from datetime import datetime, timezone

import cv2
import requests

from preprocess import resize_max


class BackendClient:
    def __init__(self, base_url, service_key, buffer_dir):
        self.base_url = base_url
        self.headers = {"x-service-key": service_key, "Content-Type": "application/json"}
        self.buffer_dir = buffer_dir
        os.makedirs(buffer_dir, exist_ok=True)

    def get_gates(self):
        res = requests.get(f"{self.base_url}/api/gates", headers=self.headers, timeout=10)
        res.raise_for_status()
        return res.json()["items"]

    def resolve_gate(self, name_or_id):
        """Finds a gate by its id or name (case-insensitive). Gates are records in the database (NFR-13)."""
        gates = self.get_gates()
        for g in gates:
            if g["_id"] == name_or_id or g["gate_name"].lower() == name_or_id.lower():
                if not g.get("is_active", True):
                    raise SystemExit(f'Gate "{g["gate_name"]}" is not active')
                return g
        names = ", ".join(f'"{g["gate_name"]}"' for g in gates)
        raise SystemExit(f'Gate "{name_or_id}" not found. Available gates: {names}')

    @staticmethod
    def encode_image(image):
        if image is None:
            return None
        ok, buf = cv2.imencode(".jpg", resize_max(image, 640), [cv2.IMWRITE_JPEG_QUALITY, 85])
        return base64.b64encode(buf.tobytes()).decode("ascii") if ok else None

    def build_event(self, gate_id, reading):
        return {
            "plate_number": reading.plate,
            "raw_text": reading.raw_text,
            "confidence": reading.confidence,
            "gate_id": gate_id,
            "image_base64": self.encode_image(reading.plate_image),
            "detected_at": datetime.now(timezone.utc).isoformat(),
        }

    def _post(self, event):
        res = requests.post(f"{self.base_url}/api/events", headers=self.headers, data=json.dumps(event), timeout=15)
        if res.status_code >= 500:
            raise requests.ConnectionError(f"server error {res.status_code}")
        try:
            return res.status_code, res.json()
        except ValueError:
            return res.status_code, {"message": res.text[:200]}

    def send(self, event):
        """Sends one event. Returns the backend's answer, or {'outcome': 'BUFFERED'} if offline."""
        try:
            status, body = self._post(event)
            if status >= 400:
                return {"outcome": "REJECTED", "message": body.get("message", f"HTTP {status}")}
            return body
        except (requests.ConnectionError, requests.Timeout):
            path = os.path.join(self.buffer_dir, f"{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(event, f)
            return {"outcome": "BUFFERED", "message": "backend not reachable, saved to buffer/"}

    def flush_buffer(self):
        """Sends saved events in the order they were captured. Returns how many were sent."""
        sent = 0
        for path in sorted(glob.glob(os.path.join(self.buffer_dir, "*.json"))):
            with open(path, encoding="utf-8") as f:
                event = json.load(f)
            try:
                status, body = self._post(event)
            except (requests.ConnectionError, requests.Timeout):
                break  # still offline, try again later
            os.remove(path)
            sent += 1
            print(f"  [buffer] sent saved event {event.get('plate_number')!r}: {body.get('outcome', body.get('message'))}")
        return sent
