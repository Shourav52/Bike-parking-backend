const mongoose = require('mongoose');
const httpError = require('./httpError');

function requireObjectId(value, field) {
  if (!mongoose.isValidObjectId(value)) throw httpError(400, `${field} must be a valid id`);
  return new mongoose.Types.ObjectId(String(value));
}

// "YYYY-MM-DD" -> { start, end } covering that whole day (server local time).
function dayRange(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw httpError(400, 'date must be YYYY-MM-DD');
  const start = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) throw httpError(400, 'date is not valid');
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function pagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

module.exports = { requireObjectId, dayRange, pagination };
