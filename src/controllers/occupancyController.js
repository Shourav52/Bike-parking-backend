const { OccupancySnapshot } = require('../models');
const { getOccupancy } = require('../services/occupancyService');
const httpError = require('../utils/httpError');

// GET /api/occupancy  -> { total_inside, per_gate: [...], updated_at }
async function current(req, res) {
  res.json({ success: true, data: await getOccupancy() });
}

// GET /api/occupancy/snapshots?from=ISO&to=ISO   (history for charts and reports)
async function snapshots(req, res) {
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 24 * 60 * 60 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw httpError(400, 'from / to must be valid dates');

  const items = await OccupancySnapshot.find({ captured_at: { $gte: from, $lte: to } })
    .sort({ captured_at: 1 })
    .populate('gate_id', 'gate_name')
    .lean();
  res.json({ success: true, from, to, items });
}

module.exports = { current, snapshots };
