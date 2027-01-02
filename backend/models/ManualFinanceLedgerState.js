const mongoose = require("mongoose");

const MAX_LEDGER_CENTS = "999999999999999999999999999999";

const manualFinanceLedgerStateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, enum: ["global"], immutable: true },
    totalCents: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString("0"),
      validate: {
        validator(value) {
          return (
            /^\d+$/.test(value.toString()) &&
            BigInt(value.toString()) <= BigInt(MAX_LEDGER_CENTS)
          );
        },
        message:
          "Manual finance ledger total exceeds its exact aggregation limit.",
      },
    },
  },
  { timestamps: true },
);

manualFinanceLedgerStateSchema.index(
  { key: 1 },
  { unique: true, name: "manual_finance_ledger_key_unique" },
);

module.exports = mongoose.model(
  "ManualFinanceLedgerState",
  manualFinanceLedgerStateSchema,
);
