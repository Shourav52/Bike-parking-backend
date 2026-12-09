"""
Plate text reading with EasyOCR (FR-12). Bangla ('bn') and English ('en') are read together.
The first run downloads the OCR models (about 100 MB), after that it works offline.
"""


class PlateReader:
    def __init__(self, langs=("bn", "en"), gpu=False):
        import easyocr  # imported here so other modules work without it

        self.reader = easyocr.Reader(list(langs), gpu=gpu, verbose=False)

    def read(self, image):
        """
        Reads all text in a plate image. Returns (text, confidence 0-1).
        Lines are joined top to bottom, left to right (plates have two lines).
        """
        results = self.reader.readtext(image, detail=1, paragraph=False)
        if not results:
            return "", 0.0

        def center(box):
            ys = [p[1] for p in box]
            xs = [p[0] for p in box]
            return sum(ys) / len(ys), sum(xs) / len(xs)

        line_height = max(1.0, max(max(p[1] for p in r[0]) - min(p[1] for p in r[0]) for r in results) * 0.6)
        ordered = sorted(results, key=lambda r: (round(center(r[0])[0] / line_height), center(r[0])[1]))

        texts = [r[1].strip() for r in ordered if r[1].strip()]
        if not texts:
            return "", 0.0
        weights = [max(1, len(r[1].strip())) for r in ordered if r[1].strip()]
        confs = [float(r[2]) for r in ordered if r[1].strip()]
        confidence = sum(c * w for c, w in zip(confs, weights)) / sum(weights)
        return " ".join(texts), confidence
