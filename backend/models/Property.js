
const mongoose = require("mongoose");

const { isValidImageUrl } = require("../utils/validators");

const propertyVideoSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true, trim: true },
    storageId: { type: String, required: true, trim: true, select: false },
    filename: { type: String, required: true, trim: true, maxlength: 180 },
    mimeType: { type: String, enum: ["video/mp4", "video/quicktime"], required: true },
    size: { type: Number, min: 1, max: 50 * 1024 * 1024, required: true },
  },
  { _id: false },
);

const propertySchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Property title is required."],
      trim: true,
      minlength: 5,
      maxlength: 120,
    },