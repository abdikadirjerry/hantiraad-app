const mongoose = require("mongoose");

const CATEGORIES = ["commission", "service_fee", "subscription"];
const STATUSES = ["pending", "verified", "rejected"];
const MAX_PAYMENT_CENTS = "10000000000000";

const isIntegerDecimal = (value) => {
  if (value == null) return false;
  const text = value.toString();
  return (
    /^\d+$/.test(text) &&
    BigInt(text) > 0n &&
    BigInt(text) <= BigInt(MAX_PAYMENT_CENTS)
  );
};
const manualPaymentSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: CATEGORIES,
      required: true,
      immutable: true,
    },
    amountCents: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      immutable: true,
      validate: {
        validator: isIntegerDecimal,
        message:
          "Amount must be positive integer cents within the allowed limit.",
      },
    },

    currency: { type: String, enum: ["USD"], default: "USD", immutable: true },
    status: {
      type: String,
      enum: STATUSES,
      default: "pending",
      required: true,
    },
    reference: { type: String, required: true, immutable: true, trim: true },
    externalReference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
      immutable: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 500,
      immutable: true,
    },
    paymentDate: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    verifiedAt: { type: Date, default: null },
    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    rejectedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 1000, default: "" },
    idempotencyKey: {
      type: String,
      required: true,
      immutable: true,
      minlength: 8,
      maxlength: 128,
    },
    requestHash: {
      type: String,
      required: true,
      immutable: true,
      minlength: 64,
      maxlength: 64,
      select: false,
    },
  },
  { timestamps: true },
);

manualPaymentSchema.index(
  { reference: 1 },
  { unique: true, name: "manual_payment_reference_unique" },
);
manualPaymentSchema.index(
  { idempotencyKey: 1 },
  { unique: true, name: "manual_payment_idempotency_unique" },
);
manualPaymentSchema.index(
  { status: 1, paymentDate: -1, createdAt: -1 },
  { name: "manual_payment_status_date_created" },
);
manualPaymentSchema.index(
  { category: 1, status: 1, paymentDate: -1 },
  { name: "manual_payment_category_status_date" },
);

manualPaymentSchema.pre("validate", function validateStatusMetadata() {
  const hasVerification = Boolean(this.verifiedBy || this.verifiedAt);
  const hasRejection = Boolean(
    this.rejectedBy || this.rejectedAt || this.rejectionReason,
  );
  if (this.status === "pending" && (hasVerification || hasRejection)) {
    this.invalidate(
      "status",
      "Pending payments cannot have verification or rejection metadata.",
    );
  }
  if (this.status === "verified") {
    if (!this.verifiedBy || !this.verifiedAt)
      this.invalidate(
        "verifiedBy",
        "Verified payments require reviewer and timestamp.",
      );
    if (hasRejection)
      this.invalidate(
        "rejectionReason",
        "Verified payments cannot have rejection metadata.",
      );
  }
  if (this.status === "rejected") {
    if (!this.rejectedBy || !this.rejectedAt || !this.rejectionReason?.trim()) {
      this.invalidate(
        "rejectedBy",
        "Rejected payments require reviewer, timestamp, and reason.",
      );
    }
    if (hasVerification)
      this.invalidate(
        "verifiedBy",
        "Rejected payments cannot have verification metadata.",
      );
  }
});

manualPaymentSchema.pre("save", function requirePaymentValidation(options) {
  if (options?.validateBeforeSave === false) {
    throw new Error(
      "Manual payment saves must run status metadata validation.",
    );
  }
});

for (const operation of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "findOneAndDelete",
  "deleteOne",
  "deleteMany",
]) {
  manualPaymentSchema.pre(operation, function rejectPaymentQueryMutation() {
    throw new Error(
      "Manual payments must be created or transitioned through validated document saves.",
    );
  });
}
manualPaymentSchema.pre(
  "deleteOne",
  { document: true, query: false },
  function rejectPaymentDocumentDelete() {
    throw Object.assign(
      new Error("Manual payments cannot be deleted through document methods."),
      {
        code: "MANUAL_FINANCE_MUTATION_BLOCKED",
      },
    );
  },
);
manualPaymentSchema.pre("bulkWrite", function rejectPaymentBulkWrite() {
  throw new Error(
    "Manual payment bulk writes are disabled; use validated finance transactions.",
  );
});

const ManualPayment = mongoose.model("ManualPayment", manualPaymentSchema);
require("../utils/protectManualFinanceMutations")(ManualPayment);

// Raw collection/native-driver calls bypass Mongoose guards. Production finance routes do not use them.
module.exports = ManualPayment;
