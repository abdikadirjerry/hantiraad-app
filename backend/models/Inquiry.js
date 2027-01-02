const mongoose = require("mongoose");

const inquirySchema = new mongoose.Schema(
  {
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      required: true,
    },

     user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

     agent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

     message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },

     phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },

      status: {
      type: String,
      enum: ["pending", "contacted", "closed"],
      default: "pending",
    },
  },
  { timestamps: true },
);

// Database indexes
inquirySchema.index({ agent: 1, createdAt: -1 });
inquirySchema.index({ user: 1, createdAt: -1 });
inquirySchema.index({ createdAt: -1 });

module.exports = mongoose.model("Inquiry", inquirySchema);