// One stay inside the campus, from entry to exit (ER: parking_sessions).
const mongoose = require('mongoose');

const parkingSessionSchema = new mongoose.Schema(
  {
    vehicle_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    entry_event_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingEvent', required: true },
    exit_event_id: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingEvent', default: null },
    entry_time: { type: Date, required: true },
    exit_time: { type: Date, default: null },
    duration_min: { type: Number, default: null },
    is_open: { type: Boolean, default: true },
  },
  { collection: 'parking_sessions', versionKey: false }
);

// NFR-09: at most ONE open session per vehicle, enforced by MongoDB itself.
parkingSessionSchema.index(
  { vehicle_id: 1 },
  { unique: true, partialFilterExpression: { is_open: true }, name: 'one_open_session_per_vehicle' }
);
parkingSessionSchema.index({ is_open: 1 });
parkingSessionSchema.index({ entry_time: -1 });

module.exports = mongoose.models.ParkingSession || mongoose.model('ParkingSession', parkingSessionSchema);
