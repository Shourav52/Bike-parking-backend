const { ParkingSession } = require('../models');
const httpError = require('../utils/httpError');
const { requireObjectId, dayRange, pagination } = require('../utils/validate');

// GET /api/sessions?vehicle_id=&is_open=true|false&date=YYYY-MM-DD&page=&limit=
async function listSessions(req, res) {
  const filter = {};
  if (req.query.vehicle_id) filter.vehicle_id = requireObjectId(req.query.vehicle_id, 'vehicle_id');
  if (req.query.is_open !== undefined) {
    if (!['true', 'false'].includes(req.query.is_open)) throw httpError(400, 'is_open must be true or false');
    filter.is_open = req.query.is_open === 'true';
  }
  if (req.query.date) {
    const { start, end } = dayRange(req.query.date);
    filter.entry_time = { $gte: start, $lt: end };
  }

  const { page, limit, skip } = pagination(req.query);
  const [items, total] = await Promise.all([
    ParkingSession.find(filter)
      .sort({ entry_time: -1 })
      .skip(skip)
      .limit(limit)
      .populate('vehicle_id', 'plate_number owner_name student_id')
      .lean(),
    ParkingSession.countDocuments(filter),
  ]);

  res.json({ success: true, page, limit, total, items });
}

module.exports = { listSessions };
