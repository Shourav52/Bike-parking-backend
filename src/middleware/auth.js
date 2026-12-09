// Admin auth (FR-02, FR-04, NFR-05).
// Token payload: { id, role, jti }. Every request checks that the token is valid,
// was not logged out, and that the admin account is still active.
// While developing without logging in, AUTH_DISABLED=true skips the check.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const httpError = require('../utils/httpError');
const { Admin, RevokedToken } = require('../models');

function signToken(admin) {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ id: String(admin._id), role: admin.role, jti }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
  return token;
}

async function verifyAdmin(req, res, next) {
  if (env.AUTH_DISABLED) {
    req.admin = { id: null, role: 'SUPER_ADMIN', devMode: true };
    return next();
  }
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw httpError(401, 'Login required');

    let payload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET);
    } catch {
      throw httpError(401, 'Session expired, please log in again');
    }

    const [revoked, admin] = await Promise.all([
      RevokedToken.exists({ jti: payload.jti }),
      Admin.findById(payload.id).select('role is_active').lean(),
    ]);
    if (revoked) throw httpError(401, 'Session ended, please log in again');
    if (!admin || !admin.is_active) throw httpError(401, 'Account is not active');

    req.admin = { id: String(admin._id), role: admin.role, jti: payload.jti, exp: payload.exp };
    return next();
  } catch (err) {
    return next(err);
  }
}

// FR-04: only the listed roles may use the route.
function requireRole(...roles) {
  return (req, res, next) => {
    if (env.AUTH_DISABLED) return next();
    if (!req.admin || !roles.includes(req.admin.role)) return next(httpError(403, 'You do not have permission for this'));
    return next();
  };
}

// The Python vision service authenticates with a shared key (NFR-16).
function verifyVisionService(req, res, next) {
  const given = String(req.headers['x-service-key'] || '');
  const expected = env.VISION_SERVICE_KEY;
  const ok =
    given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return next(httpError(401, 'Invalid service key'));
  return next();
}

module.exports = { signToken, verifyAdmin, requireRole, verifyVisionService };
