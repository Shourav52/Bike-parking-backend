# Run: python -m unittest discover tests
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from plate_text import normalize_plate, text_to_plate  # noqa: E402


class TextToPlateTest(unittest.TestCase):
    def test_bangla_plate(self):
        self.assertEqual(text_to_plate("ঢাকা মেট্রো-হ ১২-৩৪৫৬"), ("DHAKA METRO HA 12 3456", True))

    def test_bangla_plate_two_lines(self):
        self.assertEqual(text_to_plate("ঢাকা মেট্রো-ল\n৪৫-৬৭৮৯"), ("DHAKA METRO LA 45 6789", True))

    def test_english_plate(self):
        self.assertEqual(text_to_plate("dhaka metro-ha 12-3456"), ("DHAKA METRO HA 12 3456", True))

    def test_district_plate(self):
        self.assertEqual(text_to_plate("নরসিংদী-হ ১১-২২৩৩"), ("NARSINGDI HA 11 2233", True))

    def test_small_ocr_error_in_city(self):
        self.assertEqual(text_to_plate("ঢাকা মেট্টো-গ ৩৩-৪৪৫৫")[0], "DHAKA METRO GA 33 4455")
        self.assertEqual(text_to_plate("DHAKK METRO HA 12 3456")[0], "DHAKA METRO HA 12 3456")

    def test_digits_without_dash(self):
        self.assertEqual(text_to_plate("ঢাকা মেট্রো হ ১২৩৪৫৬"), ("DHAKA METRO HA 12 3456", True))

    def test_incomplete_plate_is_not_well_formed(self):
        plate, ok = text_to_plate("ঢাকা মেট্রো ১২")
        self.assertFalse(ok)
        self.assertEqual(plate, "DHAKA METRO 12")

    def test_empty(self):
        self.assertEqual(text_to_plate(""), ("", False))
        self.assertEqual(text_to_plate("---"), ("", False))


class NormalizePlateTest(unittest.TestCase):
    def test_matches_backend_rule(self):
        self.assertEqual(normalize_plate(" dhaka metro-ha 12-3456 "), "DHAKA METRO HA 12 3456")


if __name__ == "__main__":
    unittest.main()


class RealOcrOutputTest(unittest.TestCase):
    """Raw EasyOCR outputs from real photos."""

    def check(self, raw, plate, score):
        from plate_text import analyse_plate
        self.assertEqual(analyse_plate(raw), (plate, score))

    def test_junk_before_city_and_watermark_after(self):
        self.check("H0n2` ঢাকা মেট্রো-ল ১২ 9৪৫৬ ক্রোজ আপ ভিউ", "DHAKA METRO LA 12 9456", 1.0)

    def test_bangla_three_read_as_ta(self):
        self.check("ঢাকা মেট্রো-ল ) ৫০-ত২০ত", "DHAKA METRO LA 50 3203", 1.0)

    def test_joined_metro_and_letter_with_junk(self):
        self.check("SZ0গ IHAKA METROLA 662258", "DHAKA METRO LA 66 2258", 1.0)

    def test_broken_vowel_sign_and_mixed_digits(self):
        self.check("ঢাকা মে্ট্রো-ল ১৬-089৫", "DHAKA METRO LA 16 0895", 1.0)

    def test_class_letter_missing(self):
        self.check("ঢাকা মেট্রো ই-৭৬-১০৮১", "DHAKA METRO 76 1081", 0.6)
        self.check("ঢাকা 04 - ৫৬-৭৫২৩", "DHAKA 56 7523", 0.6)

    def test_no_city_is_not_trusted(self):
        from plate_text import analyse_plate
        self.assertEqual(analyse_plate("IIIILJITIRE 58-4822")[1], 0.0)
        self.assertEqual(analyse_plate("4438[3]6910")[1], 0.0)
