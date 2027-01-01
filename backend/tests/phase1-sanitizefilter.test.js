const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-phase1-sanitizefilter-test-secret-2026";

const connectDB = require("../config/db");
const { app } = require("../server");
const User = require("../models/User");
const AgentAccount = require("../models/AgentAccount");
const AccountMembership = require("../models/AccountMembership");
const AgencyContactAudit = require("../models/AgencyContactAudit");
const Property = require("../models/Property");

let mongo;
let previousSanitizeFilter;
let previousMongoUri;
let owner;
let member;
let invitee;
let admin;
let agency;

const tokenFor = (user) => jwt.sign(
  { id: String(user._id), tokenVersion: user.tokenVersion ?? 0 },
  process.env.JWT_SECRET,
  { expiresIn: "1h" },
);

const propertyData = (agentId) => ({
  title: "Sanitized Agency Listing",
  description: "A valid agency property used by sanitizeFilter integration coverage.",
  price: 72000,
  listingType: "sale",
  propertyCategory: "house",
  location: { district: "Hodan", landmark: "Main Road" },
  specifications: { bedrooms: 3, bathrooms: 2, areaSize: "140 sqm" },
  images: ["https://images.example/sanitize-agency.jpg"],
  imagePublicIds: ["sanitize/agency-property"],
  agent: agentId,
  accountId: agency._id,
  status: "approved",
  availability: "available",
});

before(async () => {
  previousSanitizeFilter = mongoose.get("sanitizeFilter");
  previousMongoUri = process.env.MONGO_URI;
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  process.env.MONGO_URI = mongo.getUri();
  await connectDB();
  assert.equal(mongoose.get("sanitizeFilter"), true);
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
  mongoose.set("sanitizeFilter", previousSanitizeFilter ?? false);
  if (previousMongoUri === undefined) delete process.env.MONGO_URI;
  else process.env.MONGO_URI = previousMongoUri;
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    AgentAccount.deleteMany({}),
    AccountMembership.deleteMany({}),
    Property.deleteMany({}),
  ]);
  await AgencyContactAudit.collection.deleteMany({});

  owner = await User.create({ name: "Sanitize Agency Owner", email: "sanitize-owner@example.com", phone: "+252610000801", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  member = await User.create({ name: "Sanitize Agency Member", email: "sanitize-member@example.com", phone: "+252610000802", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  invitee = await User.create({ name: "Sanitize Agency Invitee", email: "sanitize-invitee@example.com", phone: "+252610000803", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  admin = await User.create({ name: "Sanitize Platform Admin", email: "sanitize-admin@example.com", phone: "+252610000804", password: "hash", role: "admin", isActive: true });
  agency = await AgentAccount.create({ type: "agency", ownerUserId: owner._id, name: "Sanitize Agency" });
  await AccountMembership.create([
    { accountId: agency._id, userId: owner._id, normalizedEmail: owner.email, role: "owner", status: "active", invitedBy: owner._id, acceptedAt: new Date() },
    { accountId: agency._id, userId: member._id, normalizedEmail: member.email, role: "member", status: "active", invitedBy: owner._id, acceptedAt: new Date() },
  ]);
});

test("sanitizeFilter permits valid Agency owner/member, invite, and contact operations while enforcing roles", async () => {
  const ownerAuth = `Bearer ${tokenFor(owner)}`;
  const memberAuth = `Bearer ${tokenFor(member)}`;
  const inviteeAuth = `Bearer ${tokenFor(invitee)}`;
  const accountHeader = String(agency._id);

  const seats = await request(app).get("/api/agency").set("Authorization", ownerAuth).set("x-agent-account-id", accountHeader).expect(200);
  assert.equal(seats.body.seats.active, 2);
  assert.equal(seats.body.seats.reserved, 0);
  const members = await request(app).get("/api/agency/members").set("Authorization", ownerAuth).set("x-agent-account-id", accountHeader).expect(200);
  assert.equal(members.body.members.length, 2);

  const memberId = String((await AccountMembership.findOne({ accountId: agency._id, userId: member._id }))._id);
  await request(app).patch(`/api/agency/members/${memberId}`).set("Authorization", ownerAuth).set("x-agent-account-id", accountHeader).send({ role: "admin" }).expect(200);
  await request(app).patch(`/api/agency/members/${memberId}`).set("Authorization", memberAuth).set("x-agent-account-id", accountHeader).send({ role: "member" }).expect(403);
  await request(app).post("/api/agency/invitations").set("Authorization", memberAuth).set("x-agent-account-id", accountHeader).send({ email: invitee.email, role: "member" }).expect(403);

  const invite = await request(app).post("/api/agency/invitations").set("Authorization", ownerAuth).set("x-agent-account-id", accountHeader).send({ email: invitee.email.toUpperCase(), role: "member" }).expect(201);
  assert.equal(invite.body.invitation.normalizedEmail, invitee.email);
  const mine = await request(app).get("/api/agency/invitations/mine").set("Authorization", inviteeAuth).expect(200);
  assert.equal(mine.body.invitations.length, 1);
  await request(app).post(`/api/agency/invitations/${invite.body.invitation._id}/accept`).set("Authorization", inviteeAuth).expect(200);

  const property = await Property.create(propertyData(member._id));
  await request(app).patch(`/api/agency/properties/${property._id}/contact`).set("Authorization", ownerAuth).set("x-agent-account-id", accountHeader).send({ contactUserId: String(owner._id) }).expect(200);
  assert.equal(String((await Property.findById(property._id)).agent), String(owner._id));
  await request(app).delete(`/api/agency/members/${memberId}`).set("Authorization", ownerAuth).set("x-agent-account-id", accountHeader).expect(200);

  const malformedInvite = await request(app).post("/api/agency/invitations").set("Authorization", ownerAuth).set("x-agent-account-id", accountHeader).send({ email: { $ne: "" }, role: "member" }).expect(400);
  assert.equal(malformedInvite.body.code, "VALIDATION_ERROR");
});

test("sanitizeFilter preserves escaped Admin user search", async () => {
  const adminAuth = `Bearer ${tokenFor(admin)}`;
  const searched = await request(app).get("/api/auth/users?search=Sanitize%20Agency%20Owner").set("Authorization", adminAuth).expect(200);
  assert.equal(searched.body.pagination.total, 1);
  assert.equal(String(searched.body.users[0]._id), String(owner._id));
  const escaped = await request(app).get("/api/auth/users?search=.*").set("Authorization", adminAuth).expect(200);
  assert.equal(escaped.body.pagination.total, 0);
});
