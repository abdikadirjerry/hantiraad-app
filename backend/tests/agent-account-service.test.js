const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const User = require("../models/User");
const AgentAccount = require("../models/AgentAccount");
const AccountMembership = require("../models/AccountMembership");
const { ensurePersonalAccount, resolveAccountContext, createAgencyAccount, AccountAccessError } = require("../services/agentAccountService");

let mongo;
let owner;
let member;

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(mongo.getUri());
});
after(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), AgentAccount.deleteMany({}), AccountMembership.deleteMany({})]);
  owner = await User.create({ name: "Account Owner", email: "owner@example.com", phone: "+252610000001", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  member = await User.create({ name: "Account Member", email: "member@example.com", phone: "+252610000002", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
});

test("personal account creation is idempotent", async () => {
  const first = await ensurePersonalAccount(owner);
  const second = await ensurePersonalAccount(owner);
  assert.equal(String(first._id), String(second._id));
});

test("one account resolves automatically; multiple accounts require an explicit authorized context", async () => {
  const personal = await ensurePersonalAccount(owner);
  assert.equal((await resolveAccountContext(owner, null)).account.id, personal.id);
  const agency = (await createAgencyAccount(owner, "Somali Realty")).account;
  await assert.rejects(resolveAccountContext(owner, null), (error) => error instanceof AccountAccessError && error.code === "ACCOUNT_CONTEXT_REQUIRED");
  const selected = await resolveAccountContext(owner, agency._id);
  assert.equal(String(selected.account._id), String(agency._id));
  await assert.rejects(resolveAccountContext(member, agency._id), (error) => error.code === "ACCOUNT_FORBIDDEN");
});

test("Agency membership never grants global role and membership role permissions are explicit", async () => {
  const { account } = await createAgencyAccount(owner, "Somali Realty");
  await AccountMembership.create({ accountId: account._id, userId: member._id, normalizedEmail: member.email, role: "member", status: "active", invitedBy: owner._id, acceptedAt: new Date() });
  const context = await resolveAccountContext(member, account._id);
  assert.equal(context.role, "member");
  assert.equal(member.role, "agent");
  await assert.rejects(resolveAccountContext(member, account._id, "membership"), (error) => error.code === "ACCOUNT_PERMISSION_DENIED");
});
