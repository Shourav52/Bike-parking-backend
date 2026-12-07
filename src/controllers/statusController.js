const { Vehicle } = require('../models');
const parkingService = require('../services/parkingService');
const httpError = require('../utils/httpError');
const { normalizePlate } = require('../utils/plate');
const { requireObjectId } = require('../utils/validate');

// GET /api/vehicles/:id/status
async function statusById(req, res) {
  const vehicle = await Vehicle.findById(requireObjectId(req.params.id, 'id'));
  if (!vehicle) throw httpError(404, 'Vehicle not found');
  res.json({ success: true, data: await parkingService.getVehicleStatus(vehicle) });
}

// GET /api/status?plate=...   or   /api/status?student_id=...
async function statusByQuery(req, res) {
  let vehicles = [];
  if (req.query.plate) {
    const plate = normalizePlate(String(req.query.plate));
    const vehicle = await Vehicle.findOne({ plate_number: plate });
    if (vehicle) vehicles = [vehicle];
  } else if (req.query.student_id) {
    vehicles = await Vehicle.find({ student_id: String(req.query.student_id).trim() });
  } else {
    throw httpError(400, 'Give plate or student_id');
  }
  if (!vehicles.length) throw httpError(404, 'No registered vehicle found');

  const data = await Promise.all(vehicles.map((v) => parkingService.getVehicleStatus(v)));
  res.json({ success: true, data });
}

module.exports = { statusById, statusByQuery };
