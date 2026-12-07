// Every gate movement (ER: parking_events).
// ENTRY / EXIT: normal movements.
// DUPLICATE_ENTRY: vehicle seen at entry while already inside (sequence diagram: "log duplicate entry attempt").
// UNMATCHED_EXIT: vehicle seen at exit with no open session (sequence diagram: "insert unmatched exit event").
const mongoose = require('mongoose');

const EVENT_TYPES = ['ENTRY', 'EXIT', 'DUPLICATE_ENTRY', 'UNMATCHED_EXIT'];

const parkingEventSchema = new mongoose.Schema(
  {
    vehicle_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    detection_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Detection', default: null },
    gate_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Gate', required: true },
    plate_number: { type: String, required: true },
    event_type: { type: String, enum: EVENT_TYPES, required: true },
    event_time: { type: Date, required: true, default: Date.now },
    image_url: { type: String, default: null },
  },
  { collection: 'parking_events', versionKey: false }
);

parkingEventSchema.index({ vehicle_id: 1, event_time: -1 });
parkingEventSchema.index({ event_time: -1 });

module.exports = mongoose.models.ParkingEvent || mongoose.model('ParkingEvent', parkingEventSchema);
module.exports.EVENT_TYPES = EVENT_TYPES;
