const mongoose = require("mongoose");
const AgentAccount = require("../models/AgentAccount");

class PropertyAccessError extends Error {
  constructor(code, message, status = 403) {
    super(message);
    this.name = "PropertyAccessError";
    this.code = code;
    this.status = status;
  }
}

function toObjectId(value) {
  return value instanceof mongoose.Types.ObjectId
    ? value
    : new mongoose.Types.ObjectId(String(value));
}

function buildAccountOwnershipFilter(account) {
  const accountId = toObjectId(account._id);
  if (account.type === "personal" && account.ownerUserId) {
    const ownerUserId = toObjectId(account.ownerUserId);
    return {
      $or: [
        { accountId },
        { accountId: mongoose.trusted({ $exists: false }), agent: ownerUserId },
        { accountId: null, agent: ownerUserId },
      ],
    };
  }
  return { accountId };
}

async function resolveAccountForProperty(property, { session = null } = {}) {
  if (property?.accountId)
    return AgentAccount.findById(property.accountId).session(session).lean();
  if (property?.agent) {
    const ownerUserId = property.agent._id || property.agent;
    if (mongoose.isValidObjectId(ownerUserId)) {
      return AgentAccount.findOne({ type: "personal", ownerUserId })
        .session(session)
        .lean();
    }
  }
  return null;
}

async function withAccountTransaction(
  accountId,
  work,
  { session = null, requireActiveAccount = true } = {},
) {
  const execute = async (activeSession) => {
    const query = requireActiveAccount
      ? { _id: toObjectId(accountId), status: "active" }
      : { _id: toObjectId(accountId) };
    const account = await AgentAccount.findOne(query).session(activeSession);
    if (!account)
      throw new PropertyAccessError(
        "ACCOUNT_INACTIVE",
        "This account is not active or could not be found.",
      );
    return work({ session: activeSession, account });
  };
  if (session) return execute(session);

  const ownSession = await mongoose.startSession();
  try {
    let result;
    await ownSession.withTransaction(async () => {
      result = await execute(ownSession);
    });
    return result;
  } finally {
    await ownSession.endSession();
  }
}

function sanitizePublicProperty(property) {
  const value = property?.toObject ? property.toObject() : { ...property };
  delete value.documents;
  delete value.imagePublicIds;
  delete value.rejectionReason;
  delete value.__v;
  return value;
}

module.exports = {
  PropertyAccessError,
  buildAccountOwnershipFilter,
  resolveAccountForProperty,
  sanitizePublicProperty,
  withAccountTransaction,
};
