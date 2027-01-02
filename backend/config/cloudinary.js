const cloudinary = require("cloudinary").v2;
const multer = require("multer");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});
const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp"];
const allowedPropertyMimeTypes = [...allowedMimeTypes, "application/pdf", "video/mp4", "video/quicktime"];

const storage = multer.memoryStorage();

const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 5,
  },
   fileFilter: (req, file, callback) => {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      const error = new Error("Only JPEG, PNG and WebP images are allowed.");

      error.status = 400;

      return callback(error);
    }

    return callback(null, true);
  },
});
// A separate property upload path supports 50 MB videos. Images and documents
// keep their smaller per-file limits in the property route.
const propertyUpload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024, files: 16 },
  fileFilter: (req, file, callback) => {
    if (!allowedPropertyMimeTypes.includes(file.mimetype)) {
      const error = new Error("Only JPEG, PNG, WebP images, PDF documents and MP4 videos are allowed.");
      error.status = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

module.exports = {
  cloudinary,
  upload,
  propertyUpload,
};