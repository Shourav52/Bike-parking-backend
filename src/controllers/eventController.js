const { ParkingEvent } = require('../models');
const { EVENT_TYPES } = require('../models/ParkingEvent');
const parkingService = require('../services/parkingService');
const httpError = require('../utils/httpError');
const { normalizePlate } = require('../utils/plate');
const { requireObjectId, dayRange, pagination } = require('../utils/validate');

// POST /api/events   (called by the Python vision service)
// body: { plate_number, raw_text?, confidence, gate_id, image_url?, detected_at?, event_type? }
async function createEvent(req, res) {
  const { plate_number, raw_text, confidence, gate_id, image_url, image_base64, detected_at, event_type } = req.body || {};

  const gateId = requireObjectId(gate_id, 'gate_id');
  const conf = Number(confidence);
  if (!Number.isFinite(conf) || conf < 0 || conf > 1) throw httpError(400, 'confidence must be a number from 0 to 1');
  if (typeof plate_number !== 'string' && typeof raw_text !== 'string') {
    throw httpError(400, 'plate_number or raw_text is required');
  }
  if (event_type !== undefined && !['ENTRY', 'EXIT'].includes(event_type)) {
    throw httpError(400, 'event_type must be ENTRY or EXIT');
  }

  // detected_at lets buffered frames keep their real capture time (NFR-08).
  let detectedAt = new Date();
  if (detected_at !== undefined) {
    detectedAt = new Date(detected_at);
    if (Number.isNaN(detectedAt.getTime())) throw httpError(400, 'detected_at is not a valid date');
  }

  const result = await parkingService.processDetection({
    plate_number,
    raw_text,
    confidence: conf,
    gate_id: gateId,
    image_url: typeof image_url === 'string' ? image_url : undefined,
    image_base64: typeof image_base64 === 'string' ? image_base64 : undefined,
    detected_at: detectedAt,
    event_type,
  });

  res.status(201).json({
    success: true,
    outcome: result.outcome,
    detection_id: result.detection?._id,
    event_id: result.event?._id || null,
    session_id: result.parkingSession?._id || null,
    alert_id: result.alert?._id || null,
    duration_min: result.parkingSession?.duration_min ?? null,
  });
}

// GET /api/events?vehicle_id=&plate=&date=YYYY-MM-DD&event_type=&gate_id=&page=&limit=
async function listEvents(req, res) {
  const filter = {};
  if (req.query.vehicle_id) filter.vehicle_id = requireObjectId(req.query.vehicle_id, 'vehicle_id');
  if (req.query.gate_id) filter.gate_id = requireObjectId(req.query.gate_id, 'gate_id');
  if (req.query.plate) filter.plate_number = normalizePlate(String(req.query.plate));
  if (req.query.event_type) {
    if (!EVENT_TYPES.includes(req.query.event_type)) throw httpError(400, `event_type must be one of ${EVENT_TYPES.join(', ')}`);
    filter.event_type = req.query.event_type;
  }
  if (req.query.date) {
    const { start, end } = dayRange(req.query.date);
    filter.event_time = { $gte: start, $lt: end };
  }

  const { page, limit, skip } = pagination(req.query);
  const [items, total] = await Promise.all([
    ParkingEvent.find(filter)
      .sort({ event_time: -1 })
      .skip(skip)
      .limit(limit)
      .populate('gate_id', 'gate_name gate_type')
      .populate('vehicle_id', 'plate_number owner_name student_id')
      .lean(),
    ParkingEvent.countDocuments(filter),
  ]);

  res.json({ success: true, page, limit, total, items });
}

module.exports = { createEvent, listEvents };
