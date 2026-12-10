// Plate image bytes stored in MongoDB (instead of the server's disk), so images survive
// restarts on free hosting and are the same for the local and the live backend. NFR-19.
const mongoose = require('mongoose');

const plateImageSchema = new mongoose.Schema(
  {
    detection_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Detection', required: true, unique: true },
    data: { type: Buffer, required: true },
    content_type: { type: String, default: 'image/jpeg' },
    created_at: { type: Date, default: Date.now },
  },
  { collection: 'plate_images', versionKey: false }
);

plateImageSchema.index({ created_at: 1 });

module.exports = mongoose.models.PlateImage || mongoose.model('PlateImage', plateImageSchema);
