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
