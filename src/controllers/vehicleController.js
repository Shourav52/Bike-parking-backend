// Vehicle management (FR-05 to FR-07) and vehicle search (FR-20).
// Follows the vehicle registration sequence diagram (duplicate plate -> 409 Conflict).
const mongoose = require('mongoose');
const { Vehicle, ParkingSession } = require('../models');
const httpError = require('../utils/httpError');
const { normalizePlate } = require('../utils/plate');
const parkingService = require('../services/parkingService');
const {
  requireObjectId,
  pagination,
  requireString,
  optionalString,
  escapeRegex,
} = require('../utils/validate');

const TEXT_FIELDS = ['owner_name', 'student_id', 'department', 'brand', 'model', 'colour'];

function readVehicleBody(body, { partial }) {
  const data = {};
  if (!partial || body.plate_number !== undefined) {
    const plate = normalizePlate(requireString(body, 'plate_number', { max: 40, label: 'Plate number' }));
    if (plate.length < 4) throw httpError(400, 'Plate number is too short');
    data.plate_number = plate;
  }
  if (!partial || body.owner_name !== undefined) {
    data.owner_name = requireString(body, 'owner_name', { max: 100, label: 'Owner name' });
  }
  if (!partial || body.student_id !== undefined) {
    data.student_id = requireString(body, 'student_id', { max: 40, label: 'Student ID' });
  }
  for (const field of TEXT_FIELDS.slice(2)) {
    const value = optionalString(body, field, { max: 60 });
    if (value !== undefined) data[field] = value;
  }
  if (partial && !Object.keys(data).length) throw httpError(400, 'Nothing to update');
  return data;
}

function adminObjectId(req) {
  return mongoose.isValidObjectId(req.admin?.id) ? req.admin.id : null;
}

// GET /api/vehicles?q=&status=registered|removed|all&department=&page=&limit=
async function listVehicles(req, res) {
  const filter = {};
  const status = req.query.status || 'registered';
  if (status === 'registered') filter.is_registered = true;
  else if (status === 'removed') filter.is_registered = false;
  else if (status !== 'all') throw httpError(400, 'status must be registered, removed or all');

  if (req.query.department) filter.department = String(req.query.department);
  if (req.query.q) {
    const q = String(req.query.q).trim();
    const plateQ = normalizePlate(q);
    filter.$or = [
      { student_id: new RegExp(escapeRegex(q), 'i') },
      { owner_name: new RegExp(escapeRegex(q), 'i') },
    ];
    if (plateQ) filter.$or.push({ plate_number: new RegExp(escapeRegex(plateQ)) });
  }

  const { page, limit, skip } = pagination(req.query);
  const [items, total] = await Promise.all([
    Vehicle.find(filter).sort({ registered_at: -1 }).skip(skip).limit(limit).lean(),
    Vehicle.countDocuments(filter),
  ]);
  res.json({ success: true, page, limit, total, items });
}

// GET /api/vehicles/search?q=   (FR-20) -> matching vehicles with their current parking status
async function searchVehicles(req, res) {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) throw httpError(400, 'Type at least 2 characters to search');
  const plateQ = normalizePlate(q);

  const or = [{ student_id: new RegExp(`^${escapeRegex(q)}`, 'i') }];
  if (plateQ) or.push({ plate_number: new RegExp(escapeRegex(plateQ)) });

  const vehicles = await Vehicle.find({ $or: or }).sort({ is_registered: -1, plate_number: 1 }).limit(20);
  const items = await Promise.all(
    vehicles.map(async (v) => ({ ...(await parkingService.getVehicleStatus(v)), is_registered: v.is_registered }))
  );
  res.json({ success: true, total: items.length, items });
}

// GET /api/vehicles/:id
async function getVehicle(req, res) {
  const vehicle = await Vehicle.findById(requireObjectId(req.params.id, 'id')).lean();
  if (!vehicle) throw httpError(404, 'Vehicle not found');
  res.json({ success: true, data: vehicle });
}

// POST /api/vehicles   (FR-05, FR-07)
async function createVehicle(req, res) {
  const data = readVehicleBody(req.body || {}, { partial: false });
  const existing = await Vehicle.findOne({ plate_number: data.plate_number });

  if (existing && existing.is_registered) {
    throw httpError(409, `Plate ${data.plate_number} is already registered to ${existing.owner_name}`);
  }

  let vehicle;
  if (existing) {
    // A removed vehicle is registered again: keep the same record so its old history stays linked.
    Object.assign(existing, data, {
      is_registered: true,
      registered_by: adminObjectId(req),
      registered_at: new Date(),
    });
    vehicle = await existing.save();
  } else {
    vehicle = await Vehicle.create({ ...data, is_registered: true, registered_by: adminObjectId(req) });
  }
  res.status(201).json({ success: true, data: vehicle });
}

// PATCH /api/vehicles/:id   (FR-06)
async function updateVehicle(req, res) {
  const id = requireObjectId(req.params.id, 'id');
  const data = readVehicleBody(req.body || {}, { partial: true });

  if (data.plate_number) {
    const clash = await Vehicle.findOne({ plate_number: data.plate_number, _id: { $ne: id } });
    if (clash) throw httpError(409, `Plate ${data.plate_number} already belongs to another vehicle`);
  }

  const vehicle = await Vehicle.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
  if (!vehicle) throw httpError(404, 'Vehicle not found');
  res.json({ success: true, data: vehicle });
}

// DELETE /api/vehicles/:id   (FR-06)
// The record is kept (is_registered = false) so past parking history stays linked.
async function removeVehicle(req, res) {
  const id = requireObjectId(req.params.id, 'id');
  const vehicle = await Vehicle.findById(id);
  if (!vehicle || !vehicle.is_registered) throw httpError(404, 'Registered vehicle not found');

  const inside = await ParkingSession.exists({ vehicle_id: id, is_open: true });
  if (inside) throw httpError(409, 'This motorcycle is inside the campus now. Remove it after it leaves.');

  vehicle.is_registered = false;
  await vehicle.save();
  res.json({ success: true, message: `${vehicle.plate_number} removed`, data: vehicle });
}

module.exports = { listVehicles, searchVehicles, getVehicle, createVehicle, updateVehicle, removeVehicle };
