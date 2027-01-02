const mongoose = require("mongoose");

const manualPaymentAuditEventSchema = new mongoose.Schema(
  {
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ManualPayment",
      required: true,
      immutable: true,
    },
    action: {
      type: String,
      enum: ["created", "verified", "rejected"],
      required: true,
      immutable: true,
    },
    actorUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    fromStatus: {
      type: String,
      enum: ["pending", "verified", "rejected", null],
      default: null,
      immutable: true,
    },
    toStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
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
  { timestamps: { createdAt: true, updatedAt: false } },
);

manualPaymentAuditEventSchema.index(
  { paymentId: 1, action: 1 },
  { unique: true, name: "manual_payment_audit_payment_action_unique" },
);
manualPaymentAuditEventSchema.index(
  { paymentId: 1, createdAt: 1 },
  { name: "manual_payment_audit_payment_created" },
);
manualPaymentAuditEventSchema.index(
  { createdAt: -1 },
  { name: "manual_payment_audit_created_desc" },
);

for (const operation of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
]) {
  manualPaymentAuditEventSchema.pre(operation, function rejectAuditMutation() {
    throw new Error("Manual payment audit events are append-only.");
  });
}

manualPaymentAuditEventSchema.pre(
  "deleteOne",
  { document: true, query: false },
  function rejectAuditDocumentDelete() {
    throw Object.assign(
      new Error("Manual payment audit events are append-only."),
      {
        code: "MANUAL_FINANCE_MUTATION_BLOCKED",
      },
    );
  },
);

manualPaymentAuditEventSchema.pre("bulkWrite", function rejectAuditBulkWrite() {
  throw new Error(
    "Manual payment audit events are append-only and cannot be bulk-mutated.",
  );
});

const ManualPaymentAuditEvent = mongoose.model(
  "ManualPaymentAuditEvent",
  manualPaymentAuditEventSchema,
);
require("../utils/protectManualFinanceMutations")(ManualPaymentAuditEvent);

// Raw collection/native-driver calls bypass Mongoose guards. Production finance routes do not use them.
module.exports = ManualPaymentAuditEvent;
