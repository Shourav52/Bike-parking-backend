"""
One image in -> best plate reading out.

frame -> motorcycles (YOLO) -> plate region (plate model or OpenCV) -> enhance -> OCR -> Bangla to
English -> confidence. Follows the activity diagram (7.3) up to "Normalize plate text".
"""
import time
from dataclasses import dataclass, field

from plate_text import analyse_plate, normalize_plate
from preprocess import crop, enhance_plate, find_plate_regions


@dataclass
class Reading:
    plate: str = ""
    raw_text: str = ""
    confidence: float = 0.0
    well_formed: bool = False
    bike_box: tuple = None
    plate_box: tuple = None
    plate_image: object = None   # BGR crop sent to the backend as the evidence image
    seconds: float = 0.0
    tried: list = field(default_factory=list)

    @property
    def found(self):
        return bool(self.plate)


class Pipeline:
    def __init__(self, detector, reader, whole_image_fallback=True):
        self.detector = detector
        self.reader = reader
        self.whole_image_fallback = whole_image_fallback

    def _plate_boxes(self, region):
        boxes = [b for b, _ in self.detector.plates(region)]
        if not boxes:
            boxes = find_plate_regions(region)
        h, w = region.shape[:2]
        boxes.append((0, int(h * 0.45), w, h))  # fallback: lower half of the bike, where plates sit
        return boxes[:4]

    def _read_box(self, region, box):
        plate_img, b = crop(region, box, pad=0.06)
        if plate_img is None or plate_img.size == 0:
            return None
        raw, ocr_conf = self.reader.read(enhance_plate(plate_img))
        plate, format_score = analyse_plate(raw)
        # EasyOCR gives low scores to Bangla text even when it reads it right, so the final
        # confidence also checks the plate layout (city + class letter + NN-NNNN).
        # A reading without a city and the full number never passes: it goes to the review queue.
        conf = 0.35 * ocr_conf + 0.65 * format_score if format_score else min(ocr_conf, 0.5) * 0.6
        return Reading(plate=normalize_plate(plate), raw_text=raw, confidence=round(conf, 3),
                       well_formed=format_score >= 0.6, plate_box=b, plate_image=plate_img)

    def analyse(self, frame):
        start = time.time()
        regions = []
        for box, _ in self.detector.motorcycles(frame)[:2]:
            region, b = crop(frame, box, pad=0.05)
            if region is not None:
                regions.append((region, b))
        if self.whole_image_fallback:
            h, w = frame.shape[:2]
            regions.append((frame, (0, 0, w, h)))  # close-up photo of a plate, or the bike box missed it

        best = Reading()
        for region, bike_box in regions:
            for box in self._plate_boxes(region):
                reading = self._read_box(region, box)
                if reading is None:
                    continue
                best.tried.append(reading.raw_text)
                score = reading.confidence + (0.5 if reading.well_formed else 0)
                best_score = best.confidence + (0.5 if best.well_formed else 0)
                if reading.found and score > best_score:
                    x1, y1 = bike_box[0], bike_box[1]
                    pb = reading.plate_box
                    reading.plate_box = (pb[0] + x1, pb[1] + y1, pb[2] + x1, pb[3] + y1)
                    reading.bike_box = bike_box
                    reading.tried = best.tried
                    best = reading
                if best.well_formed and best.confidence >= 0.85:
                    break
        best.seconds = round(time.time() - start, 2)
        return best
