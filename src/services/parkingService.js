// Core Entry-Exit & Parking Management logic (Member 4).
// Follows the activity diagram (7.3), the state diagram (7.2.1) and the
// entry / exit / alert sequence diagrams (7.4).
//
//   detection from vision service
//     -> confidence too low?        -> review queue           (FR-22, NFR-04)
//     -> plate not registered?      -> UNAUTHORISED alert      (FR-21)
//     -> ENTRY gate:
//          already inside?          -> DUPLICATE_ENTRY logged
//          otherwise                -> ENTRY event + open session   (FR-15, FR-17)
//     -> EXIT gate:
//          open session found       -> EXIT event + close session + duration (FR-16, FR-17)
//          no open session          -> UNMATCHED_EXIT event + alert
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { Vehicle, Gate, Detection, ParkingEvent, ParkingSession, Alert } = require('../models');
const { normalizePlate } = require('../utils/plate');
const { runAtomic } = require('../utils/transaction');
const { durationMinutes } = require('../utils/duration');
const httpError = require('../utils/httpError');
const { emit } = require('../socket');
const { getOccupancy } = require('./occupancyService');

// ---------- helpers ----------

const PLATE_DIR = path.join(__dirname, '..', '..', 'storage', 'plates');

// The vision service may send the plate/vehicle crop as base64 JPEG. It is stored on disk and
// served only to logged-in admins through GET /api/detections/:id/image (NFR-19).
function savePlateImage(detectionId, base64) {
  if (!base64) return null;
  const data = String(base64).replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(data, 'base64');
  if (!buffer.length || buffer.length > 3 * 1024 * 1024) return null;
  fs.mkdirSync(PLATE_DIR, { recursive: true });
  fs.writeFileSync(path.join(PLATE_DIR, `${detectionId}.jpg`), buffer);
  return `/api/detections/${detectionId}/image`;
}

function isDuplicateKey(err) {
  return err && err.code === 11000;
}

async function findRegisteredVehicle(plate) {
  if (!plate) return null;
  return Vehicle.findOne({ plate_number: plate, is_registered: true });
}

// OCR often misreads the Bangla words of a plate (e.g. "মেট্রো-হ") but reads the digits correctly.
// When there is no exact match, look for exactly one registered plate with the same city word
// and the same "NN NNNN" number. Returns that vehicle or null.
async function findByCityAndNumber(plate) {
  const m = /^(\S+).*\b(\d{2}) (\d{4})$/.exec(plate || '');
  if (!m) return null;
  const [, city, nn, nnnn] = m;
  if (/^\d+$/.test(city)) return null;
  const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = await Vehicle.find({
    is_registered: true,
    plate_number: new RegExp(`^${escapeRe(city)} .*\\b${nn} ${nnnn}$`),
  }).limit(2);
  return matches.length === 1 ? matches[0] : null;
}

async function pushOccupancy() {
  emit('occupancy:update', await getOccupancy());
}

function eventPayload(event, gate, vehicle) {
  return {
    event_id: event._id,
    event_type: event.event_type,
    event_time: event.event_time,
    plate_number: event.plate_number,
    image_url: event.image_url,
    gate: { id: gate._id, name: gate.gate_name, type: gate.gate_type },
    vehicle: vehicle
      ? { id: vehicle._id, owner_name: vehicle.owner_name, student_id: vehicle.student_id }
      : null,
  };
}

async function createAlert({ detection, alertType, message }) {
  const alert = await Alert.create({
    detection_id: detection ? detection._id : null,
    alert_type: alertType,
    message,
  });
  emit('alert:new', {
    alert_id: alert._id,
    alert_type: alert.alert_type,
    message: alert.message,
    plate_number: detection ? detection.plate_number : null,
    image_url: detection ? detection.image_url : null,
    created_at: alert.created_at,
  });
  return alert;
}

// ---------- entry ----------

async function recordEntry({ detection, gate, vehicle }) {
  const base = {
    vehicle_id: vehicle._id,
    detection_id: detection._id,
    gate_id: gate._id,
    plate_number: vehicle.plate_number,
    event_time: detection.detected_at,
    image_url: detection.image_url,
  };

  let result;
  try {
    result = await runAtomic(async (session) => {
      const open = await ParkingSession.findOne({ vehicle_id: vehicle._id, is_open: true }).session(session);
      if (open) {
        const [dup] = await ParkingEvent.create([{ ...base, event_type: 'DUPLICATE_ENTRY' }], { session });
        return { outcome: 'ALREADY_INSIDE', event: dup, parkingSession: open };
      }
      const [entry] = await ParkingEvent.create([{ ...base, event_type: 'ENTRY' }], { session });
      const [parkingSession] = await ParkingSession.create(
        [{ vehicle_id: vehicle._id, entry_event_id: entry._id, entry_time: entry.event_time, is_open: true }],
        { session }
      );
      return { outcome: 'ENTRY_RECORDED', event: entry, parkingSession };
    });
  } catch (err) {
    // Two entry readings at the same moment: the unique index (one open session per
    // vehicle) rejects the second one, so it is logged as a duplicate entry instead.
    if (!isDuplicateKey(err)) throw err;
    const dup = await ParkingEvent.create({ ...base, event_type: 'DUPLICATE_ENTRY' });
    const open = await ParkingSession.findOne({ vehicle_id: vehicle._id, is_open: true });
    result = { outcome: 'ALREADY_INSIDE', event: dup, parkingSession: open };
  }

  if (result.outcome === 'ENTRY_RECORDED') {
    emit('parking:entry', eventPayload(result.event, gate, vehicle));
    await pushOccupancy();
  } else {
    emit('parking:duplicate_entry', {
      ...eventPayload(result.event, gate, vehicle),
      message: `${vehicle.plate_number} is already inside the campus`,
    });
  }
  return result;
}

// ---------- exit ----------

async function recordExit({ detection, gate, vehicle }) {
  const base = {
    vehicle_id: vehicle._id,
    detection_id: detection._id,
    gate_id: gate._id,
    plate_number: vehicle.plate_number,
    event_time: detection.detected_at,
    image_url: detection.image_url,
  };

  const result = await runAtomic(async (session) => {
    const open = await ParkingSession.findOne({ vehicle_id: vehicle._id, is_open: true }).session(session);
    if (!open) {
      const [unmatched] = await ParkingEvent.create([{ ...base, event_type: 'UNMATCHED_EXIT' }], { session });
      return { outcome: 'UNMATCHED_EXIT', event: unmatched, parkingSession: null };
    }

    const [exit] = await ParkingEvent.create([{ ...base, event_type: 'EXIT' }], { session });
    const closed = await ParkingSession.findOneAndUpdate(
      { _id: open._id, is_open: true },
      {
        $set: {
          is_open: false,
          exit_event_id: exit._id,
          exit_time: exit.event_time,
          duration_min: durationMinutes(open.entry_time, exit.event_time),
        },
      },
      { new: true, session }
    );
    if (!closed) throw httpError(409, 'Session was closed by another request, please retry');
    return { outcome: 'EXIT_RECORDED', event: exit, parkingSession: closed };
  });

  if (result.outcome === 'EXIT_RECORDED') {
    emit('parking:exit', {
      ...eventPayload(result.event, gate, vehicle),
      duration_min: result.parkingSession.duration_min,
    });
    await pushOccupancy();
  } else {
    result.alert = await createAlert({
      detection,
      alertType: 'UNMATCHED_EXIT',
      message: `${vehicle.plate_number} left through ${gate.gate_name} but has no recorded entry`,
    });
  }
  return result;
}

// ---------- after a plate is trusted ----------

async function applyDetection({ detection, gate, vehicle, direction }) {
  if (!vehicle) {
    const alert = await createAlert({
      detection,
      alertType: 'UNAUTHORISED',
      message: `Unregistered plate ${detection.plate_number || '(unreadable)'} detected at ${gate.gate_name}`,
    });
    return { outcome: 'UNAUTHORISED', detection, alert };
  }
  const result =
    direction === 'ENTRY'
      ? await recordEntry({ detection, gate, vehicle })
      : await recordExit({ detection, gate, vehicle });
  return { ...result, detection };
}

// ---------- public API ----------

/**
 * Handles one reading from the vision service (POST /api/events).
 * input: { plate_number, raw_text, confidence, gate_id, image_url?, image_base64?, detected_at, event_type? }
 */
async function processDetection(input) {
  const gate = await Gate.findById(input.gate_id);
  if (!gate) throw httpError(404, 'Gate not found');
  if (!gate.is_active) throw httpError(400, `Gate "${gate.gate_name}" is not active`);

  const direction = input.event_type || gate.gate_type;
  const plate = normalizePlate(input.plate_number || input.raw_text || '');
  const needsReview = input.confidence < env.CONFIDENCE_THRESHOLD || !plate;

  // FR-14: the same plate at the same gate a few seconds ago is the same motorcycle, whichever
  // camera or page sent it. It is ignored instead of creating a second event or a false alert.
  if (plate) {
    const since = new Date((input.detected_at || new Date()).getTime() - env.DEBOUNCE_SECONDS * 1000);
    const recent = await Detection.findOne({
      plate_number: plate,
      gate_id: gate._id,
      detected_at: { $gte: since },
      review_status: { $ne: 'DISCARDED' },
    }).lean();
    if (recent) return { outcome: 'DUPLICATE_IGNORED', detection: recent };
  }
  const exact = await findRegisteredVehicle(plate);
  const close = exact ? null : await findByCityAndNumber(plate);
  const vehicle = needsReview ? null : exact || close;

  const detection = new Detection({
    raw_text: input.raw_text || input.plate_number || '',
    plate_number: plate,
    confidence: input.confidence,
    image_url: input.image_url || null,
    gate_id: gate._id,
    matched_vehicle_id: vehicle ? vehicle._id : null,
    is_unauthorised: !needsReview && !vehicle,
    needs_review: needsReview,
    review_status: needsReview ? 'PENDING' : 'NONE',
    suggested_plate: needsReview && (exact || close) ? (exact || close).plate_number : null,
    detected_at: input.detected_at || new Date(),
  });
  const savedImage = savePlateImage(detection._id, input.image_base64);
  if (savedImage) detection.image_url = savedImage;
  await detection.save();

  if (needsReview) {
    emit('detection:review', {
      detection_id: detection._id,
      plate_number: detection.plate_number,
      suggested_plate: detection.suggested_plate,
      raw_text: detection.raw_text,
      confidence: detection.confidence,
      image_url: detection.image_url,
      gate: { id: gate._id, name: gate.gate_name, type: gate.gate_type },
      detected_at: detection.detected_at,
    });
    return { outcome: 'NEEDS_REVIEW', detection };
  }

  return applyDetection({ detection, gate, vehicle, direction });
}

/**
 * For Member 5's review queue (FR-22): admin typed the correct plate.
 * Re-runs matching and creates the linked entry / exit event.
 */
async function reprocessDetection(detectionId, correctedPlate) {
  const plate = normalizePlate(correctedPlate);
  if (!plate) throw httpError(400, 'Corrected plate number is required');

  const detection = await Detection.findOneAndUpdate(
    { _id: detectionId, review_status: 'PENDING' },
    { $set: { plate_number: plate, needs_review: false, review_status: 'CORRECTED' } },
    { new: true }
  );
  if (!detection) throw httpError(404, 'Pending detection not found');

  const gate = await Gate.findById(detection.gate_id);
  if (!gate) throw httpError(404, 'Gate of this detection no longer exists');

  const vehicle = await findRegisteredVehicle(plate);
  detection.matched_vehicle_id = vehicle ? vehicle._id : null;
  detection.is_unauthorised = !vehicle;
  await detection.save();

  return applyDetection({ detection, gate, vehicle, direction: gate.gate_type });
}

/** For Member 5's review queue (FR-22): admin discarded a bad reading. */
async function discardDetection(detectionId) {
  const detection = await Detection.findOneAndUpdate(
    { _id: detectionId, review_status: 'PENDING' },
    { $set: { needs_review: false, review_status: 'DISCARDED' } },
    { new: true }
  );
  if (!detection) throw httpError(404, 'Pending detection not found');
  return detection;
}

/** Current status of one vehicle (FR-18): inside or not, and the gate where it was last seen. */
async function getVehicleStatus(vehicle) {
  const [openSession, lastEvent] = await Promise.all([
    ParkingSession.findOne({ vehicle_id: vehicle._id, is_open: true }).lean(),
    ParkingEvent.findOne({ vehicle_id: vehicle._id })
      .sort({ event_time: -1 })
      .populate('gate_id', 'gate_name gate_type location')
      .lean(),
  ]);

  return {
    vehicle: {
      id: vehicle._id,
      plate_number: vehicle.plate_number,
      owner_name: vehicle.owner_name,
      student_id: vehicle.student_id,
      department: vehicle.department,
      brand: vehicle.brand,
      model: vehicle.model,
      colour: vehicle.colour,
    },
    status: openSession ? 'INSIDE' : 'OUTSIDE',
    current_session: openSession
      ? {
          session_id: openSession._id,
          entry_time: openSession.entry_time,
          minutes_inside: durationMinutes(openSession.entry_time, new Date()),
        }
      : null,
    last_seen: lastEvent
      ? {
          gate: lastEvent.gate_id
            ? { id: lastEvent.gate_id._id, name: lastEvent.gate_id.gate_name, type: lastEvent.gate_id.gate_type }
            : null,
          event_type: lastEvent.event_type,
          event_time: lastEvent.event_time,
        }
      : null,
  };
}

module.exports = {
  PLATE_DIR,
  processDetection,
  reprocessDetection,
  discardDetection,
  getVehicleStatus,
  durationMinutes,
};
