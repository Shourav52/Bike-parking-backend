"""Settings from the .env file next to this script (no extra package needed)."""
import os

_HERE = os.path.dirname(os.path.abspath(__file__))


def _load_env(path):
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env(os.path.join(_HERE, ".env"))

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:5050").rstrip("/")
VISION_SERVICE_KEY = os.environ.get("VISION_SERVICE_KEY", "")
YOLO_MODEL = os.environ.get("YOLO_MODEL", "yolov8n.pt")          # downloads automatically the first time
PLATE_MODEL = os.environ.get("PLATE_MODEL", "")                   # optional plate detector weights (.pt)
OCR_LANGS = [x.strip() for x in os.environ.get("OCR_LANGS", "bn,en").split(",") if x.strip()]
USE_GPU = os.environ.get("USE_GPU", "false").lower() == "true"
DEBOUNCE_SECONDS = float(os.environ.get("DEBOUNCE_SECONDS", "30"))
BUFFER_DIR = os.path.join(_HERE, os.environ.get("BUFFER_DIR", "buffer"))
