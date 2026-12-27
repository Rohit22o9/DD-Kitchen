const mongoose = require('mongoose');

/**
 * Who did what, when. Append-only: the application has no way to edit or
 * delete an entry (updates and deletes through this model are refused).
 */
const auditLogSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now, immutable: true },
    actor: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      role: { type: String, default: '' },
    },
    action: { type: String, required: true }, // e.g. booking.approved
    entity_type: { type: String, default: '' },
    entity_id: { type: String, default: '' },
    summary: { type: String, required: true, maxlength: 500 },
    changes: { type: mongoose.Schema.Types.Mixed }, // { field: { from, to } }
    ip: { type: String, default: '' },
    request_id: { type: String, default: '' },
  },
  { versionKey: false }
);

auditLogSchema.index({ at: -1 });
auditLogSchema.index({ action: 1, at: -1 });
auditLogSchema.index({ entity_id: 1, at: -1 });
auditLogSchema.index({ 'actor.id': 1, at: -1 });

const refuse = async () => {
  throw new Error('Audit log entries cannot be changed or deleted.');
};
auditLogSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete'], refuse);

auditLogSchema.methods.toPublicShape = function toPublicShape() {
  return {
    id: this._id.toString(),
    at: this.at.toISOString(),
    actor: { id: this.actor?.id?.toString(), name: this.actor?.name, email: this.actor?.email, role: this.actor?.role },
    action: this.action,
    entity_type: this.entity_type,
    entity_id: this.entity_id,
    summary: this.summary,
    changes: this.changes,
    ip: this.ip,
  };
};

module.exports = mongoose.model('AuditLog', auditLogSchema);
