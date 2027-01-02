const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const AgentAccount = require("../models/AgentAccount");
const AccountMembership = require("../models/AccountMembership");
const AgencyContactAudit = require("../models/AgencyContactAudit");
const Property = require("../models/Property");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  resolveAccountContext,
  createAgencyAccount,
  AccountAccessError,
} = require("../services/agentAccountService");

const router = express.Router();
router.use(protect, authorize("agent"));

const fail = (res, error) => {
  if (error instanceof AccountAccessError)
    return res
      .status(error.status)
      .json({ code: error.code, message: error.message });
  if (error?.code === 11000)
    return res.status(409).json({
      code: "CONFLICT",
      message:
        "The Agency membership or invitation conflicts with an existing record.",
    });
  return null;
};
const getRequestedId = (req) =>
  req.get("x-agent-account-id") || req.query.accountId || req.body?.accountId;
const normalizedEmail = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";
const isOwner = (context) =>
  context.account.type === "agency" && context.role === "owner";
const publicAccount = (context) => ({
  _id: context.account._id,
  type: context.account.type,
  name: context.account.name,
  ownerUserId: context.account.ownerUserId,
  role: context.role,
  status: context.account.status,
});

router.get("/accounts", async (req, res, next) => {
  try {
    const { listAccountContexts } = require("../services/agentAccountService");
    const contexts = await listAccountContexts(req.user);
    return res.json({ accounts: contexts.map(publicAccount) });
  } catch (error) {
    return fail(res, error) || next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    if (
      typeof req.body?.name !== "string" ||
      req.body.name.trim().length < 2 ||
      req.body.name.trim().length > 120
    ) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Agency name must contain 2 to 120 characters.",
      });
    }
    const result = await createAgencyAccount(req.user, req.body.name.trim());
    return res.status(201).json({ account: result.account });
  } catch (error) {
    return fail(res, error) || next(error);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const context = await resolveAccountContext(
      req.user,
      getRequestedId(req),
      "read",
    );
    if (context.account.type !== "agency")
      return res.status(400).json({
        code: "AGENCY_REQUIRED",
        message: "Selected account is not an Agency.",
      });
    const activeSeats = await AccountMembership.countDocuments({
      accountId: context.account._id,
      status: "active",
    });
    const invitedSeats = await AccountMembership.countDocuments({
      accountId: context.account._id,
      status: "invited",
      expiresAt: mongoose.trusted({ $gt: new Date() }),
    });
    return res.json({
      account: publicAccount(context),
      seats: { active: activeSeats, reserved: invitedSeats },
    });
  } catch (error) {
    return fail(res, error) || next(error);
  }
});

router.get("/members", async (req, res, next) => {
  try {
    const context = await resolveAccountContext(
      req.user,
      getRequestedId(req),
      "read",
    );
    if (context.account.type !== "agency")
      return res.status(400).json({
        code: "AGENCY_REQUIRED",
        message: "Selected account is not an Agency.",
      });
    const members = await AccountMembership.find({
      accountId: context.account._id,
      $or: [
        { status: "active" },
        { status: "invited", expiresAt: mongoose.trusted({ $gt: new Date() }) },
      ],
    })
      .populate("userId", "name email phone isActive agentApprovalStatus")
      .select(
        "role status normalizedEmail expiresAt acceptedAt createdAt userId",
      )
      .sort({ role: 1, createdAt: 1 })
      .lean();
    return res.json({ members });
  } catch (error) {
    return fail(res, error) || next(error);
  }
});

router.get("/invitations/mine", async (req, res, next) => {
  try {
    const invitations = await AccountMembership.find({
      userId: req.user._id,
      normalizedEmail: normalizedEmail(req.user.email),
      status: "invited",
      expiresAt: mongoose.trusted({ $gt: new Date() }),
    })
      .populate("accountId", "type name ownerUserId status")
      .select("accountId normalizedEmail role expiresAt createdAt")
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ invitations });
  } catch (error) {
    return next(error);
  }
});

router.post("/invitations", async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const context = await resolveAccountContext(
      req.user,
      getRequestedId(req),
      "membership",
      { session },
    );
    if (!isOwner(context))
      return res.status(403).json({
        code: "OWNER_REQUIRED",
        message: "Only the Agency Owner can invite members.",
      });
    const email = normalizedEmail(req.body?.email);
    const role = req.body?.role || "member";
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      !["admin", "member"].includes(role)
    ) {
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message:
          "Provide a registered account email and an Agency admin/member role.",
      });
    }
    const invitedUser = await User.findOne({ email }).session(session);
    if (!invitedUser)
      return res.status(404).json({
        code: "INVITEE_NOT_FOUND",
        message: "Invitees must already have a registered account.",
      });
    if (
      !invitedUser.isActive ||
      invitedUser.role !== "agent" ||
      invitedUser.agentApprovalStatus !== "approved"
    )
      return res.status(400).json({
        code: "INVITEE_INELIGIBLE",
        message: "Only an active, approved Agent account can join an Agency.",
      });
    if (String(invitedUser._id) === String(context.account.ownerUserId))
      return res.status(400).json({
        code: "INVALID_INVITEE",
        message: "The Agency Owner is already an account seat.",
      });

    await session.withTransaction(async () => {
      const account = await AgentAccount.findOneAndUpdate(
        {
          _id: context.account._id,
          status: "active",
          membershipVersion: context.account.membershipVersion,
        },
        { $inc: { membershipVersion: 1 } },
        { returnDocument: "after", session },
      );
      if (!account)
        throw Object.assign(
          new Error(
            "Agency membership changed concurrently. Retry the request.",
          ),
          { status: 409, code: "MEMBERSHIP_CONFLICT" },
        );
      await AccountMembership.updateMany(
        {
          accountId: account._id,
          status: "invited",
          expiresAt: mongoose.trusted({ $lte: new Date() }),
        },
        { $set: { status: "revoked", revokedAt: new Date() } },
        { session },
      );
      const seats = await AccountMembership.countDocuments({
        accountId: account._id,
        $or: [
          { status: "active" },
          {
            status: "invited",
            expiresAt: mongoose.trusted({ $gt: new Date() }),
          },
        ],
      }).session(session);
      const existingActive = await AccountMembership.findOne({
        userId: invitedUser._id,
        status: "active",
      }).session(session);
      if (existingActive)
        throw Object.assign(
          new Error("This user already belongs to an active Agency."),
          { status: 409, code: "AGENCY_ALREADY_JOINED" },
        );
      const existingInvite = await AccountMembership.findOne({
        accountId: account._id,
        normalizedEmail: email,
        status: "invited",
      }).session(session);
      if (existingInvite)
        throw Object.assign(
          new Error("An invitation for this account already exists."),
          { status: 409, code: "INVITATION_EXISTS" },
        );
      await AccountMembership.create(
        [
          {
            accountId: account._id,
            userId: invitedUser._id,
            normalizedEmail: email,
            role,
            status: "invited",
            invitedBy: req.user._id,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        ],
        { session },
      );
    });
    const invitation = await AccountMembership.findOne({
      accountId: context.account._id,
      normalizedEmail: email,
      status: "invited",
    }).lean();
    return res.status(201).json({ invitation });
  } catch (error) {
    const response = fail(res, error);
    if (response) return response;
    if (error.status)
      return res
        .status(error.status)
        .json({ code: error.code || "CONFLICT", message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
});

router.post("/invitations/:id/accept", async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      return res
        .status(400)
        .json({ code: "INVALID_ID", message: "Invalid invitation ID." });
    let accepted;
    await session.withTransaction(async () => {
      const invite = await AccountMembership.findOne({
        _id: req.params.id,
        status: "invited",
      }).session(session);
      if (!invite)
        throw Object.assign(new Error("Invitation not found."), {
          status: 404,
          code: "INVITATION_NOT_FOUND",
        });
      if (invite.expiresAt <= new Date())
        throw Object.assign(new Error("Invitation has expired."), {
          status: 410,
          code: "INVITATION_EXPIRED",
        });
      if (
        String(invite.userId) !== String(req.user._id) ||
        invite.normalizedEmail !== req.user.email.toLowerCase()
      )
        throw Object.assign(
          new Error("Invitation does not match this account."),
          { status: 403, code: "INVITATION_FORBIDDEN" },
        );
      if (req.user.role !== "agent" || !req.user.isActive)
        throw Object.assign(new Error("An active Agent account is required."), {
          status: 403,
          code: "INVITEE_INELIGIBLE",
        });
      const account = await AgentAccount.findOne({
        _id: invite.accountId,
        type: "agency",
        status: "active",
      }).session(session);
      if (!account)
        throw Object.assign(new Error("Agency account is unavailable."), {
          status: 404,
          code: "AGENCY_NOT_FOUND",
        });
      const activeAgency = await AccountMembership.findOne({
        userId: req.user._id,
        status: "active",
      }).session(session);
      if (activeAgency)
        throw Object.assign(
          new Error("This user already belongs to an active Agency."),
          { status: 409, code: "AGENCY_ALREADY_JOINED" },
        );
      invite.status = "active";
      invite.acceptedAt = new Date();
      invite.expiresAt = null;
      await invite.save({ session });
      accepted = invite;
    });
    return res.json({ membership: accepted });
  } catch (error) {
    const response = fail(res, error);
    if (response) return response;
    if (error.status)
      return res
        .status(error.status)
        .json({ code: error.code, message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
});

router.delete("/invitations/:id", async (req, res, next) => {
  try {
    const context = await resolveAccountContext(
      req.user,
      getRequestedId(req),
      "membership",
    );
    if (!isOwner(context))
      return res.status(403).json({
        code: "OWNER_REQUIRED",
        message: "Only the Agency Owner can revoke invitations.",
      });
    if (!mongoose.isValidObjectId(req.params.id))
      return res
        .status(400)
        .json({ code: "INVALID_ID", message: "Invalid invitation ID." });
    const invite = await AccountMembership.findOneAndUpdate(
      { _id: req.params.id, accountId: context.account._id, status: "invited" },
      { $set: { status: "revoked", revokedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!invite)
      return res.status(404).json({
        code: "INVITATION_NOT_FOUND",
        message: "Pending invitation not found.",
      });
    return res.json({ message: "Invitation revoked." });
  } catch (error) {
    return fail(res, error) || next(error);
  }
});

router.patch("/members/:id", async (req, res, next) => {
  try {
    const context = await resolveAccountContext(
      req.user,
      getRequestedId(req),
      "membership",
    );
    if (!isOwner(context))
      return res.status(403).json({
        code: "OWNER_REQUIRED",
        message: "Only the Agency Owner can manage roles.",
      });
    if (
      !mongoose.isValidObjectId(req.params.id) ||
      !["admin", "member"].includes(req.body?.role)
    )
      return res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "Invalid membership ID or role.",
      });
    const member = await AccountMembership.findOneAndUpdate(
      {
        _id: req.params.id,
        accountId: context.account._id,
        status: "active",
        role: mongoose.trusted({ $ne: "owner" }),
      },
      { $set: { role: req.body.role } },
      { returnDocument: "after", runValidators: true },
    );
    if (!member)
      return res.status(404).json({
        code: "MEMBER_NOT_FOUND",
        message: "Agency member not found.",
      });
    return res.json({ membership: member });
  } catch (error) {
    return fail(res, error) || next(error);
  }
});

router.delete("/members/:id", async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const context = await resolveAccountContext(
      req.user,
      getRequestedId(req),
      "membership",
      { session },
    );
    if (!isOwner(context))
      return res.status(403).json({
        code: "OWNER_REQUIRED",
        message: "Only the Agency Owner can remove members.",
      });
    if (!mongoose.isValidObjectId(req.params.id))
      return res
        .status(400)
        .json({ code: "INVALID_ID", message: "Invalid membership ID." });
    await session.withTransaction(async () => {
      const account = await AgentAccount.findOneAndUpdate(
        {
          _id: context.account._id,
          membershipVersion: context.account.membershipVersion,
        },
        { $inc: { membershipVersion: 1 } },
        { returnDocument: "after", session },
      );
      if (!account)
        throw Object.assign(
          new Error(
            "Agency membership changed concurrently. Retry the request.",
          ),
          { status: 409, code: "MEMBERSHIP_CONFLICT" },
        );
      const member = await AccountMembership.findOne({
        _id: req.params.id,
        accountId: context.account._id,
        status: "active",
        role: mongoose.trusted({ $ne: "owner" }),
      }).session(session);
      if (!member)
        throw Object.assign(new Error("Agency member not found."), {
          status: 404,
          code: "MEMBER_NOT_FOUND",
        });
      const contactProperties = await Property.countDocuments({
        accountId: context.account._id,
        agent: member.userId,
      }).session(session);
      if (contactProperties > 0)
        throw Object.assign(
          new Error(
            "Reassign this member as public contact on every property before removal.",
          ),
          {
            status: 409,
            code: "CONTACT_REASSIGNMENT_REQUIRED",
            affectedProperties: contactProperties,
          },
        );
      member.status = "revoked";
      member.revokedAt = new Date();
      await member.save({ session });
    });
    return res.json({ message: "Agency member removed." });
  } catch (error) {
    const response = fail(res, error);
    if (response) return response;
    if (error.status)
      return res.status(error.status).json({
        code: error.code,
        message: error.message,
        affectedProperties: error.affectedProperties,
      });
    return next(error);
  } finally {
    await session.endSession();
  }
});

router.patch("/properties/:propertyId/contact", async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const context = await resolveAccountContext(
      req.user,
      getRequestedId(req),
      "contact",
      { session },
    );
    if (!isOwner(context))
      return res.status(403).json({
        code: "OWNER_REQUIRED",
        message: "An Agency Owner is required to assign a public contact.",
      });
    if (
      !mongoose.isValidObjectId(req.params.propertyId) ||
      !mongoose.isValidObjectId(req.body?.contactUserId)
    )
      return res.status(400).json({
        code: "INVALID_ID",
        message: "Invalid property or contact ID.",
      });
    let result;
    await session.withTransaction(async () => {
      const account = await AgentAccount.findOneAndUpdate(
        {
          _id: context.account._id,
          membershipVersion: context.account.membershipVersion,
        },
        { $inc: { membershipVersion: 1 } },
        { returnDocument: "after", session },
      );
      if (!account)
        throw Object.assign(
          new Error(
            "Agency membership changed concurrently. Retry the request.",
          ),
          { status: 409, code: "MEMBERSHIP_CONFLICT" },
        );
      const property = await Property.findOne({
        _id: req.params.propertyId,
        accountId: context.account._id,
      }).session(session);
      if (!property)
        throw Object.assign(
          new Error("Property not found in this Agency account."),
          { status: 404, code: "PROPERTY_NOT_FOUND" },
        );
      const target = await AccountMembership.findOne({
        accountId: context.account._id,
        userId: req.body.contactUserId,
        status: "active",
        role: mongoose.trusted({ $in: ["owner", "admin", "member"] }),
      }).session(session);
      if (!target)
        throw Object.assign(
          new Error("Public contact must be an active Agency member."),
          { status: 400, code: "INVALID_CONTACT" },
        );
      if (String(property.agent) === String(target.userId)) {
        result = property;
        return;
      }
      await AgencyContactAudit.create(
        [
          {
            accountId: context.account._id,
            propertyId: property._id,
            previousContactUserId: property.agent,
            newContactUserId: target.userId,
            actorUserId: req.user._id,
          },
        ],
        { session },
      );
      property.agent = target.userId;
      await property.save({ session });
      result = property;
    });
    return res.json({ property: result });
  } catch (error) {
    const response = fail(res, error);
    if (response) return response;
    if (error.status)
      return res
        .status(error.status)
        .json({ code: error.code, message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
});

module.exports = router;
