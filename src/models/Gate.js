// Gates and their cameras (ER: gates). New gates are added as records only (NFR-13).
const mongoose = require('mongoose');

const gateSchema = new mongoose.Schema(
  {
    gate_name: { type: String, required: true, unique: true, trim: true },
    gate_type: { type: String, enum: ['ENTRY', 'EXIT'], required: true },
    camera_url: { type: String, trim: true },
    location: { type: String, trim: true },
    is_active: { type: Boolean, default: true },
  },
  { collection: 'gates', versionKey: false }
);

module.exports = mongoose.models.Gate || mongoose.model('Gate', gateSchema);
