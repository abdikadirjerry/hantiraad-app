const mongoose = require("mongoose");

const cloudinaryCleanupSchema = new mongoose.Schema(
  {
    propertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Property",
      default: null,
      index: true,
    },
      publicIds: {
      type: [String],
      required: true,
      validate: {
        validator: (ids) =>
          Array.isArray(ids) &&
          ids.length > 0 &&
          ids.every((id) => typeof id === "string" && id.trim().length > 0),
        message: "At least one valid Cloudinary public ID is required.",
      },
    },
       resourceType: {
      type: String,
      enum: ["image", "raw", "video"],
      default: "image",
    },

     deleteOnlyIfPropertyMissing: {
      type: Boolean,
      default: true,
    },

    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },

    
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      index: true,
    },

       lockedUntil: {
      type: Date,
      default: null,
    },

    lastError: {
      type: String,
      default: "",
      maxlength: 2000,
    },
  },
  {
    timestamps: true,
  },
);

// Mongoose 9: synchronous validation middleware.
// Existing deletion jobs retain the default true behavior.
cloudinaryCleanupSchema.pre("validate", function validateCleanupJob() {
  if (this.deleteOnlyIfPropertyMissing && !this.propertyId) {
    this.invalidate(
      "propertyId",
      "A property ID is required for property deletion cleanup jobs.",
    );
  }
});

cloudinaryCleanupSchema.index({
  nextAttemptAt: 1,
  lockedUntil: 1,
});

module.exports = mongoose.model("CloudinaryCleanup", cloudinaryCleanupSchema);