"""
Accuracy test for the plate reader (NFR-03, NFR-20). Does not need the backend.

1. Put test photos in a folder, e.g. samples/
2. First run creates samples/labels.csv with every file name. Type the correct plate for each,
   in English like the registration records: DHAKA METRO HA 12 3456
3. Run again:  python evaluate.py --images samples
   Prints plate accuracy, character accuracy, precision, recall and average time per image,
   and saves the details to evaluation_results.csv.
"""
import argparse
import csv
import os
import sys
import time

import cv2

import config
from plate_text import normalize_plate
from run import list_images


def levenshtein(a, b):
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def char_accuracy(predicted, truth):
    p, t = predicted.replace(" ", ""), truth.replace(" ", "")
    if not t:
        return 0.0
    return max(0.0, 1 - levenshtein(p, t) / len(t))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--images", required=True, help="folder with test photos")
    ap.add_argument("--labels", help="CSV with columns filename,plate (default: <images>/labels.csv)")
    ap.add_argument("--threshold", type=float, default=0.8, help="confidence needed to accept a reading")
    args = ap.parse_args()

    images = list_images(args.images) or []
    labels_path = args.labels or os.path.join(args.images, "labels.csv")
    if not os.path.exists(labels_path):
        with open(labels_path, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["filename", "plate"])
            for path in images:
                w.writerow([os.path.basename(path), ""])
        sys.exit(f"Created {labels_path}. Fill in the correct plate for each photo, then run again.")

    with open(labels_path, encoding="utf-8") as f:
        truth = {r["filename"]: normalize_plate(r["plate"]) for r in csv.DictReader(f) if r.get("plate", "").strip()}
    if not truth:
        sys.exit(f"No plates filled in {labels_path}")

    from detector import Detector
    from ocr import PlateReader
    from pipeline import Pipeline

    pipeline = Pipeline(Detector(config.YOLO_MODEL, config.PLATE_MODEL), PlateReader(config.OCR_LANGS, config.USE_GPU))

    rows, total_time = [], 0.0
    for name, expected in truth.items():
        frame = cv2.imread(os.path.join(args.images, name))
        if frame is None:
            print(f"skip {name}: cannot open")
            continue
        start = time.time()
        r = pipeline.analyse(frame)
        total_time += time.time() - start
        accepted = r.found and r.confidence >= args.threshold
        rows.append({
            "filename": name,
            "expected": expected,
            "read": r.plate,
            "confidence": r.confidence,
            "accepted": accepted,
            "correct": r.plate == expected,
            "char_accuracy": round(char_accuracy(r.plate, expected), 3),
        })
        mark = "OK " if r.plate == expected else "BAD"
        print(f"{mark} {name}: expected {expected!r}, read {r.plate!r} ({r.confidence:.2f})")

    n = len(rows)
    if not n:
        sys.exit("Nothing evaluated")
    correct = sum(r["correct"] for r in rows)
    accepted = [r for r in rows if r["accepted"]]
    accepted_correct = sum(r["correct"] for r in accepted)
    print("\n=== Results ===")
    print(f"Images tested            : {n}")
    print(f"Plate accuracy (exact)   : {correct / n:.1%}  ({correct}/{n})")
    print(f"Character accuracy       : {sum(r['char_accuracy'] for r in rows) / n:.1%}")
    print(f"Precision (accepted)     : {accepted_correct / len(accepted):.1%}" if accepted else "Precision (accepted)     : -")
    print(f"Recall                   : {accepted_correct / n:.1%}")
    print(f"Sent to review (< {args.threshold}) : {n - len(accepted)}")
    print(f"Average time per image   : {total_time / n:.2f} s")

    with open("evaluation_results.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    print("Details saved to evaluation_results.csv")


if __name__ == "__main__":
    main()
