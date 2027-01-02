const mongoose = require("mongoose");

const verificationAuditSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AgentAccount",
      required: true,
      immutable: true,
    },
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VerificationRequest",
      default: null,
      immutable: true,
    },
    action: {
      type: String,
      enum: ["approved", "removed", "rejected"],
      required: true,
      immutable: true,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
      immutable: true,
    },
  },
  { timestamps: true },
);
verificationAuditSchema.index({ userId: 1, createdAt: -1 });
verificationAuditSchema.index({ accountId: 1, createdAt: -1 });
for (const op of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
]) {
  verificationAuditSchema.pre(op, function rejectAuditMutation() {
    throw new Error("Verification audit is append-only.");
  });
}

module.exports = mongoose.model("VerificationAudit", verificationAuditSchema);
