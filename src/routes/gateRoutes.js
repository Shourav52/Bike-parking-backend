// Read-only gate list, used by the dashboard (per-gate occupancy) and the vision service (gate ids).
const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const { Gate } = require('../models');

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const gates = await Gate.find().sort({ gate_name: 1 }).lean();
    res.json({ success: true, items: gates });
  })
);

module.exports = router;
