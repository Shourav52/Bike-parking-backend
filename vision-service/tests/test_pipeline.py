# Pipeline logic with fake detector/OCR (no YOLO or EasyOCR needed).
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from pipeline import Pipeline  # noqa: E402
from run import Debouncer  # noqa: E402
from tests.test_preprocess import fake_bike_image  # noqa: E402


class FakeDetector:
    def __init__(self, bikes):
        self.bikes = bikes

    def motorcycles(self, frame):
        return self.bikes

    def plates(self, image):
        return []


class FakeReader:
    def __init__(self, answers):
        self.answers = list(answers)

    def read(self, image):
        return self.answers.pop(0) if self.answers else ("", 0.0)


class PipelineTest(unittest.TestCase):
    def test_reads_bangla_plate_from_bike(self):
        p = Pipeline(FakeDetector([((30, 30, 270, 370), 0.9)]), FakeReader([("ঢাকা মেট্রো-হ ১২-৩৪৫৬", 0.91)]))
        r = p.analyse(fake_bike_image())
        self.assertEqual(r.plate, "DHAKA METRO HA 12 3456")
        self.assertTrue(r.well_formed)
        self.assertAlmostEqual(r.confidence, round(0.35 * 0.91 + 0.65, 3))  # OCR + full plate layout
        self.assertIsNotNone(r.plate_image)

    def test_incomplete_text_gets_low_confidence(self):
        p = Pipeline(FakeDetector([]), FakeReader([("ঢাকা ১২", 0.95)] * 5))
        r = p.analyse(fake_bike_image())
        self.assertFalse(r.well_formed)
        self.assertLessEqual(r.confidence, 0.5)

    def test_nothing_read(self):
        p = Pipeline(FakeDetector([]), FakeReader([]))
        self.assertFalse(p.analyse(np.zeros((200, 200, 3), np.uint8)).found)

    def test_debouncer(self):
        d = Debouncer(30)
        self.assertTrue(d.allow("A"))
        self.assertFalse(d.allow("A"))
        self.assertTrue(d.allow("B"))


if __name__ == "__main__":
    unittest.main()
