const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");

const User = require("../models/User");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  MAX_PASSWORD_BYTES,
  isValidPhone,
  isValidObjectId,
  isWithinBcryptByteLimit,
} = require("../utils/validators");

const router = express.Router();

// A valid bcrypt hash used to equalize login timing when an email is not found.
const DUMMY_PASSWORD_HASH =
  "$2b$12$daGEG4bGHoi25B1BJJhbh.6/deM3Uszo.SHrNMnzSEz4TIkObCHyG";

// Authentication rate limiters
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    message: "Too many login attempts. Please try again in 15 minutes.",
  },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    message: "Too many registration attempts. Please try again later.",
  },
});

const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => String(req.user._id),
  message: {
    message:
      "Too many failed password attempts. Please try again in 15 minutes.",
  },
});

const createToken = (user) => {
  return jwt.sign(
    {
      id: user._id.toString(),
      tokenVersion: user.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      // Reduce exposure from localStorage storage for privileged accounts.
      expiresIn: user.role === "admin" ? "1d" : "7d",
    },
  );
};

const getSafeUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  isActive: user.isActive,
  agentApprovalStatus: user.agentApprovalStatus ?? null,
});

const normalizeEmail = (email) => {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
};

const validateEmail = (email) => {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
};

// Register
router.post("/register", registerLimiter, async (req, res, next) => {
  try {
    const { name, phone, password } = req.body;
    const email = normalizeEmail(req.body.email);

    if (typeof name !== "string" || name.trim().length < 3) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Name must contain at least 3 characters.",
      });
    }

    if (name.trim().length > 80) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Name cannot exceed 80 characters.",
      });
    }

    if (!validateEmail(email)) {
      return res.status(400).json({
        code: "INVALID_EMAIL",
        message: "Please provide a valid email address.",
      });
    }

    if (!isValidPhone(phone)) {
      return res.status(400).json({
        code: "INVALID_PHONE",
        message: "Please provide a valid phone number.",
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128
    ) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Password must contain between 8 and 128 characters.",
      });
    }

    if (!isWithinBcryptByteLimit(password)) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: `Password cannot exceed ${MAX_PASSWORD_BYTES} bytes.`,
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        code: "EMAIL_ALREADY_EXISTS",
        message: "An account with this email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    // Public registration must never create an admin account.
    const safeRole = req.body.role === "agent" ? "agent" : "user";

    const user = await User.create({
      name: name.trim(),
      email,
      phone: phone.trim(),
      password: hashedPassword,
      role: safeRole,
      agentApprovalStatus: safeRole === "agent" ? "pending" : null,
    });

    return res.status(201).json({
      ...getSafeUser(user),
      token: createToken(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        code: "EMAIL_ALREADY_EXISTS",
        message: "An account with this email already exists.",
      });
    }

    return next(error);
  }
});

// Login
router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const { password } = req.body;

    if (!validateEmail(email) || typeof password !== "string") {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Please provide a valid email and password.",
      });
    }

    const user = await User.findOne({ email }).select("+password");
    const passwordHash = user?.password || DUMMY_PASSWORD_HASH;
    const passwordMatches = await bcrypt.compare(password, passwordHash);

    if (!user || !passwordMatches) {
      return res.status(401).json({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        code: "ACCOUNT_DEACTIVATED",
        message: "Your account has been deactivated.",
      });
    }

    return res.json({
      ...getSafeUser(user),
      token: createToken(user),
    });
  } catch (error) {
    return next(error);
  }
});

// Get current user's profile
router.get("/me", protect, (req, res) => {
  return res.json(getSafeUser(req.user));
});

// Update current user's profile
router.put("/me", protect, async (req, res, next) => {
  try {
    const allowedFields = ["name", "phone"];
    const submittedFields = Object.keys(req.body || {});

    const hasInvalidField = submittedFields.some(
      (field) => !allowedFields.includes(field),
    );

    if (hasInvalidField || submittedFields.length === 0) {
      return res.status(400).json({
        code: "FORBIDDEN",
        message: "Only name and phone can be updated.",
      });
    }

    if (Object.prototype.hasOwnProperty.call(req.body, "name")) {
      const { name } = req.body;

      if (
        typeof name !== "string" ||
        name.trim().length < 3 ||
        name.trim().length > 80
      ) {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Name must contain between 3 and 80 characters.",
        });
      }

      req.user.name = name.trim();
    }

    if (Object.prototype.hasOwnProperty.call(req.body, "phone")) {
      const { phone } = req.body;

      if (!isValidPhone(phone)) {
        return res.status(400).json({
          code: "INVALID_PHONE",
          message: "Please provide a valid phone number.",
        });
      }

      req.user.phone = phone.trim();
    }

    await req.user.save();

    return res.json({
      message: "Profile updated successfully.",
      user: getSafeUser(req.user),
    });
  } catch (error) {
    return next(error);
  }
});

// Change current user's password
router.patch(
  "/me/password",
  protect,
  passwordChangeLimiter,
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;

      if (
        typeof currentPassword !== "string" ||
        typeof newPassword !== "string"
      ) {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Current password and new password are required.",
        });
      }

      if (newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "New password must contain between 8 and 128 characters.",
        });
      }

      if (!isWithinBcryptByteLimit(newPassword)) {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: `New password cannot exceed ${MAX_PASSWORD_BYTES} bytes.`,
        });
      }

      const user = await User.findById(req.user._id).select("+password");

      if (!user) {
        return res.status(404).json({
          code: "NOT_FOUND",
          message: "User not found.",
        });
      }

      const passwordMatches = await bcrypt.compare(
        currentPassword,
        user.password,
      );

      if (!passwordMatches) {
        return res.status(400).json({
          code: "CURRENT_PASSWORD_INVALID",
          message: "Current password is incorrect.",
        });
      }

      const samePassword = await bcrypt.compare(newPassword, user.password);

      if (samePassword) {
        return res.status(400).json({
          code: "PASSWORD_UNCHANGED",
          message: "New password must be different from the current password.",
        });
      }

      user.password = await bcrypt.hash(newPassword, 12);
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;

      await user.save();

      return res.json({
        message: "Password changed successfully. Please log in again.",
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Logout current user and invalidate all their existing tokens
router.post("/logout", protect, async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { tokenVersion: 1 },
    });

    return res.json({
      message: "Logged out successfully.",
    });
  } catch (error) {
    return next(error);
  }
});

// Admin: View all users
router.get("/users", protect, authorize("admin"), async (req, res, next) => {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    const role = req.query.role;
    const status = req.query.status;
    const search = req.query.search;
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
    if (role && !["admin", "agent", "user"].includes(role)) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Invalid user role filter.",
      });
    }
    if (status && !["active", "inactive"].includes(status)) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Invalid user status filter.",
      });
    }
    if (
      search !== undefined &&
      (typeof search !== "string" || search.length > 100)
    ) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Search must be 100 characters or fewer.",
      });
    }
    const filter = {};
    if (role) filter.role = role;
    if (status) filter.isActive = status === "active";
    if (search?.trim()) {
      const safe = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchPattern = mongoose.trusted({ $regex: safe, $options: "i" });
      filter.$or = ["name", "email", "phone"].map((field) => ({
        [field]: searchPattern,
      }));
    }
    const [users, total, activeTotal] = await Promise.all([
      User.find(filter)
        .select(
          "_id name email phone role isActive agentApprovalStatus createdAt",
        )
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
      User.countDocuments({ isActive: true }),
    ]);

    return res.json({
      users,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      summary: {
        activeUsers: activeTotal,
        inactiveUsers: await User.countDocuments({ isActive: false }),
      },
    });
  } catch (error) {
    return next(error);
  }
});

// Admin: Approve or reject an Agent application
router.patch(
  "/users/:id/agent-approval",
  protect,
  authorize("admin"),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!isValidObjectId(id)) {
        return res.status(400).json({
          code: "INVALID_ID",
          message: "Invalid user ID.",
        });
      }

      if (!["approved", "rejected"].includes(status)) {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Status must be either approved or rejected.",
        });
      }

      const targetUser = await User.findById(id);

      if (!targetUser) {
        return res.status(404).json({
          code: "NOT_FOUND",
          message: "User not found.",
        });
      }

      if (targetUser.role !== "agent") {
        return res.status(400).json({
          code: "FORBIDDEN",
          message: "Only Agent accounts can receive approval decisions.",
        });
      }

      if (targetUser.agentApprovalStatus !== "pending") {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "This Agent application is not pending approval.",
        });
      }

      targetUser.agentApprovalStatus = status;
      await targetUser.save();

      return res.json({
        message:
          status === "approved"
            ? "Agent application approved successfully."
            : "Agent application rejected successfully.",
        user: getSafeUser(targetUser),
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Admin: Activate or deactivate a user account
router.patch(
  "/users/:id/status",
  protect,
  authorize("admin"),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { isActive } = req.body;

      if (!isValidObjectId(id)) {
        return res.status(400).json({
          code: "INVALID_ID",
          message: "Invalid user ID.",
        });
      }

      if (typeof isActive !== "boolean") {
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "isActive must be a boolean value.",
        });
      }

      const targetUser = await User.findById(id);

      if (!targetUser) {
        return res.status(404).json({
          code: "NOT_FOUND",
          message: "User not found.",
        });
      }

      if (!isActive && targetUser._id.toString() === req.user._id.toString()) {
        return res.status(400).json({
          code: "FORBIDDEN",
          message: "You cannot deactivate your own account.",
        });
      }

      if (!isActive && targetUser.role === "admin" && targetUser.isActive) {
        const activeAdminCount = await User.countDocuments({
          role: "admin",
          isActive: true,
        });

        if (activeAdminCount <= 1) {
          return res.status(400).json({
            code: "TOKEN_INVALID",
            message: "The last active administrator cannot be deactivated.",
          });
        }
      }

      if (targetUser.isActive !== isActive) {
        // Permanently revoke previously issued sessions on every status change.
        targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;
      }

      targetUser.isActive = isActive;
      await targetUser.save();

      return res.json({
        message: isActive
          ? "User account activated successfully."
          : "User account deactivated successfully.",
        user: {
          _id: targetUser._id,
          name: targetUser.name,
          email: targetUser.email,
          phone: targetUser.phone,
          role: targetUser.role,
          isActive: targetUser.isActive,
          agentApprovalStatus: targetUser.agentApprovalStatus ?? null,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

module.exports = router;
