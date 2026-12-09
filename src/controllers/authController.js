// Admin authentication (FR-01 to FR-04). Follows the login/logout sequence diagram.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { Admin, RevokedToken } = require('../models');
const { ROLES } = require('../models/Admin');
const httpError = require('../utils/httpError');
const { signToken } = require('../middleware/auth');
const { requireString, validatePassword, requireObjectId } = require('../utils/validate');

const RESET_MINUTES = 30;
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// GET /api/auth/setup-status -> { needs_setup } (true when no admin exists yet)
async function setupStatus(req, res) {
  const count = await Admin.estimatedDocumentCount();
  res.json({ success: true, needs_setup: count === 0 });
}

// POST /api/auth/register  (FR-01)
// The very first account becomes SUPER_ADMIN. After that only a SUPER_ADMIN can add admins.
async function register(req, res) {
  const username = requireString(req.body, 'username', { min: 3, max: 40, label: 'Username' }).toLowerCase();
  if (!/^[a-z0-9._-]+$/.test(username)) throw httpError(400, 'Username can only have letters, numbers, . _ -');
  const fullName = requireString(req.body, 'full_name', { max: 100, label: 'Full name' });
  const email = requireString(req.body, 'email', { max: 120, label: 'Email' }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Email is not valid');
  const password = validatePassword(req.body.password);

  const isFirst = (await Admin.estimatedDocumentCount()) === 0;
  let role = 'ADMIN';
  if (isFirst) role = 'SUPER_ADMIN';
  else if (req.body.role !== undefined) {
    if (!ROLES.includes(req.body.role)) throw httpError(400, `role must be one of ${ROLES.join(', ')}`);
    role = req.body.role;
  }

  const exists = await Admin.exists({ $or: [{ username }, { email }] });
  if (exists) throw httpError(409, 'Username or email is already used');

  const admin = await Admin.create({
    username,
    full_name: fullName,
    email,
    role,
    password_hash: await bcrypt.hash(password, 10),
  });
  res.status(201).json({ success: true, data: admin.toPublic() });
}

// POST /api/auth/login  (FR-02)
async function login(req, res) {
  const login = requireString(req.body, 'username', { label: 'Username' }).toLowerCase();
  const password = requireString(req.body, 'password', { label: 'Password', max: 72 });

  const admin = await Admin.findOne({ $or: [{ username: login }, { email: login }] }).select('+password_hash');
  const ok = admin ? await bcrypt.compare(password, admin.password_hash) : false;
  if (!admin || !ok) throw httpError(401, 'Wrong username or password');
  if (!admin.is_active) throw httpError(403, 'This account has been deactivated');

  res.json({ success: true, token: signToken(admin), admin: admin.toPublic() });
}

// POST /api/auth/logout  (FR-02) - the token can no longer be used.
async function logout(req, res) {
  if (req.admin?.jti) {
    await RevokedToken.updateOne(
      { jti: req.admin.jti },
      { $setOnInsert: { jti: req.admin.jti, expires_at: new Date(req.admin.exp * 1000) } },
      { upsert: true }
    );
  }
  res.json({ success: true, message: 'Logged out' });
}

// GET /api/auth/me
async function me(req, res) {
  if (!req.admin?.id) return res.json({ success: true, data: null, devMode: true });
  const admin = await Admin.findById(req.admin.id);
  if (!admin) throw httpError(404, 'Admin not found');
  return res.json({ success: true, data: admin.toPublic() });
}

// POST /api/auth/forgot-password  (FR-03)
// Always answers the same way, so nobody can find out which emails exist.
// Email sending is not part of this project, so in development the reset link
// is printed in the server console and returned in the response.
async function forgotPassword(req, res) {
  const email = requireString(req.body, 'email', { label: 'Email' }).toLowerCase();
  const admin = await Admin.findOne({ email, is_active: true });
  const response = { success: true, message: 'If this email is registered, a reset link has been created.' };

  if (admin) {
    const token = crypto.randomBytes(32).toString('hex');
    admin.reset_token_hash = sha256(token);
    admin.reset_expires_at = new Date(Date.now() + RESET_MINUTES * 60000);
    await admin.save();

    const link = `${env.CLIENT_URL}/reset-password?token=${token}`;
    console.log(`[auth] Password reset link for ${email} (valid ${RESET_MINUTES} min): ${link}`);
    if (env.NODE_ENV !== 'production') response.dev_reset_link = link;
  }
  res.json(response);
}

// POST /api/auth/reset-password  (FR-03)  body: { token, password }
async function resetPassword(req, res) {
  const token = requireString(req.body, 'token', { label: 'Reset token', max: 200 });
  const password = validatePassword(req.body.password);

  const admin = await Admin.findOne({
    reset_token_hash: sha256(token),
    reset_expires_at: { $gt: new Date() },
  }).select('+reset_token_hash +reset_expires_at');
  if (!admin) throw httpError(400, 'Reset link is invalid or has expired');

  admin.password_hash = await bcrypt.hash(password, 10);
  admin.reset_token_hash = null;
  admin.reset_expires_at = null;
  await admin.save();
  res.json({ success: true, message: 'Password changed. You can log in now.' });
}

// POST /api/auth/change-password  (logged in)  body: { current_password, new_password }
async function changePassword(req, res) {
  if (!req.admin?.id) throw httpError(400, 'Log in to change the password');
  const current = requireString(req.body, 'current_password', { label: 'Current password', max: 72 });
  const next = validatePassword(req.body.new_password, 'New password');

  const admin = await Admin.findById(req.admin.id).select('+password_hash');
  if (!admin || !(await bcrypt.compare(current, admin.password_hash))) {
    throw httpError(400, 'Current password is wrong');
  }
  admin.password_hash = await bcrypt.hash(next, 10);
  await admin.save();
  res.json({ success: true, message: 'Password changed' });
}

// GET /api/admins  (SUPER_ADMIN)
async function listAdmins(req, res) {
  const admins = await Admin.find().sort({ created_at: 1 });
  res.json({ success: true, items: admins.map((a) => a.toPublic()) });
}

// PATCH /api/admins/:id  (SUPER_ADMIN)  body: { is_active?, role? }
async function updateAdmin(req, res) {
  const id = requireObjectId(req.params.id, 'id');
  if (req.admin?.id && String(id) === req.admin.id) throw httpError(400, 'You cannot change your own account here');

  const update = {};
  if (req.body.is_active !== undefined) {
    if (typeof req.body.is_active !== 'boolean') throw httpError(400, 'is_active must be true or false');
    update.is_active = req.body.is_active;
  }
  if (req.body.role !== undefined) {
    if (!ROLES.includes(req.body.role)) throw httpError(400, `role must be one of ${ROLES.join(', ')}`);
    update.role = req.body.role;
  }
  if (!Object.keys(update).length) throw httpError(400, 'Nothing to update');

  const admin = await Admin.findByIdAndUpdate(id, { $set: update }, { new: true });
  if (!admin) throw httpError(404, 'Admin not found');
  res.json({ success: true, data: admin.toPublic() });
}

module.exports = {
  setupStatus,
  register,
  login,
  logout,
  me,
  forgotPassword,
  resetPassword,
  changePassword,
  listAdmins,
  updateAdmin,
};


