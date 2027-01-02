const mongoose = require("mongoose");
const agentAccountSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["personal", "agency"], required: true },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    name: { type: String, trim: true, maxlength: 120, default: "" },
    status: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
      index: true,
    },
    membershipVersion: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true },
);

agentAccountSchema.index(
  { ownerUserId: 1, type: 1 },
  { unique: true, partialFilterExpression: { type: "personal" } },
);
agentAccountSchema.index({ ownerUserId: 1 });

module.exports = mongoose.model("AgentAccount", agentAccountSchema);
