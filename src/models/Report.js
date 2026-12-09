// Generated parking reports (ER: reports). FR-25.
const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema(
  {
    report_type: { type: String, enum: ['DAILY', 'WEEKLY'], required: true },
    period_start: { type: Date, required: true },
    period_end: { type: Date, required: true },
    generated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    file_url: { type: String, default: null },
    file_path: { type: String, default: null, select: false },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    generated_at: { type: Date, default: Date.now },
  },
  { collection: 'reports', versionKey: false }
);

reportSchema.index({ generated_at: -1 });

module.exports = mongoose.models.Report || mongoose.model('Report', reportSchema);
