"""
Gate service: reads plates from photos, a video file or a webcam and sends them to the backend.

Examples
  python run.py --gate "Main Gate - Entry" --source photos/            # a folder of phone photos
  python run.py --gate "Main Gate - Exit"  --source bike.jpg
  python run.py --gate "Main Gate - Entry" --source gate_video.mp4 --show
  python run.py --gate "Main Gate - Entry" --source 0 --show           # laptop webcam

Run one terminal per gate: each gate is its own process (NFR-02).
"""
import argparse
import os
import sys
import time

import cv2

import config
from backend_client import BackendClient
from preprocess import MotionDetector

IMAGE_EXT = (".jpg", ".jpeg", ".png", ".bmp", ".webp", ".heic")
OUTCOME_TEXT = {
    "ENTRY_RECORDED": "entry recorded",
    "EXIT_RECORDED": "exit recorded",
    "ALREADY_INSIDE": "already inside (duplicate logged)",
    "UNMATCHED_EXIT": "exit without entry (alert)",
    "UNAUTHORISED": "NOT REGISTERED (alert)",
    "NEEDS_REVIEW": "low confidence -> review queue",
    "BUFFERED": "backend offline -> saved, will retry",
    "DUPLICATE_IGNORED": "same plate just read at this gate (ignored)",
}


class Debouncer:
    """Ignores the same plate at the same gate for a few seconds (FR-14)."""

    def __init__(self, seconds):
        self.seconds = seconds
        self.last = {}

    def allow(self, plate):
        now = time.time()
        if plate in self.last and now - self.last[plate] < self.seconds:
            return False
        self.last[plate] = now
        return True


def draw(frame, reading, gate_name):
    out = frame.copy()
    if reading.bike_box:
        x1, y1, x2, y2 = map(int, reading.bike_box)
        cv2.rectangle(out, (x1, y1), (x2, y2), (80, 200, 120), 2)
    if reading.plate_box:
        x1, y1, x2, y2 = map(int, reading.plate_box)
        cv2.rectangle(out, (x1, y1), (x2, y2), (0, 200, 255), 2)
    label = f"{reading.plate or '-'}  {int(reading.confidence * 100)}%" if reading.found else "no plate"
    cv2.rectangle(out, (0, 0), (out.shape[1], 36), (20, 33, 27), -1)
    cv2.putText(out, f"{gate_name} | {label}", (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    return out


def handle(reading, client, gate, debouncer, dry_run):
    if not reading.found:
        print(f"  no plate found ({reading.seconds}s)")
        return
    tag = "" if reading.well_formed else " [incomplete]"
    print(f"  read {reading.plate!r}{tag}  conf {reading.confidence:.2f}  raw {reading.raw_text!r}  ({reading.seconds}s)")
    if not debouncer.allow(reading.plate):
        print("  same plate seen a moment ago -> skipped")
        return
    if dry_run:
        return
    answer = client.send(client.build_event(gate["_id"], reading))
    outcome = answer.get("outcome", "")
    print(f"  backend: {OUTCOME_TEXT.get(outcome, outcome or answer.get('message'))}")


def list_images(path):
    if os.path.isdir(path):
        files = [os.path.join(path, f) for f in sorted(os.listdir(path)) if f.lower().endswith(IMAGE_EXT)]
        return files
    return [path] if path.lower().endswith(IMAGE_EXT) else None


def main():
    p = argparse.ArgumentParser(description="Read number plates and send them to the parking backend.")
    p.add_argument("--gate", required=True, help='gate name or id, e.g. "Main Gate - Entry"')
    p.add_argument("--source", required=True, help="image, folder of images, video file, or webcam number (0)")
    p.add_argument("--show", action="store_true", help="show a window with boxes and the reading")
    p.add_argument("--wait", type=float, default=1.5, help="photos with --show: seconds per photo (0 = wait for a key)")
    p.add_argument("--every", type=int, default=5, help="video: analyse every Nth frame (default 5)")
    p.add_argument("--no-motion", action="store_true", help="video: analyse frames even when nothing moves")
    p.add_argument("--dry-run", action="store_true", help="only print readings, do not send to the backend")
    p.add_argument("--debounce", type=float, default=config.DEBOUNCE_SECONDS, help="seconds to ignore a repeated plate")
    args = p.parse_args()

    if not args.dry_run and not config.VISION_SERVICE_KEY:
        sys.exit("Set VISION_SERVICE_KEY in vision-service/.env (same value as parking-backend/.env)")

    client = BackendClient(config.BACKEND_URL, config.VISION_SERVICE_KEY, config.BUFFER_DIR)
    if args.dry_run:
        gate = {"_id": "dry-run", "gate_name": args.gate}
    else:
        gate = client.resolve_gate(args.gate)
        sent = client.flush_buffer()
        if sent:
            print(f"[buffer] {sent} saved event(s) sent")
    print(f"[gate] {gate['gate_name']}")

    print("[models] loading YOLOv8 and EasyOCR (first run downloads them, please wait)...")
    from detector import Detector
    from ocr import PlateReader
    from pipeline import Pipeline

    pipeline = Pipeline(Detector(config.YOLO_MODEL, config.PLATE_MODEL), PlateReader(config.OCR_LANGS, config.USE_GPU))
    debouncer = Debouncer(args.debounce)
    print("[models] ready\n")

    images = list_images(args.source)
    if images is not None:
        if not images:
            sys.exit(f"No images found in {args.source}")
        for path in images:
            frame = cv2.imread(path)
            print(f"{os.path.basename(path)}")
            if frame is None:
                print("  could not open this image (HEIC photos: export as JPG first)")
                continue
            reading = pipeline.analyse(frame)
            handle(reading, client, gate, debouncer, args.dry_run)
            if args.show:
                cv2.imshow("Plate reader", draw(frame, reading, gate["gate_name"]))
                if cv2.waitKey(int(args.wait * 1000)) & 0xFF == ord("q"):
                    break
        cv2.destroyAllWindows()
        return

    source = int(args.source) if args.source.isdigit() else args.source
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        sys.exit(f"Could not open video source {args.source}")
    motion = MotionDetector()
    index, last_flush = 0, time.time()
    print("Reading video... press q in the window (or Ctrl+C) to stop")
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            index += 1
            shown = frame
            if index % args.every == 0 and (args.no_motion or motion.moved(frame)):
                reading = pipeline.analyse(frame)
                if reading.found:
                    print(f"frame {index}")
                    handle(reading, client, gate, debouncer, args.dry_run)
                shown = draw(frame, reading, gate["gate_name"])
            if not args.dry_run and time.time() - last_flush > 10:
                client.flush_buffer()
                last_flush = time.time()
            if args.show:
                cv2.imshow("Plate reader", shown)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
    except KeyboardInterrupt:
        pass
    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
