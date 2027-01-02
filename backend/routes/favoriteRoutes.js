const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const Property = require("../models/Property");
const { protect, authorize } = require("../middleware/authMiddleware");
const { isValidObjectId } = require("../utils/validators");
const { sanitizePublicProperty } = require("../services/propertyAccessService");

const router = express.Router();

const favoritePropertyFields = [
  "title",
  "description",
  "price",
  "listingType",
  "propertyCategory",
  "location",
  "specifications",
  "images",
  "status",
  "availability",
  "accountId",
  "agent",
  "createdAt",
].join(" ");

router.use(protect, authorize("user"));

// GET /api/favorites
// Return approved saved properties, including sold and rented properties.
router.get("/", async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id)
      .select("favorites")
      .populate({
        path: "favorites",
        match: { status: "approved" },
        select: favoritePropertyFields,
      });

    if (!user) {
      return res.status(404).json({
        code: "NOT_FOUND",
        message: "User account not found.",
      });
    }

    // Exclude deleted and unapproved properties.
    const rawFavorites = user.favorites.filter(Boolean);
    const favorites = rawFavorites.map((property) => {
      const safe = sanitizePublicProperty(property);
      delete safe.accountId;
      delete safe.agent;
      return safe;
    });

    return res.status(200).json({
      success: true,
      count: favorites.length,
      favorites,
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/favorites/:propertyId
// Save an approved and available property.
router.post("/:propertyId", async (req, res, next) => {
  try {
    const { propertyId } = req.params;

    if (!isValidObjectId(propertyId)) {
      return res.status(400).json({
        code: "INVALID_PROPERTY_ID",
        message: "Invalid property ID.",
      });
    }

    const property = await Property.findById(propertyId).select(
      "_id status availability",
    );

    if (!property) {
      return res.status(404).json({
        code: "PROPERTY_NOT_FOUND",
        message: "Property not found.",
      });
    }

    if (property.status !== "approved") {
      return res.status(400).json({
        code: "PROPERTY_NOT_APPROVED",
        message: "Only approved properties can be saved.",
      });
    }

    if (property.availability !== "available") {
      return res.status(400).json({
        code: "PROPERTY_UNAVAILABLE",
        message: "This property is no longer available.",
      });
    }

    const wasAlreadySaved = (req.user.favorites || []).some(
      (favoriteId) => favoriteId.toString() === propertyId,
    );

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        $addToSet: {
          favorites: property._id,
        },
      },
      {
        returnDocument: "after",
        runValidators: true,
      },
    ).select("favorites");

    if (!updatedUser) {
      return res.status(404).json({
        code: "NOT_FOUND",
        message: "User account not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: wasAlreadySaved
        ? "This property is already in your favorites."
        : "Property added to favorites successfully.",
      alreadySaved: wasAlreadySaved,
      propertyId: property._id,
    });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/favorites/:propertyId
// Remove a property from the authenticated customer's favorites.
router.delete("/:propertyId", async (req, res, next) => {
  try {
    const { propertyId } = req.params;

    if (!isValidObjectId(propertyId)) {
      return res.status(400).json({
        code: "INVALID_PROPERTY_ID",
        message: "Invalid property ID.",
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        $pull: {
          favorites: new mongoose.Types.ObjectId(propertyId),
        },
      },
      {
        returnDocument: "after",
      },
    ).select("favorites");

    if (!updatedUser) {
      return res.status(404).json({
        code: "NOT_FOUND",
        message: "User account not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Property removed from favorites.",
      propertyId,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
