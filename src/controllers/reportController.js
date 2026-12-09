const fs = require('fs');
const mongoose = require('mongoose');
const { Admin, Report } = require('../models');
const reportService = require('../services/reportService');
const httpError = require('../utils/httpError');
const { requireObjectId, pagination } = require('../utils/validate');

// POST /api/reports  body: { "type": "daily" | "weekly", "date": "YYYY-MM-DD" (optional, default today) }
async function createReport(req, res) {
  const type = String(req.body?.type || '').toUpperCase();
  if (!['DAILY', 'WEEKLY'].includes(type)) throw httpError(400, 'type must be daily or weekly');

  let refDate = new Date();
  if (req.body?.date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.body.date)) throw httpError(400, 'date must be YYYY-MM-DD');
    refDate = new Date(`${req.body.date}T12:00:00`);
    if (Number.isNaN(refDate.getTime())) throw httpError(400, 'date is not valid');
    if (refDate > new Date(Date.now() + 24 * 3600 * 1000)) throw httpError(400, 'date cannot be in the future');
  }

  let admin = null;
  if (mongoose.isValidObjectId(req.admin?.id)) {
    const doc = await Admin.findById(req.admin.id).select('full_name').lean();
    admin = { id: req.admin.id, name: doc?.full_name };
  }

  const report = await reportService.generateReport({ type, refDate, admin });
  res.status(201).json({ success: true, data: report });
}

// GET /api/reports?page=&limit=
async function listReports(req, res) {
  const { page, limit, skip } = pagination(req.query);
  const [items, total] = await Promise.all([
    Report.find().sort({ generated_at: -1 }).skip(skip).limit(limit).populate('generated_by', 'full_name').lean(),
    Report.countDocuments(),
  ]);
  res.json({ success: true, page, limit, total, items });
}

// GET /api/reports/:id/download   (login required, NFR-19)
async function downloadReport(req, res) {
  const report = await Report.findById(requireObjectId(req.params.id, 'id')).select('+file_path').lean();
  if (!report || !report.file_path || !fs.existsSync(report.file_path)) throw httpError(404, 'Report file not found');
  const day = report.period_start.toISOString().slice(0, 10);
  res.download(report.file_path, `parking-report-${report.report_type.toLowerCase()}-${day}.pdf`);
}

module.exports = { createReport, listReports, downloadReport };
