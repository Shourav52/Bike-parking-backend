// Plate text normalisation shared by every module (FR-12, FR-13).
// "dhaka metro-ha 12-3456" and "DHAKA METRO HA 12 3456" both become "DHAKA METRO HA 12 3456".
// Keeps English letters, digits and Bangla characters; everything else becomes one space.
// Member 1 (vehicle registration) and Member 3 (OCR) should use the same rule so plates match.
function normalizePlate(text) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFC')
    .toUpperCase()
    .replace(/[^A-Z0-9ঀ-৿]+/g, ' ')
    .trim();
}

module.exports = { normalizePlate };
