// Admin accounts (ER: admins). OWNER: Auth module (FR-01 to FR-04).
const mongoose = require('mongoose');

const ROLES = ['SUPER_ADMIN', 'ADMIN'];

const adminSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password_hash: { type: String, required: true, select: false },
    full_name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    role: { type: String, enum: ROLES, default: 'ADMIN' },
    is_active: { type: Boolean, default: true },
    created_at: { type: Date, default: Date.now },
    // Password reset (FR-03): only the hash of the token is stored.
    reset_token_hash: { type: String, default: null, select: false },
    reset_expires_at: { type: Date, default: null, select: false },
  },
  { collection: 'admins', versionKey: false }
);

adminSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id,
    username: this.username,
    full_name: this.full_name,
    email: this.email,
    role: this.role,
    is_active: this.is_active,
    created_at: this.created_at,
  };
};

module.exports = mongoose.models.Admin || mongoose.model('Admin', adminSchema);
module.exports.ROLES = ROLES;
