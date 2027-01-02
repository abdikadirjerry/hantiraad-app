const mongoose = require("mongoose");
const AgentAccount = require("../models/AgentAccount");
const AccountMembership = require("../models/AccountMembership");

class AccountAccessError extends Error {
  constructor(code, message, status = 403) {
    super(message);
    this.name = "AccountAccessError";
    this.code = code;
    this.status = status;
  }
}

async function ensurePersonalAccount(user, options = {}) {
  if (user.role !== "agent")
    throw new AccountAccessError(
      "AGENT_REQUIRED",
      "An Agent account is required.",
    );
  let account;
  try {
    account = await AgentAccount.findOneAndUpdate(
      { type: "personal", ownerUserId: user._id },
      {
        $setOnInsert: {
          type: "personal",
          ownerUserId: user._id,
          status: "active",
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        setDefaultsOnInsert: true,
        session: options.session,
      },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    account = await AgentAccount.findOne({
      type: "personal",
      ownerUserId: user._id,
    }).session(options.session || null);
  }
  if (!account)
    throw new Error("Could not resolve the personal Agent account.");
  return account;
}

function assertAgentApproval(user) {
  if (user.role !== "agent")
    throw new AccountAccessError(
      "AGENT_REQUIRED",
      "An Agent account is required.",
    );
  if (
    user.agentApprovalStatus != null &&
    user.agentApprovalStatus !== "approved"
  ) {
    throw new AccountAccessError(
      "AGENT_APPROVAL_REQUIRED",
      "Agent approval is required to access account operations.",
    );
  }
  if (!user.isActive)
    throw new AccountAccessError(
      "ACCOUNT_INACTIVE",
      "This user account is inactive.",
    );
}

async function listAccountContexts(user) {
  assertAgentApproval(user);
  const personal = await ensurePersonalAccount(user);
  const memberships = await AccountMembership.find({
    userId: user._id,
    status: "active",
  }).populate("accountId");
  const contexts = [{ account: personal, role: "owner" }];
  for (const membership of memberships) {
    if (membership.accountId?.status === "active")
      contexts.push({ account: membership.accountId, role: membership.role });
  }
  return contexts;
}

const PERMISSIONS = Object.freeze({
  read: ["owner", "admin", "member"],
  property: ["owner", "admin", "member"],
  contact: ["owner"],
  membership: ["owner"],
});

async function resolveAccountContext(
  user,
  requestedAccountId,
  permission = "property",
  options = {},
) {
  assertAgentApproval(user);
  if (!PERMISSIONS[permission])
    throw new TypeError("Unknown account permission.");
  const contexts = await listAccountContexts(user);
  let selected;
  if (requestedAccountId) {
    if (!mongoose.isValidObjectId(requestedAccountId))
      throw new AccountAccessError(
        "INVALID_ACCOUNT_ID",
        "Invalid account ID.",
        400,
      );
    selected = contexts.find(
      ({ account }) => account._id.toString() === String(requestedAccountId),
    );
    if (!selected)
      throw new AccountAccessError(
        "ACCOUNT_FORBIDDEN",
        "You do not have active access to this account.",
      );
  } else if (contexts.length === 1) {
    selected = contexts[0];
  } else {
    throw new AccountAccessError(
      "ACCOUNT_CONTEXT_REQUIRED",
      "Select an account context for this operation.",
      400,
    );
  }
  if (selected.account.status !== "active")
    throw new AccountAccessError(
      "ACCOUNT_INACTIVE",
      "This account is inactive.",
    );
  if (!PERMISSIONS[permission].includes(selected.role))
    throw new AccountAccessError(
      "ACCOUNT_PERMISSION_DENIED",
      "Your Agency role cannot perform this operation.",
    );

  return selected;
}

function accountContextMiddleware(
  permission = "property",
  { source = "header" } = {},
) {
  return async (req, res, next) => {
    try {
      const accountId =
        source === "query"
          ? req.query.accountId
          : req.get("x-agent-account-id") || req.body?.accountId;
      req.accountContext = await resolveAccountContext(
        req.user,
        accountId,
        permission,
      );
      return next();
    } catch (error) {
      if (error instanceof AccountAccessError)
        return res
          .status(error.status)
          .json({ code: error.code, message: error.message });
      return next(error);
    }
  };
}

async function createAgencyAccount(owner, name) {
  assertAgentApproval(owner);
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const otherAgency = await AccountMembership.findOne({
        userId: owner._id,
        status: "active",
      }).session(session);
      if (otherAgency)
        throw new AccountAccessError(
          "AGENCY_ALREADY_JOINED",
          "You already own or belong to an active Agency.",
          409,
        );
      const [account] = await AgentAccount.create(
        [
          {
            type: "agency",
            ownerUserId: owner._id,
            name: String(name || "")
              .trim()
              .slice(0, 120),
            status: "active",
          },
        ],
        { session },
      );
      await AccountMembership.create(
        [
          {
            accountId: account._id,
            userId: owner._id,
            normalizedEmail: owner.email.toLowerCase(),
            role: "owner",
            status: "active",
            invitedBy: owner._id,
            acceptedAt: new Date(),
          },
        ],
        { session },
      );
      result = { account };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  AccountAccessError,
  ensurePersonalAccount,
  listAccountContexts,
  resolveAccountContext,
  accountContextMiddleware,
  createAgencyAccount,
  assertAgentApproval,
};
