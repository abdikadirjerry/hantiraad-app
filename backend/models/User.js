const mongoose = require("mongoose");

const { isValidPhone } = require("../utils/validators");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required."],
      trim: true,
      minlength: 3,
      maxlength: 80,
    },
    email: {
      type: String,
      required: [true, "Email is required."],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    phone: {
      type: String,
      required: [true, "Phone number is required."],
      trim: true,
      maxlength: 20,
      validate: {
        validator(value) {
            // Legacy records could contain values accepted by the previous
          // route-level validator. Validate only new or explicitly modified
          // phone values so unrelated saves remain possible.
          if (
            this &&
            !this.isNew &&
            typeof this.isModified === "function" &&
            !this.isModified("phone")
          ) {
            return true;
          }

          return isValidPhone(value);
        },
        message: "Please provide a valid phone number.",
      },
    },
    password: {
      type: String,
      required: [true, "Password is required."],
      select: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    role: {
      type: String,
      enum: ["user", "agent", "admin"],
      default: "user",
    },
    agentApprovalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected", null],
      default: null,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    favorites: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Property",
      },
    ],
  },
  { timestamps: true },
);

module.exports = mongoose.model("User", userSchema);