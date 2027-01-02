const express = require("express");
const { rateLimit } = require("express-rate-limit");

const Inquiry = require("../models/Inquiry");
const Property = require("../models/Property");
const { protect, authorize } = require("../middleware/authMiddleware");
const { isValidPhone, isValidObjectId } = require("../utils/validators");
const { sanitizePublicProperty } = require("../services/propertyAccessService");

const router = express.Router();

const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const inquiryCreationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  message: {
    message: "Too many inquiries submitted. Please try again later.",
  },
});

// Customer: create an inquiry for an approved and available property.
router.post(
  "/",
  protect,
  authorize("user"),
  inquiryCreationLimiter,
  asyncHandler(async (req, res) => {
    const { propertyId, message, phone } = req.body || {};

    if (!isValidObjectId(propertyId)) {
      return res.status(400).json({
        code: "INVALID_PROPERTY_ID",
        message: "Please provide a valid property ID.",
      });
    }

    if (typeof message !== "string") {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Please provide a valid message.",
      });
    }

    const trimmedMessage = message.trim();

    if (trimmedMessage.length < 10 || trimmedMessage.length > 1000) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Message must contain between 10 and 1000 characters.",
      });
    }

    const submittedPhone =
      typeof phone === "string" && phone.trim() ? phone.trim() : req.user.phone;

    if (!isValidPhone(submittedPhone)) {
      return res.status(400).json({
        code: "INVALID_PHONE",
        message: "Please provide a valid phone number.",
      });
    }

    const property = await Property.findById(propertyId);

    if (!property) {
      return res.status(404).json({
        code: "PROPERTY_NOT_FOUND",
        message: "Property not found.",
      });
    }

    if (
      property.status !== "approved" ||
      property.availability !== "available"
    ) {
      return res.status(400).json({
        code: "PROPERTY_UNAVAILABLE",
        message: "This property is not currently available for inquiries.",
      });
    }

    const inquiry = await Inquiry.create({
      property: property._id,
      user: req.user._id,
      agent: property.agent,
      message: trimmedMessage,
      phone: submittedPhone,
    });

    return res.status(201).json({
      message: "Your inquiry has been submitted successfully.",
      inquiry,
    });
  }),
);

// Agent: view their own inquiries.
// Admin: view all inquiries.
router.get(
  "/agent",
  protect,
  authorize("agent", "admin"),
  asyncHandler(async (req, res) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    const status = req.query.status;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Page must be positive and limit must be between 1 and 100.",
      });
    }
    if (status && !["pending", "contacted", "closed"].includes(status)) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Invalid inquiry status filter.",
      });
    }
    const filter = req.user.role === "admin" ? {} : { agent: req.user._id };
    if (status) filter.status = status;

    const [inquiries, total, summaryRows] = await Promise.all([
      Inquiry.find(filter)
        .populate("property", "title price location")
        .populate("user", "name email phone")
        .populate("agent", "name email phone")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Inquiry.countDocuments(filter),
      Inquiry.aggregate([
        { $match: req.user.role === "admin" ? {} : { agent: req.user._id } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);

    return res.json({
      inquiries,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      summary: Object.fromEntries(
        summaryRows.map((row) => [row._id, row.count]),
      ),
    });
  }),
);

// Customer: view only their own inquiries.
router.get(
  "/my-inquiries",
  protect,
  authorize("user"),
  asyncHandler(async (req, res) => {
    const rawInquiries = await Inquiry.find({ user: req.user._id })
      .populate("property", "title price location images accountId agent")
      .sort({ createdAt: -1 })
      .lean();

    const inquiries = rawInquiries.map((inquiry) => {
      if (!inquiry.property) return inquiry;
      return {
        ...inquiry,
        property: sanitizePublicProperty(inquiry.property),
      };
    });

    return res.json(inquiries);
  }),
);

// Agent/Admin: update inquiry status.
router.patch(
  "/:id/status",
  protect,
  authorize("agent", "admin"),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body || {};

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        code: "INVALID_INQUIRY_ID",
        message: "Invalid inquiry ID.",
      });
    }

    if (!["contacted", "closed"].includes(status)) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Invalid inquiry status.",
      });
    }

    const inquiry = await Inquiry.findById(id);

    if (!inquiry) {
      return res.status(404).json({
        code: "NOT_FOUND",
        message: "Inquiry not found.",
      });
    }

    if (
      req.user.role !== "admin" &&
      inquiry.agent.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        code: "FORBIDDEN",
        message: "You cannot update an inquiry that does not belong to you.",
      });
    }

    if (inquiry.status === "closed" && status !== "closed") {
      return res.status(400).json({
        code: "CONFLICT",
        message: "A closed inquiry cannot be reopened.",
      });
    }

    inquiry.status = status;
    await inquiry.save();

    return res.json({
      message: "Inquiry status updated successfully.",
      inquiry,
    });
  }),
);

module.exports = router;
