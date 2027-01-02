const mongoose = require("mongoose");

const manualPaymentAuditEventSchema = new mongoose.Schema({
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: "ManualPayment", required: true, immutable: true },
  action: { type: String, enum: ["created", "verified", "rejected"], required: true, immutable: true },
  actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  fromStatus: { type: String, enum: ["pending", "verified", "rejected", null], default: null, immutable: true },
  toStatus: { type: String, enum: ["pending", "verified", "rejected"], required: true, immutable: true },
  reason: { type: String, trim: true, maxlength: 1000, default: "", immutable: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

manualPaymentAuditEventSchema.index({ paymentId: 1, action: 1 }, { unique: true, name: "manual_payment_audit_payment_action_unique" });
manualPaymentAuditEventSchema.index({ paymentId: 1, createdAt: 1 }, { name: "manual_payment_audit_payment_created" });
manualPaymentAuditEventSchema.index({ createdAt: -1 }, { name: "manual_payment_audit_created_desc" });

