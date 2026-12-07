// Alerts shown to the admin (ER: alerts).
const mongoose = require('mongoose');

const ALERT_TYPES = ['UNAUTHORISED', 'UNMATCHED_EXIT'];

const alertSchema = new mongoose.Schema(
  {
    detection_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Detection', default: null },
    alert_type: { type: String, enum: ALERT_TYPES, required: true },
    message: { type: String, required: true },
    is_resolved: { type: Boolean, default: false },
    resolved_by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    resolved_at: { type: Date, default: null },
    created_at: { type: Date, default: Date.now },
  },
  { collection: 'alerts', versionKey: false }
);

alertSchema.index({ is_resolved: 1, created_at: -1 });

module.exports = mongoose.models.Alert || mongoose.model('Alert', alertSchema);
module.exports.ALERT_TYPES = ALERT_TYPES;
