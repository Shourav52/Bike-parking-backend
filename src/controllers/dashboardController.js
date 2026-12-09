const { getSummary } = require('../services/dashboardService');

// GET /api/dashboard/summary
async function summary(req, res) {
  res.json({ success: true, data: await getSummary() });
}

module.exports = { summary };
