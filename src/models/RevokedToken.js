// Tokens of admins who logged out (FR-02). MongoDB deletes each record
// automatically once the token would have expired anyway (TTL index).
const mongoose = require('mongoose');

const revokedTokenSchema = new mongoose.Schema(
  {
    jti: { type: String, required: true, unique: true },
    expires_at: { type: Date, required: true },
  },
  { collection: 'revoked_tokens', versionKey: false }
);

revokedTokenSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.RevokedToken || mongoose.model('RevokedToken', revokedTokenSchema);
