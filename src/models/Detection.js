// Every plate reading sent by the vision service (ER: detections).
const mongoose = require('mongoose');

const detectionSchema = new mongoose.Schema(
  {
    raw_text: { type: String, default: '' },
    plate_number: { type: String, default: '' },
    confidence: { type: Number, required: true, min: 0, max: 1 },
    image_url: { type: String, default: null },
    gate_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Gate', required: true },
    matched_vehicle_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    is_unauthorised: { type: Boolean, default: false },
    needs_review: { type: Boolean, default: false },
    // Supports the low-confidence review flow (FR-22): PENDING -> CORRECTED | DISCARDED.
    review_status: { type: String, enum: ['NONE', 'PENDING', 'CORRECTED', 'DISCARDED'], default: 'NONE' },
    detected_at: { type: Date, default: Date.now },
  },
  { collection: 'detections', versionKey: false }
);

detectionSchema.index({ needs_review: 1, detected_at: -1 });

module.exports = mongoose.models.Detection || mongoose.model('Detection', detectionSchema);
