const mongoose = require('mongoose');
const { Alert } = require('../models');
const { ALERT_TYPES } = require('../models/Alert');
const httpError = require('../utils/httpError');
const { emit } = require('../socket');
const { requireObjectId, pagination } = require('../utils/validate');

// GET /api/alerts?status=open|resolved&alert_type=&page=&limit=
async function listAlerts(req, res) {
  const filter = {};
  if (req.query.status) {
    if (!['open', 'resolved'].includes(req.query.status)) throw httpError(400, 'status must be open or resolved');
    filter.is_resolved = req.query.status === 'resolved';
  }
  if (req.query.alert_type) {
    if (!ALERT_TYPES.includes(req.query.alert_type)) throw httpError(400, `alert_type must be one of ${ALERT_TYPES.join(', ')}`);
    filter.alert_type = req.query.alert_type;
  }

  const { page, limit, skip } = pagination(req.query);
  const [items, total] = await Promise.all([
    Alert.find(filter)
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(limit)
      .populate({
        path: 'detection_id',
        select: 'plate_number raw_text confidence image_url gate_id detected_at',
        populate: { path: 'gate_id', select: 'gate_name gate_type' },
      })
      .lean(),
    Alert.countDocuments(filter),
  ]);

  res.json({ success: true, page, limit, total, items });
}

// PATCH /api/alerts/:id   body: { is_resolved: true }
async function resolveAlert(req, res) {
  if (req.body?.is_resolved !== true) throw httpError(400, 'Send { "is_resolved": true }');

  const resolvedBy = mongoose.isValidObjectId(req.admin?.id) ? req.admin.id : null;
  const alert = await Alert.findOneAndUpdate(
    { _id: requireObjectId(req.params.id, 'id'), is_resolved: false },
    { $set: { is_resolved: true, resolved_by: resolvedBy, resolved_at: new Date() } },
    { new: true }
  );
  if (!alert) throw httpError(404, 'Open alert not found');

  emit('alert:resolved', { alert_id: alert._id });
  res.json({ success: true, data: alert });
}

module.exports = { listAlerts, resolveAlert };
