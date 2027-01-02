const mongoose = require("mongoose");
const agencyContactAuditSchema = new mongoose.Schema(
  {
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AgentAccount",
      required: true,
      immutable: true,
    },
    propertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      required: true,
      immutable: true,
    },
    previousContactUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    newContactUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  { timestamps: true },
);
agencyContactAuditSchema.index({ accountId: 1, createdAt: -1 });
agencyContactAuditSchema.index({ propertyId: 1, createdAt: -1 });

for (const op of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
]) {
  agencyContactAuditSchema.pre(op, function rejectAuditMutation() {
    throw new Error("Agency contact audit is append-only.");
  });
}

module.exports = mongoose.model("AgencyContactAudit", agencyContactAuditSchema);
