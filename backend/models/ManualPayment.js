const mongoose = require("mongoose");

const CATEGORIES = ["commission", "service_fee", "subscription"];
const STATUSES = ["pending", "verified", "rejected"];
const MAX_PAYMENT_CENTS = "10000000000000";

const isIntegerDecimal = (value) => {
  if (value == null) return false;
  const text = value.toString();
  return /^\d+$/.test(text) && BigInt(text) > 0n && BigInt(text) <= BigInt(MAX_PAYMENT_CENTS);
};