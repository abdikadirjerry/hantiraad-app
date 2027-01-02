const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const AgentAccount = require("../models/AgentAccount");
const VerificationRequest = require("../models/VerificationRequest");
const VerificationAudit = require("../models/VerificationAudit");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  resolveAccountContext,
  AccountAccessError,
} = require("../services/agentAccountService");

const router = express.Router();
router.post(
  "/verification-requests",
  protect,
  authorize("agent"),
  async (req, res, next) => {
    try {
      const accountId = req.get("x-agent-account-id") || req.body?.accountId;
      const context = await resolveAccountContext(req.user, accountId, "read");
      if (context.role !== "owner")
        return res.status(403).json({
          code: "ACCOUNT_OWNER_REQUIRED",
          message: "Only the Agent account owner can request verification.",
        });
      const request = await VerificationRequest.create({
        accountId: context.account._id,
        userId: req.user._id,
        status: "pending",
      });
      return res.status(201).json({ verificationRequest: request });
    } catch (error) {
      if (error instanceof AccountAccessError)
        return res
          .status(error.status)
          .json({ code: error.code, message: error.message });
      if (error.code === 11000)
        return res.status(409).json({
          code: "VERIFICATION_REQUEST_EXISTS",
          message: "A verification request is already pending.",
        });
      return next(error);
    }
  },
);

router.get(
  "/admin/verification-requests",
  protect,
  authorize("admin"),
  async (req, res, next) => {
    try {
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 20);
      if (
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
      )
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Invalid pagination values.",
        });
      const filter = { status: "pending" };
      const [requests, total] = await Promise.all([
        VerificationRequest.find(filter)
          .populate("userId", "name email phone isActive isVerified")
          .populate("accountId", "type name ownerUserId")
          .sort({ createdAt: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        VerificationRequest.countDocuments(filter),
      ]);
      return res.json({
        requests,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (error) {
      return next(error);
    }
  },
);

router.patch(
  "/admin/users/:id/verification",
  protect,
  authorize("admin"),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      if (!mongoose.isValidObjectId(req.params.id))
        return res
          .status(400)
          .json({ code: "INVALID_ID", message: "Invalid user ID." });
      const { action, reason, requestId, accountId } = req.body || {};
      if (!["approved", "rejected", "removed"].includes(action))
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Action must be approved, rejected, or removed.",
        });
      if (
        reason !== undefined &&
        (typeof reason !== "string" || reason.trim().length > 1000)
      )
        return res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "Reason must be 1000 characters or fewer.",
        });
      if (requestId && !mongoose.isValidObjectId(requestId))
        return res.status(400).json({
          code: "INVALID_ID",
          message: "Invalid verification request ID.",
        });
      if (accountId && !mongoose.isValidObjectId(accountId))
        return res
          .status(400)
          .json({ code: "INVALID_ID", message: "Invalid account ID." });
      let output;
      await session.withTransaction(async () => {
        const user = await User.findById(req.params.id).session(session);
        if (!user)
          throw Object.assign(new Error("User not found."), {
            status: 404,
            code: "USER_NOT_FOUND",
          });
        if (user.role !== "agent")
          throw Object.assign(
            new Error("Only Agent accounts can receive verification badges."),
            { status: 400, code: "AGENT_REQUIRED" },
          );
        let verificationRequest = null;
        if (requestId)
          verificationRequest = await VerificationRequest.findOne({
            _id: requestId,
            userId: user._id,
            status: "pending",
          }).session(session);
        if (action === "removed" && !verificationRequest)
          verificationRequest = await VerificationRequest.findOne({
            userId: user._id,
            status: "pending",
          }).session(session);
        if (action !== "removed" && !verificationRequest)
          throw Object.assign(
            new Error("A pending verification request is required."),
            { status: 409, code: "REQUEST_REQUIRED" },
          );
        let account;
        if (accountId)
          account = await AgentAccount.findById(accountId).session(session);
        if (!account && verificationRequest)
          account = await AgentAccount.findById(
            verificationRequest.accountId,
          ).session(session);
        if (!account)
          account = await AgentAccount.findOne({
            type: "personal",
            ownerUserId: user._id,
          }).session(session);
        if (!account)
          throw Object.assign(new Error("Verification account not found."), {
            status: 404,
            code: "ACCOUNT_NOT_FOUND",
          });
        if (action === "approved") user.isVerified = true;
        else if (action === "removed") user.isVerified = false;
        await user.save({ session });
        if (verificationRequest) {
          verificationRequest.status = action;
          verificationRequest.reviewedBy = req.user._id;
          verificationRequest.reviewedAt = new Date();
          verificationRequest.reason =
            typeof reason === "string" ? reason.trim() : "";
          await verificationRequest.save({ session });
        }
        const [audit] = await VerificationAudit.create(
          [
            {
              userId: user._id,
              accountId: account._id,
              requestId: verificationRequest?._id || null,
              action,
              actorUserId: req.user._id,
              reason: typeof reason === "string" ? reason.trim() : "",
            },
          ],
          { session },
        );
        output = {
          user: { _id: user._id, isVerified: user.isVerified },
          request: verificationRequest,
          audit,
        };
      });
      return res.json(output);
    } catch (error) {
      if (error.status)
        return res
          .status(error.status)
          .json({ code: error.code, message: error.message });
      return next(error);
    } finally {
      await session.endSession();
    }
  },
);

module.exports = router;
