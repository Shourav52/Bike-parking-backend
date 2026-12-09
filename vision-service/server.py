"""
Plate reader as a small HTTP service, used by the website's "Gate camera" page (FR-08, NFR-16).

The Node.js backend sends a camera frame here, this service finds and reads the plate and answers
with the reading. The backend then records the entry/exit exactly like other detections.

    python server.py            # listens on http://localhost:8000

POST /read   header x-service-key: <VISION_SERVICE_KEY>
             body   {"image_base64": "<JPEG>"}
             reply  {"found": true, "plate": "...", "raw_text": "...", "confidence": 0.86,
                     "well_formed": true, "seconds": 1.1, "plate_image_base64": "<JPEG>"}
GET  /health -> {"ok": true}
"""
import base64
import hmac
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import cv2
import numpy as np

import config
from backend_client import BackendClient

PORT = int(os.environ.get("PORT") or os.environ.get("VISION_PORT") or "8000")
# 127.0.0.1 on a laptop; 0.0.0.0 inside the Hugging Face / Docker container (set VISION_HOST).
HOST = os.environ.get("VISION_HOST", "127.0.0.1")
MAX_BODY = 8 * 1024 * 1024
_lock = threading.Lock()  # the models handle one image at a time
pipeline = None


class Handler(BaseHTTPRequestHandler):
    def _json(self, status, body):
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):  # keep the terminal clean
        pass

    def do_GET(self):
        if self.path in ("/", "/health"):
            return self._json(200, {"ok": True, "service": "plate reader"})
        return self._json(404, {"message": "not found"})

    def do_POST(self):
        if self.path != "/read":
            return self._json(404, {"message": "not found"})
        key = self.headers.get("x-service-key", "")
        if not config.VISION_SERVICE_KEY or not hmac.compare_digest(key, config.VISION_SERVICE_KEY):
            return self._json(401, {"message": "invalid service key"})
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self._json(400, {"message": "image missing or too large"})
        try:
            body = json.loads(self.rfile.read(length))
            raw = body["image_base64"].split(",", 1)[-1]
            frame = cv2.imdecode(np.frombuffer(base64.b64decode(raw), np.uint8), cv2.IMREAD_COLOR)
        except Exception:
            return self._json(400, {"message": "image_base64 is not a valid image"})
        if frame is None:
            return self._json(400, {"message": "image_base64 is not a valid image"})

        with _lock:
            reading = pipeline.analyse(frame)
        if reading.found:
            print(f"read {reading.plate!r}  conf {reading.confidence:.2f}  raw {reading.raw_text!r}  ({reading.seconds}s)")
        return self._json(200, {
            "found": reading.found,
            "plate": reading.plate,
            "raw_text": reading.raw_text,
            "confidence": reading.confidence,
            "well_formed": reading.well_formed,
            "seconds": reading.seconds,
            "plate_image_base64": BackendClient.encode_image(reading.plate_image) if reading.found else None,
        })


def main():
    global pipeline
    if not config.VISION_SERVICE_KEY:
        raise SystemExit("Set VISION_SERVICE_KEY in vision-service/.env (same value as parking-backend/.env)")
    print("[models] loading YOLOv8 and EasyOCR...")
    from detector import Detector
    from ocr import PlateReader
    from pipeline import Pipeline

    pipeline = Pipeline(Detector(config.YOLO_MODEL, config.PLATE_MODEL), PlateReader(config.OCR_LANGS, config.USE_GPU))
    print(f"[server] plate reader ready on http://{HOST}:{PORT}  (Ctrl+C to stop)", flush=True)
    try:
        HTTPServer((HOST, PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
