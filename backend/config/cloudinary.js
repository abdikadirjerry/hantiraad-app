const cloudinary = require("cloudinary").v2;
const multer = require("multer");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});
const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp"];
const allowedPropertyMimeTypes = [...allowedMimeTypes, "application/pdf", "video/mp4", "video/quicktime"];
