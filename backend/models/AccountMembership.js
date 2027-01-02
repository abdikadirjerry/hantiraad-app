const mongoose = require("mongoose");
const accountMembershipSchema = new mongoose.Schema(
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
    },
    normalizedEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    role: { type: String, enum: ["owner", "admin", "member"], required: true },
    status: {
      type: String,
      enum: ["invited", "active", "revoked"],
      default: "invited",
      index: true,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    expiresAt: { type: Date, default: null },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
accountMembershipSchema.index(
  { accountId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
accountMembershipSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
accountMembershipSchema.index(
  { accountId: 1, normalizedEmail: 1 },
  { unique: true, partialFilterExpression: { status: "invited" } },
);
accountMembershipSchema.index({ accountId: 1, status: 1, expiresAt: 1 });
accountMembershipSchema.index(
  { accountId: 1, role: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "active", role: "owner" },
  },
);

module.exports = mongoose.model("AccountMembership", accountMembershipSchema);
