const mongoose = require('mongoose');

/** Signed-out sessions. Only a hash of the token is kept, and only until it would have expired. */
const revokedTokenSchema = new mongoose.Schema({
  token_hash: { type: String, required: true, unique: true },
  expires_at: { type: Date, required: true },
});
revokedTokenSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RevokedToken', revokedTokenSchema);
