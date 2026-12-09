// Website "Gate camera" (FR-08 to FR-17): the browser sends a webcam frame, the Python plate
// reader reads it (internal HTTP API, NFR-16), and the reading is recorded like any detection.
const env = require('../config/env');
const { Vehicle } = require('../models');
const parkingService = require('../services/parkingService');
const httpError = require('../utils/httpError');
const { requireObjectId } = require('../utils/validate');

async function readPlate(imageBase64) {
  let res;
  try {
    res = await fetch(`${env.VISION_URL}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-service-key': env.VISION_SERVICE_KEY },
      body: JSON.stringify({ image_base64: imageBase64 }),
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw httpError(503, 'Plate reader is not running. Start it: cd vision-service && python server.py');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw httpError(502, `Plate reader error: ${body.message || res.status}`);
  return body;
}

// POST /api/scan   body: { gate_id, image_base64 }
async function scan(req, res) {
  const gateId = requireObjectId(req.body?.gate_id, 'gate_id');
  const image = req.body?.image_base64;
  if (typeof image !== 'string' || image.length < 100) throw httpError(400, 'image_base64 is required');

  const reading = await readPlate(image);
  if (!reading.found) {
    return res.json({ success: true, found: false, seconds: reading.seconds });
  }

  const result = await parkingService.processDetection({
    plate_number: reading.plate,
    raw_text: reading.raw_text,
    confidence: Number(reading.confidence) || 0,
    gate_id: gateId,
    image_base64: reading.plate_image_base64 || undefined,
    detected_at: new Date(),
  });

  const vehicle = result.event?.vehicle_id ? await Vehicle.findById(result.event.vehicle_id).lean() : null;
  return res.json({
    success: true,
    found: true,
    plate: reading.plate,
    raw_text: reading.raw_text,
    confidence: reading.confidence,
    seconds: reading.seconds,
    outcome: result.outcome,
    owner_name: vehicle?.owner_name || null,
    duration_min: result.parkingSession?.duration_min ?? null,
    suggested_plate: result.detection?.suggested_plate || null,
    image_url: result.detection?.image_url || null,
  });
}

module.exports = { scan };
