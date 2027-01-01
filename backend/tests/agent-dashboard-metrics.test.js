const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-dashboard-metrics-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");
const Property = require("../models/Property");
const AgentAccount = require("../models/AgentAccount");
const AccountMembership = require("../models/AccountMembership");
const { ensurePersonalAccount } = require("../services/agentAccountService");

let mongo;
const tokenFor = (user) => jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "1h" });
const makeUser = () => User.create({
  name: "Dashboard Agent",
  email: `agent-${new mongoose.Types.ObjectId()}@example.com`,
  phone: "+252610001111",
  password: "not-used-password-hash",
  role: "agent",
  isActive: true,
  agentApprovalStatus: "approved",
});
const makeProperty = (user, account, overrides = {}) => Property.create({
  title: "Dashboard Metrics Property",
  description: "A seeded property used to verify marketplace dashboard counts.",
  price: 987654321,
  listingType: "sale",
  propertyCategory: "house",
  location: { district: "Hodan", landmark: "Central Road" },
  specifications: { bedrooms: 3, bathrooms: 2, areaSize: "160 sqm" },
  images: ["https://images.example/dashboard-metrics.jpg"],
  imagePublicIds: ["dashboard-metrics/property"],
  agent: user._id,
  accountId: account._id,
  status: "approved",
  availability: "available",
  ...overrides,
});
const metricsRequest = (user, accountId = null) => {
  let req = request(app).get("/api/properties/agent/dashboard/metrics").set("Authorization", `Bearer ${tokenFor(user)}`);
  if (accountId) req = req.set("x-agent-account-id", String(accountId));
  return req;
};

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(mongo.getUri(), { dbName: "hantiraad_agent_dashboard_metrics" });
});
after(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Property.deleteMany({}), AgentAccount.deleteMany({}), AccountMembership.deleteMany({})]);
});

test("dashboard reports Sale and Rent counts across all lifecycle states", async () => {
  const owner = await makeUser();
  const account = await ensurePersonalAccount(owner);
  await makeProperty(owner, account, { listingType: "sale", price: 100, status: "pending" });
  await makeProperty(owner, account, { listingType: "rent", price: 12, status: "approved" });
  await makeProperty(owner, account, { listingType: "sale", price: 200, status: "rejected", availability: "sold" });
  await makeProperty(owner, account, { listingType: "rent", price: 30, availability: "rented" });
  await Property.collection.insertMany([
    { _id: new mongoose.Types.ObjectId(), accountId: account._id, agent: owner._id, listingType: "rent", price: "not-a-price", status: "pending", availability: "available" },
    { _id: new mongoose.Types.ObjectId(), accountId: account._id, agent: owner._id, listingType: "rent", price: Number.NaN, status: "pending", availability: "available" },
    { _id: new mongoose.Types.ObjectId(), accountId: account._id, agent: owner._id, listingType: "rent", price: Number.POSITIVE_INFINITY, status: "pending", availability: "available" },
    { _id: new mongoose.Types.ObjectId(), accountId: account._id, agent: owner._id, listingType: "rent", status: "pending", availability: "available" },
  ]);
  const response = await metricsRequest(owner, account._id);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.metrics, {
    totalProperties: 8,
    totalPropertiesPrice: 342,
    totalSaleProperties: 2,
    totalSalePrice: 300,
    totalRentProperties: 6,
    totalMonthlyRentPrice: 42,
  });
  assert.equal(Object.hasOwn(response.body, "planCode"), false);
});

test("dashboard metrics are isolated to the selected Agency account", async () => {
  const owner = await makeUser();
  const member = await makeUser();
  const agency = await AgentAccount.create({ type: "agency", ownerUserId: owner._id, name: "Metric Agency" });
  await AccountMembership.create([
    { accountId: agency._id, userId: owner._id, normalizedEmail: owner.email, role: "owner", status: "active", invitedBy: owner._id, acceptedAt: new Date() },
    { accountId: agency._id, userId: member._id, normalizedEmail: member.email, role: "member", status: "active", invitedBy: owner._id, acceptedAt: new Date() },
  ]);
  await makeProperty(member, agency, { listingType: "rent", status: "pending" });
  await makeProperty(owner, await ensurePersonalAccount(owner), { listingType: "sale" });
  const response = await metricsRequest(owner, agency._id);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.metrics, {
    totalProperties: 1,
    totalPropertiesPrice: 987654321,
    totalSaleProperties: 0,
    totalSalePrice: 0,
    totalRentProperties: 1,
    totalMonthlyRentPrice: 987654321,
  });
  assert.equal((await metricsRequest(member, agency._id)).status, 200);
});

test("agents cannot request another agent's account statistics", async () => {
  const first = await makeUser();
  const second = await makeUser();
  const firstAccount = await ensurePersonalAccount(first);
  await ensurePersonalAccount(second);
  await makeProperty(first, firstAccount, { price: 10 });
  const response = await metricsRequest(second, firstAccount._id);
  assert.equal(response.status, 403);
});

test("empty agent accounts return numeric zero metrics", async () => {
  const owner = await makeUser();
  const account = await ensurePersonalAccount(owner);
  const response = await metricsRequest(owner, account._id);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.metrics, {
    totalProperties: 0,
    totalPropertiesPrice: 0,
    totalSaleProperties: 0,
    totalSalePrice: 0,
    totalRentProperties: 0,
    totalMonthlyRentPrice: 0,
  });
});

test("non-Agent users cannot access agent dashboard metrics", async () => {
  const admin = await User.create({ name: "Admin", email: "metrics-admin@example.com", phone: "+252610001112", password: "hash", role: "admin", isActive: true });
  assert.equal((await metricsRequest(admin)).status, 403);
});
