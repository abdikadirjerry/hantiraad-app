const mongoose = require("mongoose");
const agencyContactAuditSchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: "AgentAccount", required: true, immutable: true },
  propertyId: { type: mongoose.Schema.Types.ObjectId, ref: "Property", required: true, immutable: true },
  previousContactUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  newContactUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
}, { timestamps: true });
