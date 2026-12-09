"""
Image helpers built on OpenCV (FR-10, FR-11):
- find_plate_regions: guesses where the plate is inside a motorcycle crop
- enhance_plate:      makes a plate crop easier for OCR (grayscale, upscale, contrast, denoise, deskew)
- MotionDetector:     tells whether anything moved, so still frames are skipped (NFR-02)
"""
import cv2
import numpy as np


def clamp_box(box, width, height):
    x1, y1, x2, y2 = [int(round(v)) for v in box]
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(width, x2), min(height, y2)
    if x2 <= x1 or y2 <= y1:
        return None
    return x1, y1, x2, y2


def crop(image, box, pad=0.0):
    """Crops a box (x1, y1, x2, y2) with optional padding as a fraction of its size."""
    h, w = image.shape[:2]
    x1, y1, x2, y2 = box
    px, py = (x2 - x1) * pad, (y2 - y1) * pad
    b = clamp_box((x1 - px, y1 - py, x2 + px, y2 + py), w, h)
    if b is None:
        return None, None
    return image[b[1]:b[3], b[0]:b[2]], b


def find_plate_regions(image, max_regions=3):
    """
    Finds rectangles that look like a number plate in a motorcycle (or close-up) image.
    Bangladeshi motorcycle plates are light rectangles about 1.3 to 4 times wider than tall.
    Returns boxes (x1, y1, x2, y2), best first. May return an empty list.
    """
    h, w = image.shape[:2]
    if h < 20 or w < 20:
        return []
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if image.ndim == 3 else image
    gray = cv2.bilateralFilter(gray, 9, 50, 50)

    candidates = []
    # Two ways to find edges of the plate: Canny edges, and the bright plate area (Otsu threshold).
    edges = cv2.Canny(gray, 40, 160)
    edges = cv2.dilate(edges, np.ones((3, 3), np.uint8), iterations=1)
    _, bright = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    bright = cv2.morphologyEx(bright, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    for mask in (edges, bright):
        contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for c in contours:
            x, y, cw, ch = cv2.boundingRect(c)
            area = cw * ch
            if area < 0.01 * w * h or area > 0.9 * w * h or ch < 12:
                continue
            aspect = cw / float(ch)
            if not 1.2 <= aspect <= 4.5:
                continue
            rectangularity = cv2.contourArea(c) / float(area)
            if rectangularity < 0.45:
                continue
            region = gray[y:y + ch, x:x + cw]
            # Plates have dark text on a light background: high contrast inside the box.
            contrast = float(region.std()) / 64.0
            lower_bonus = 0.3 if (y + ch / 2) > h * 0.35 else 0.0  # plates sit in the lower part of a bike
            aspect_score = 1.0 - min(abs(aspect - 2.0), 2.0) / 2.0
            score = rectangularity + contrast + aspect_score + lower_bonus + min(area / (w * h), 0.3)
            candidates.append((score, (x, y, x + cw, y + ch)))

    candidates.sort(key=lambda c: c[0], reverse=True)
    picked = []
    for _, box in candidates:
        if all(_iou(box, p) < 0.5 for p in picked):
            picked.append(box)
        if len(picked) >= max_regions:
            break
    return picked


def _iou(a, b):
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union else 0.0


def deskew(gray):
    """Straightens a slightly rotated plate (perspective correction for small angles)."""
    _, mask = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    coords = np.column_stack(np.where(mask > 0))
    if len(coords) < 50:
        return gray
    angle = cv2.minAreaRect(coords[:, ::-1].astype(np.float32))[-1]
    if angle > 45:
        angle -= 90
    if abs(angle) < 1 or abs(angle) > 20:
        return gray
    h, w = gray.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(gray, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def enhance_plate(image, target_height=160):
    """Grayscale, upscale, contrast (CLAHE), denoise, sharpen and deskew a plate crop for OCR."""
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if image.ndim == 3 else image.copy()
    h, w = gray.shape[:2]
    if h < target_height:
        scale = target_height / float(h)
        gray = cv2.resize(gray, (int(w * scale), target_height), interpolation=cv2.INTER_CUBIC)
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    gray = cv2.fastNlMeansDenoising(gray, None, h=10, templateWindowSize=7, searchWindowSize=21)
    blur = cv2.GaussianBlur(gray, (0, 0), 3)
    gray = cv2.addWeighted(gray, 1.5, blur, -0.5, 0)  # unsharp mask (de-blur)
    return deskew(gray)


def resize_max(image, max_side=640):
    h, w = image.shape[:2]
    scale = max_side / float(max(h, w))
    if scale >= 1:
        return image
    return cv2.resize(image, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)


class MotionDetector:
    """Frame differencing on a small grayscale copy. moved() is True when enough pixels changed."""

    def __init__(self, threshold=0.004):
        self.threshold = threshold
        self.previous = None

    def moved(self, frame):
        small = cv2.cvtColor(cv2.resize(frame, (320, 180)), cv2.COLOR_BGR2GRAY)
        small = cv2.GaussianBlur(small, (21, 21), 0)
        if self.previous is None:
            self.previous = small
            return True
        diff = cv2.absdiff(self.previous, small)
        self.previous = small
        _, mask = cv2.threshold(diff, 25, 255, cv2.THRESH_BINARY)
        return (cv2.countNonZero(mask) / mask.size) > self.threshold
