"""
Turns OCR text of a Bangladeshi number plate into the English format used by the backend.

    "ঢাকা মেট্রো-হ ১২-৩৪৫৬"   ->  "DHAKA METRO HA 12 3456"
    "dhaka metro-ha 12-3456"  ->  "DHAKA METRO HA 12 3456"

Plate layout: <CITY> [METRO] <CLASS LETTER> <2 digits>-<4 digits>.
OCR often makes small mistakes in Bangla words, so city names are matched with fuzzy matching.
No external packages are needed (FR-12).
"""
import difflib
import re
import unicodedata

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")

# Bangla word -> English word used on registration records.
CITY_WORDS = {
    "ঢাকা": "DHAKA",
    "মেট্রো": "METRO",
    "মেট্র": "METRO",
    "নরসিংদী": "NARSINGDI",
    "নরসিংদি": "NARSINGDI",
    "গাজীপুর": "GAZIPUR",
    "গাজিপুর": "GAZIPUR",
    "কিশোরগঞ্জ": "KISHOREGANJ",
    "নারায়ণগঞ্জ": "NARAYANGANJ",
    "নারায়নগঞ্জ": "NARAYANGANJ",
    "মুন্সীগঞ্জ": "MUNSHIGANJ",
    "মানিকগঞ্জ": "MANIKGANJ",
    "টাঙ্গাইল": "TANGAIL",
    "ময়মনসিংহ": "MYMENSINGH",
    "চট্ট": "CHATTO",
    "চট্টগ্রাম": "CHATTOGRAM",
    "কুমিল্লা": "CUMILLA",
    "সিলেট": "SYLHET",
    "খুলনা": "KHULNA",
    "রাজশাহী": "RAJSHAHI",
    "বরিশাল": "BARISHAL",
    "রংপুর": "RANGPUR",
    "বগুড়া": "BOGURA",
    "যশোর": "JASHORE",
    "ফরিদপুর": "FARIDPUR",
    "সাভার": "SAVAR",
}

# Vehicle class letters printed after the city name.
CLASS_LETTERS = {
    "ক": "KA", "খ": "KHA", "গ": "GA", "ঘ": "GHA", "চ": "CHA", "ছ": "CHHA", "জ": "JA", "ঝ": "JHA",
    "ট": "TA", "ঠ": "THA", "ড": "DA", "ঢ": "DHA", "ত": "TA", "থ": "THA", "দ": "DA", "ধ": "DHA",
    "ন": "NA", "প": "PA", "ফ": "FA", "ব": "BA", "ভ": "BHA", "ম": "MA", "য": "ZA", "র": "RA",
    "ল": "LA", "শ": "SHA", "স": "SA", "হ": "HA",
}

ENGLISH_CITIES = sorted(set(CITY_WORDS.values()))
BANGLA_RANGE = "ঀ-৿"
TOKEN_RE = re.compile(rf"[A-Za-z]+|[{BANGLA_RANGE}]+|\d+")
SIGNS_RE = re.compile("[়-্ৗঁ-ঃ]")  # vowel signs, hasant, chandrabindu...


def _translate_bangla_word(word):
    """Returns an English word for a Bangla token, or None if nothing fits."""
    if word in CITY_WORDS:
        return CITY_WORDS[word]
    base = SIGNS_RE.sub("", word)
    if len(base) == 1 and base in CLASS_LETTERS:
        return CLASS_LETTERS[base]
    match = difflib.get_close_matches(word, CITY_WORDS.keys(), n=1, cutoff=0.6)
    if match:
        return CITY_WORDS[match[0]]
    return None


def _fix_english_word(word):
    """Corrects small OCR errors in English city names (e.g. DHAKK -> DHAKA)."""
    word = word.upper()
    if word in ENGLISH_CITIES or len(word) <= 3:
        return word
    match = difflib.get_close_matches(word, ENGLISH_CITIES, n=1, cutoff=0.75)
    return match[0] if match else word


def _split_digits(groups):
    """Finds the 2-digit and 4-digit parts of the plate number."""
    for i in range(len(groups) - 1):
        if len(groups[i]) == 2 and len(groups[i + 1]) == 4:
            return groups[i], groups[i + 1]
    joined = "".join(groups)
    if len(joined) == 6:
        return joined[:2], joined[2:]
    return None


ENGLISH_LETTERS = sorted(set(CLASS_LETTERS.values()), key=len, reverse=True)
DIGIT_CLASS = "0-9\u09E6-\u09EF"


def _fix_confusions(text):
    """Characters OCR mixes up next to digits: Bangla 'ত' looks like '৩', 'O' like 0, 'I'/'l' like 1."""
    text = re.sub(rf"(?<=[{DIGIT_CLASS}])ত|ত(?=[{DIGIT_CLASS}])", "৩", text)
    text = re.sub(rf"(?<=[{DIGIT_CLASS}])[Oo]|[Oo](?=[{DIGIT_CLASS}])", "0", text)
    text = re.sub(rf"(?<=[{DIGIT_CLASS}])[Il|]|[Il|](?=[{DIGIT_CLASS}])", "1", text)
    return text


def _classify(token):
    """Returns a list of (kind, value): kind is 'city', 'letter', 'digits' or 'other'."""
    if token.isdigit():
        return [("digits", token)]
    if token.isascii():
        word = token.upper()
        # "METROLA" -> METRO + LA (OCR joined the words)
        for city in ENGLISH_CITIES:
            if word.startswith(city) and word[len(city):] in ENGLISH_LETTERS:
                return [("city", city), ("letter", word[len(city):])]
        if word in ENGLISH_LETTERS:
            return [("letter", word)]
        fixed = _fix_english_word(word)
        return [("city", fixed)] if fixed in ENGLISH_CITIES else [("other", word)]
    english = _translate_bangla_word(token)
    if english is None:
        return [("other", token)]
    return [("city", english)] if english in ENGLISH_CITIES else [("letter", english)]


def analyse_plate(raw_text):
    """
    Converts OCR text to a plate string and scores how well it matches the plate layout.

    Returns (plate, format_score):
      plate         e.g. "DHAKA METRO HA 12 3456" ("" if nothing usable)
      format_score  1.0  city + class letter + 2 digits + 4 digits (full layout)
                    0.6  city + 2 digits + 4 digits (class letter missing)
                    0.0  anything else
    Text before the city name and after the number (stickers, watermarks) is ignored.
    """
    if not raw_text:
        return "", 0.0
    text = _fix_confusions(unicodedata.normalize("NFC", raw_text)).translate(BN_DIGITS)
    items = [item for token in TOKEN_RE.findall(text) for item in _classify(token)]

    first_city = next((i for i, (kind, _) in enumerate(items) if kind == "city"), None)
    if first_city is None:
        # No known city: keep what was read, but it is not a trusted plate.
        words = [v for k, v in items if k in ("letter", "other") and len(v) > 1]
        digits = [v for k, v in items if k == "digits"]
        number = _split_digits(digits)
        return " ".join(words + (list(number) if number else digits)).strip(), 0.0

    cities, letter, digits = [], None, []
    for kind, value in items[first_city:]:
        if kind == "digits":
            digits.append(value)
            if _split_digits(digits):
                break
        elif digits:
            continue  # junk between number parts
        elif kind == "city" and value not in cities:
            cities.append(value)
        elif kind == "letter" and letter is None:
            letter = value

    number = _split_digits(digits)
    parts = cities + ([letter] if letter else []) + (list(number) if number else digits)
    plate = " ".join(parts).strip()
    if number and letter:
        return plate, 1.0
    if number:
        return plate, 0.6
    return plate, 0.0


def text_to_plate(raw_text):
    """
    Returns (plate, well_formed): well_formed is True when the city and the full number were found.
    """
    plate, score = analyse_plate(raw_text)
    return plate, score >= 0.6


def normalize_plate(text):
    """Same rule as the backend (src/utils/plate.js) so plates match exactly."""
    if not isinstance(text, str):
        return ""
    text = unicodedata.normalize("NFC", text).upper()
    return re.sub(rf"[^A-Z0-9{BANGLA_RANGE}]+", " ", text).strip()
