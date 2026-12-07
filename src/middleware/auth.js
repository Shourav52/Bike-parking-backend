// Admin auth (NFR-05): verifies the JWT issued by Member 1's login API.
// Expected token payload: { id: <admin _id>, role: <string> }.
// While Member 1's login is not ready, set AUTH_DISABLED=true in .env.
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const httpError = require('../utils/httpError');

function verifyAdmin(req, res, next) {
  if (env.AUTH_DISABLED) {
    req.admin = { id: null, role: 'admin', devMode: true };
    return next();
  }
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(httpError(401, 'Login required'));
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    req.admin = { id: payload.id, role: payload.role };
    return next();
  } catch {
    return next(httpError(401, 'Invalid or expired token'));
  }
}

// Role check for routes that only some roles may use (FR-04).
function requireRole(...roles) {
  return (req, res, next) => {
    if (env.AUTH_DISABLED) return next();
    if (!req.admin || !roles.includes(req.admin.role)) return next(httpError(403, 'Not allowed'));
    return next();
  };
}

// The Python vision service authenticates with a shared key (NFR-16).
function verifyVisionService(req, res, next) {
  if (req.headers['x-service-key'] !== env.VISION_SERVICE_KEY) {
    return next(httpError(401, 'Invalid service key'));
  }
  return next();
}

module.exports = { verifyAdmin, requireRole, verifyVisionService };
