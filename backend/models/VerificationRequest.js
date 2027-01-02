const mongoose = require("mongoose");

const verificationRequestSchema = new mongoose.Schema(
  {
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AgentAccount",
      required: true,
      immutable: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "removed"],
      default: "pending",
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    reason: { type: String, trim: true, maxlength: 1000, default: "" },
  },
  { timestamps: true },
);

verificationRequestSchema.index({ userId: 1, createdAt: -1 });
verificationRequestSchema.index({ status: 1, createdAt: 1 });
verificationRequestSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

module.exports = mongoose.model(
  "VerificationRequest",
  verificationRequestSchema,
);
