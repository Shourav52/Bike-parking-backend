// Low-confidence review queue (FR-22). Follows the review sequence diagram:
// GET /api/detections?needs_review=true -> admin corrects or discards -> PATCH /api/detections/{id}.
const fs = require('fs');
const path = require('path');
const { Detection, PlateImage } = require('../models');
const parkingService = require('../services/parkingService');
const httpError = require('../utils/httpError');
const { emit } = require('../socket');
const { requireObjectId, pagination } = require('../utils/validate');

const STATUSES = ['PENDING', 'CORRECTED', 'DISCARDED'];

// GET /api/detections?status=PENDING|CORRECTED|DISCARDED  (needs_review=true is the same as PENDING)
async function listDetections(req, res) {
  let status = req.query.status || 'PENDING';
  if (req.query.needs_review === 'true') status = 'PENDING';
  if (!STATUSES.includes(status)) throw httpError(400, `status must be one of ${STATUSES.join(', ')}`);

  const filter = { review_status: status };
  const { page, limit, skip } = pagination(req.query);
  const [items, total] = await Promise.all([
    Detection.find(filter)
      .sort({ detected_at: status === 'PENDING' ? 1 : -1 })
      .skip(skip)
      .limit(limit)
      .populate('gate_id', 'gate_name gate_type')
      .populate('matched_vehicle_id', 'plate_number owner_name')
      .lean(),
    Detection.countDocuments(filter),
  ]);
  res.json({ success: true, page, limit, total, items });
}

// PATCH /api/detections/:id
//   { "action": "correct", "plate_number": "..." }  -> fix the plate, re-run matching, create the entry/exit
//   { "action": "discard" }                          -> ignore this reading
async function reviewDetection(req, res) {
  const id = requireObjectId(req.params.id, 'id');
  const { action, plate_number } = req.body || {};

  if (action === 'correct') {
    if (typeof plate_number !== 'string' || !plate_number.trim()) throw httpError(400, 'plate_number is required');
    const result = await parkingService.reprocessDetection(id, plate_number);
    emit('detection:reviewed', { detection_id: id, outcome: result.outcome });
    return res.json({
      success: true,
      outcome: result.outcome,
      event_id: result.event?._id || null,
      alert_id: result.alert?._id || null,
    });
  }
  if (action === 'discard') {
    await parkingService.discardDetection(id);
    emit('detection:reviewed', { detection_id: id, outcome: 'DISCARDED' });
    return res.json({ success: true, outcome: 'DISCARDED' });
  }
  throw httpError(400, 'action must be "correct" or "discard"');
}

// GET /api/detections/:id/image   (login required; <img> tags send the token as ?token=)
// Images live in MongoDB; older ones saved on disk (local runs) are still served from the disk.
async function detectionImage(req, res) {
  const id = requireObjectId(req.params.id, 'id');
  res.set('Cache-Control', 'private, max-age=3600');
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');

  const stored = await PlateImage.findOne({ detection_id: id }).lean();
  if (stored) {
    res.type(stored.content_type || 'image/jpeg');
    return res.send(Buffer.from(stored.data.buffer || stored.data));
  }
  const file = path.join(parkingService.PLATE_DIR, `${id}.jpg`);
  if (!fs.existsSync(file)) throw httpError(404, 'Image not found');
  return res.sendFile(file);
}

module.exports = { listDetections, reviewDetection, detectionImage };
