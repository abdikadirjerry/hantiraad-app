const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-phase1-agency-test-secret-2026";
const { app } = require("../server");
const User = require("../models/User");
const AgentAccount = require("../models/AgentAccount");
const AccountMembership = require("../models/AccountMembership");
const AgencyContactAudit = require("../models/AgencyContactAudit");
const Property = require("../models/Property");

let mongo;
let owner;
let member;
let adminMember;
let agency;
let ownerToken;
let memberToken;
let adminMemberToken;

const tokenFor = (user) => jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "1h" });
const propertyData = (agent) => ({ title: "Agency listing for contact controls", description: "Description long enough for an agency contact audit test.", price: 70000, listingType: "sale", propertyCategory: "house", location: { district: "Hodan", landmark: "Main road" }, specifications: { bedrooms: 3, bathrooms: 2, areaSize: "150 sqm" }, images: ["https://example.com/listing.jpg"], imagePublicIds: ["agency-test/listing"], agent, accountId: agency._id, status: "approved", availability: "available" });

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(mongo.getUri());
});
after(async () => { await mongoose.disconnect(); await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), AgentAccount.deleteMany({}), AccountMembership.deleteMany({}), Property.deleteMany({})]);
  await AgencyContactAudit.collection.deleteMany({});
  owner = await User.create({ name: "Agency Owner", email: "agency-owner@example.com", phone: "+252610000101", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  member = await User.create({ name: "Agency Member", email: "agency-member@example.com", phone: "+252610000102", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  adminMember = await User.create({ name: "Agency Admin", email: "agency-admin@example.com", phone: "+252610000103", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  agency = await AgentAccount.create({ type: "agency", ownerUserId: owner._id, name: "Test Agency" });
  await AccountMembership.create([
    { accountId: agency._id, userId: owner._id, normalizedEmail: owner.email, role: "owner", status: "active", invitedBy: owner._id, acceptedAt: new Date() },
    { accountId: agency._id, userId: member._id, normalizedEmail: member.email, role: "member", status: "active", invitedBy: owner._id, acceptedAt: new Date() },
    { accountId: agency._id, userId: adminMember._id, normalizedEmail: adminMember.email, role: "admin", status: "active", invitedBy: owner._id, acceptedAt: new Date() },
  ]);
  ownerToken = tokenFor(owner);
  memberToken = tokenFor(member);
  adminMemberToken = tokenFor(adminMember);
});

test("membership boundaries do not grant global Admin", async () => {
  const role = await request(app).patch(`/api/agency/members/${String((await AccountMembership.findOne({ accountId: agency._id, userId: member._id }))._id)}`).set("Authorization", `Bearer ${adminMemberToken}`).set("x-agent-account-id", String(agency._id)).send({ role: "admin" });
  assert.equal(role.status, 403);
  assert.equal((await User.findById(adminMember._id)).role, "agent");
});

test("member public contacts must be reassigned before removal and every reassignment is audited", async () => {
  const listing = await Property.create(propertyData(member._id));
  const membership = await AccountMembership.findOne({ accountId: agency._id, userId: member._id });
  const blocked = await request(app).delete(`/api/agency/members/${membership._id}`).set("Authorization", `Bearer ${ownerToken}`).set("x-agent-account-id", String(agency._id));
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "CONTACT_REASSIGNMENT_REQUIRED");
  const assigned = await request(app).patch(`/api/agency/properties/${listing._id}/contact`).set("Authorization", `Bearer ${ownerToken}`).set("x-agent-account-id", String(agency._id)).send({ contactUserId: String(owner._id) });
  assert.equal(assigned.status, 200);
  assert.equal(String((await Property.findById(listing._id)).agent), String(owner._id));
  assert.equal(await AgencyContactAudit.countDocuments({ propertyId: listing._id }), 1);
  const removed = await request(app).delete(`/api/agency/members/${membership._id}`).set("Authorization", `Bearer ${ownerToken}`).set("x-agent-account-id", String(agency._id));
  assert.equal(removed.status, 200);
});

test("invitations require a registered matching Agent email and support membership acceptance", async () => {
  const response = await request(app).post("/api/agency/invitations").set("Authorization", `Bearer ${ownerToken}`).set("x-agent-account-id", String(agency._id)).send({ email: "missing@example.com", role: "member" });
  assert.equal(response.status, 404);
  const existing = await User.create({ name: "Invitee", email: "invitee@example.com", phone: "+252610000104", password: "hash", role: "agent", isActive: true, agentApprovalStatus: "approved" });
  const invitation = await request(app).post("/api/agency/invitations").set("Authorization", `Bearer ${ownerToken}`).set("x-agent-account-id", String(agency._id)).send({ email: existing.email.toUpperCase(), role: "member" });
  assert.equal(invitation.status, 201);
  const record = invitation.body.invitation;
  assert.equal(record.normalizedEmail, existing.email);
  assert.ok(new Date(record.expiresAt).getTime() > Date.now() + 6 * 86400000);
  assert.ok(new Date(record.expiresAt).getTime() < Date.now() + 8 * 86400000);
  assert.equal(await AccountMembership.countDocuments({ accountId: agency._id, status: { $in: ["active", "invited"] } }), 4);
  const mine = await request(app).get("/api/agency/invitations/mine").set("Authorization", `Bearer ${tokenFor(existing)}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.invitations.length, 1);
  const accepted = await request(app).post(`/api/agency/invitations/${record._id}/accept`).set("Authorization", `Bearer ${tokenFor(existing)}`);
  assert.equal(accepted.status, 200);
  assert.equal(await AccountMembership.countDocuments({ accountId: agency._id, status: "active" }), 4);
  const secondAgency = await AgentAccount.create({ type: "agency", ownerUserId: new mongoose.Types.ObjectId(), name: "Other Agency" });
  await assert.rejects(AccountMembership.create({ accountId: secondAgency._id, userId: existing._id, normalizedEmail: existing.email, role: "member", status: "active", invitedBy: owner._id, acceptedAt: new Date() }), (error) => error.code === 11000);
});

test("invitations reject unapproved, rejected, suspended and inactive Agents without reserving seats", async () => {
  const cases = [
    { email: "pending-agent@example.com", status: "pending", active: true },
    { email: "rejected-agent@example.com", status: "rejected", active: true },
    { email: "suspended-agent@example.com", status: "approved", active: false },
  ];
  for (const [index, item] of cases.entries()) {
    const invitee = await User.create({ name: `Ineligible ${index}`, email: item.email, phone: `+25261000020${index}`, password: "hash", role: "agent", isActive: item.active, agentApprovalStatus: item.status });
    const response = await request(app).post("/api/agency/invitations").set("Authorization", `Bearer ${ownerToken}`).set("x-agent-account-id", String(agency._id)).send({ email: invitee.email, role: "member" });
    assert.equal(response.status, 400);
    assert.equal(response.body.code, "INVITEE_INELIGIBLE");
  }
  assert.equal(await AccountMembership.countDocuments({ accountId: agency._id, status: "invited" }), 0);
  assert.equal(await AccountMembership.countDocuments({ accountId: agency._id, status: "active" }), 3);
});
