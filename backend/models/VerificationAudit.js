const mongoose = require("mongoose");

const verificationAuditSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: "AgentAccount", required: true, immutable: true },
  requestId: { type: mongoose.Schema.Types.ObjectId, ref: "VerificationRequest", default: null, immutable: true },
  action: { type: String, enum: ["approved", "removed", "rejected"], required: true, immutable: true },
  actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  reason: { type: String, trim: true, maxlength: 1000, default: "", immutable: true },
}, { timestamps: true });