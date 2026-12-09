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

// Required trimmed string from a request body.
function requireString(body, field, { min = 1, max = 200, label = field } = {}) {
  const value = body ? body[field] : undefined;
  if (typeof value !== 'string' || value.trim().length < min) {
    throw httpError(400, min > 1 ? `${label} must be at least ${min} characters` : `${label} is required`);
  }
  if (value.trim().length > max) throw httpError(400, `${label} must be at most ${max} characters`);
  return value.trim();
}

// Optional trimmed string: undefined if not sent, '' allowed.
function optionalString(body, field, { max = 200, label = field } = {}) {
  const value = body ? body[field] : undefined;
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw httpError(400, `${label} must be text`);
  if (value.trim().length > max) throw httpError(400, `${label} must be at most ${max} characters`);
  return value.trim();
}

function validatePassword(password, label = 'Password') {
  if (typeof password !== 'string' || password.length < 8) throw httpError(400, `${label} must be at least 8 characters`);
  if (password.length > 72) throw httpError(400, `${label} must be at most 72 characters`);
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw httpError(400, `${label} must contain at least one letter and one number`);
  }
  return password;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports.requireString = requireString;
module.exports.optionalString = optionalString;
module.exports.validatePassword = validatePassword;
module.exports.escapeRegex = escapeRegex;
