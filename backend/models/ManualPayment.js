const mongoose = require("mongoose");

const CATEGORIES = ["commission", "service_fee", "subscription"];
const STATUSES = ["pending", "verified", "rejected"];
const MAX_PAYMENT_CENTS = "10000000000000";

