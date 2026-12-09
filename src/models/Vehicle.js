// Registered motorcycles (ER: vehicles). Used by vehicle management (FR-05 to FR-07)
// and by the Entry-Exit module for plate matching (FR-13).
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
    is_registered: { type: Boolean, default: true, index: true },
    registered_by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    registered_at: { type: Date, default: Date.now },
  },
  { collection: 'vehicles', versionKey: false }
);

module.exports = mongoose.models.Vehicle || mongoose.model('Vehicle', vehicleSchema);
