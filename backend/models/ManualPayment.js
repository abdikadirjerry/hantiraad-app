const mongoose = require("mongoose");

const CATEGORIES = ["commission", "service_fee", "subscription"];
const STATUSES = ["pending", "verified", "rejected"];
const MAX_PAYMENT_CENTS = "10000000000000";

const isIntegerDecimal = (value) => {
  if (value == null) return false;
  const text = value.toString();
  return /^\d+$/.test(text) && BigInt(text) > 0n && BigInt(text) <= BigInt(MAX_PAYMENT_CENTS);
};
const manualPaymentSchema = new mongoose.Schema({
  category: { type: String, enum: CATEGORIES, required: true, immutable: true },
  amountCents: {
    type: mongoose.Schema.Types.Decimal128,
    required: true,
    immutable: true,
    validate: { validator: isIntegerDecimal, message: "Amount must be positive integer cents within the allowed limit." },
  },