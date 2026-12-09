"""
Motorcycle and plate detection with YOLOv8 (FR-09, FR-10).

The standard COCO model (yolov8n.pt) already knows the class "motorcycle" (id 3), so no training
is needed to find bikes. If you have trained or downloaded a plate-detection model, set PLATE_MODEL
in .env; otherwise plates are located with OpenCV (preprocess.find_plate_regions).
"""
MOTORCYCLE_CLASS = 3


class Detector:
    def __init__(self, model_path="yolov8n.pt", plate_model_path="", conf=0.35, imgsz=640):
        from ultralytics import YOLO  # imported here so other modules work without it

        self.model = YOLO(model_path)
        self.plate_model = YOLO(plate_model_path) if plate_model_path else None
        self.conf = conf
        self.imgsz = imgsz

    @staticmethod
    def _boxes(result):
        if result.boxes is None or len(result.boxes) == 0:
            return []
        xyxy = result.boxes.xyxy.cpu().numpy()
        confs = result.boxes.conf.cpu().numpy()
        items = [(tuple(map(float, b)), float(c)) for b, c in zip(xyxy, confs)]
        # Biggest first: the bike nearest the camera is usually the one passing the gate.
        return sorted(items, key=lambda it: (it[0][2] - it[0][0]) * (it[0][3] - it[0][1]), reverse=True)

    def motorcycles(self, frame):
        """Returns [((x1, y1, x2, y2), confidence), ...] for motorcycles in the frame."""
        result = self.model.predict(frame, classes=[MOTORCYCLE_CLASS], conf=self.conf, imgsz=self.imgsz, verbose=False)[0]
        return self._boxes(result)

    def plates(self, image):
        """Plate boxes from the optional plate model, or [] if no plate model is set."""
        if self.plate_model is None:
            return []
        result = self.plate_model.predict(image, conf=0.25, imgsz=self.imgsz, verbose=False)[0]
        return self._boxes(result)
