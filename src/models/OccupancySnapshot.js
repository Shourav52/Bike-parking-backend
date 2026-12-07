// Periodic record of how many motorcycles were inside per gate (ER: occupancy_snapshots).
const mongoose = require('mongoose');

const occupancySnapshotSchema = new mongoose.Schema(
  {
    gate_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Gate', required: true },
    total_inside: { type: Number, required: true, min: 0 },
    captured_at: { type: Date, default: Date.now },
  },
  { collection: 'occupancy_snapshots', versionKey: false }
);

occupancySnapshotSchema.index({ captured_at: -1 });

module.exports =
  mongoose.models.OccupancySnapshot || mongoose.model('OccupancySnapshot', occupancySnapshotSchema);
