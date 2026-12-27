const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { PERMISSION_KEYS, effectivePermissions } = require('../config/permissions');

const documentSchema = new mongoose.Schema(
  {
    file_id: { type: mongoose.Schema.Types.ObjectId, required: true },
    filename: { type: String, required: true },
    content_type: { type: String, required: true },
    size: { type: Number, required: true },
    uploaded_at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    full_name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    password: { type: String, required: true, select: false },
    business_name: { type: String, trim: true, default: '', maxlength: 160 },
    abn: { type: String, trim: true, default: '' },
    phone: { type: String, trim: true, default: '', maxlength: 32 },
    role: { type: String, enum: ['hirer', 'staff_admin', 'super_admin'], default: 'hirer', index: true },
    // staff_admin only. Absent means every staff permission (accounts created before permissions existed).
    permissions: { type: [{ type: String, enum: PERMISSION_KEYS }], default: undefined },
    // A disabled account cannot sign in and its open sessions stop working at once.
    disabled_at: { type: Date },
    disabled_reason: { type: String, default: '', maxlength: 300 },
    last_login_at: { type: Date },
    // Bumped on password change: invalidates every token issued before it.
    token_version: { type: Number, default: 0 },
    terms_accepted_at: { type: Date },
    terms_version: { type: String },
    terms_accepted_ip: { type: String },
    // Email verification and password reset: only SHA-256 hashes of the tokens are stored.
    email_verified_at: { type: Date },
    verify_token_hash: { type: String, select: false },
    verify_token_expires: { type: Date, select: false },
    reset_token_hash: { type: String, select: false },
    reset_token_expires: { type: Date, select: false },
    // Two-factor authentication (TOTP). Secrets are encrypted at rest.
    totp_enabled: { type: Boolean, default: false },
    totp_secret: { type: String, select: false },
    totp_pending_secret: { type: String, select: false },
    totp_last_step: { type: Number, default: -1, select: false },
    documents: {
      food_safety_cert: { type: documentSchema, default: undefined },
      liability_insurance: { type: documentSchema, default: undefined },
    },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword() {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, env.BCRYPT_ROUNDS);
});

userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ reset_token_hash: 1 }, { sparse: true });
userSchema.index({ verify_token_hash: 1 }, { sparse: true });

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(String(candidate || ''), this.password);
};

userSchema.methods.toSafeJSON = function toSafeJSON() {
  const docs = this.documents || {};
  return {
    id: this._id.toString(),
    email: this.email,
    full_name: this.full_name,
    business_name: this.business_name,
    abn: this.abn,
    phone: this.phone,
    role: this.role,
    email_verified: Boolean(this.email_verified_at),
    two_factor_enabled: Boolean(this.totp_enabled),
    terms_accepted: Boolean(this.terms_accepted_at),
    terms_accepted_at: this.terms_accepted_at ? this.terms_accepted_at.toISOString() : undefined,
    terms_version: this.terms_version,
    food_safety_cert_name: docs.food_safety_cert?.filename,
    liability_insurance_name: docs.liability_insurance?.filename,
    disabled: Boolean(this.disabled_at),
    permissions: this.role === 'hirer' ? undefined : effectivePermissions(this),
    last_login_at: this.last_login_at?.toISOString(),
    created_at: this.createdAt ? this.createdAt.toISOString() : undefined,
  };
};

module.exports = mongoose.model('User', userSchema);
