// OWNER: Member 1 (Authentication & Vehicle Management).
// Minimal version so the Entry-Exit module can match plates. Fields follow the ER diagram (Section 7.6).
// Member 1 can extend this file (validation, timestamps) but must keep the field names.
const mongoose = require('mongoose');
const { normalizePlate } = require('../utils/plate');

const vehicleSchema = new mongoose.Schema(
  {
    plate_number: { type: String, required: true, unique: true, set: normalizePlate },
    owner_name: { type: String, required: true, trim: true },
    student_id: { type: String, trim: true, index: true },
    department: { type: String, trim: true },
    brand: { type: String, trim: true },
    model: { type: String, trim: true },
    colour: { type: String, trim: true },
    is_registered: { type: Boolean, default: true },
    registered_by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    registered_at: { type: Date, default: Date.now },
  },
  { collection: 'vehicles', versionKey: false }
);

module.exports = mongoose.models.Vehicle || mongoose.model('Vehicle', vehicleSchema);
