const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");

let mongoServer;
let admin;
let anotherAdmin;
let agent;
let normalUser;

const createToken = (user) =>
  jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

const createUser = async (overrides = {}) => {
  return User.create({
    name: "Test User",
    email: `user-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: "test-password-not-used-for-login",
    role: "user",
    isActive: true,
    ...overrides,
  });
};

before(async () => {
  mongoServer = await MongoMemoryServer.create();

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_admin_user_tests",
  });
});

beforeEach(async () => {
  await User.deleteMany({});

  admin = await createUser({
    name: "Primary Administrator",
    role: "admin",
  });

  anotherAdmin = await createUser({
    name: "Second Administrator",
    role: "admin",
  });

  agent = await createUser({
    name: "Test Agent",
    role: "agent",
  });

  normalUser = await createUser({
    name: "Normal Customer",
    role: "user",
  });
});

after(async () => {
  await mongoose.disconnect();

  if (mongoServer) {
    await mongoServer.stop();
  }
});

const statusRequest = (id, token, body) => {
  let req = request(app).patch(`/api/auth/users/${id}/status`);

  if (token) {
    req = req.set("Authorization", `Bearer ${token}`);
  }

  return req.send(body);
};

test("rejects user status changes without authentication", async () => {
  const response = await statusRequest(normalUser._id, null, {
    isActive: false,
  });

  assert.equal(response.status, 401);
});

test("prevents non-admin users from changing account status", async () => {
  const response = await statusRequest(normalUser._id, createToken(agent), {
    isActive: false,
  });

  assert.equal(response.status, 403);

  const unchangedUser = await User.findById(normalUser._id);

  assert.equal(unchangedUser.isActive, true);
});

test("rejects invalid user IDs", async () => {
  const response = await statusRequest("invalid-id", createToken(admin), {
    isActive: false,
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Invalid user ID.");
});

test("rejects missing or non-boolean isActive values", async () => {
  const missingValue = await statusRequest(
    normalUser._id,
    createToken(admin),
    {},
  );

  assert.equal(missingValue.status, 400);

  const stringValue = await statusRequest(normalUser._id, createToken(admin), {
    isActive: "false",
  });

  assert.equal(stringValue.status, 400);

  const nullValue = await statusRequest(normalUser._id, createToken(admin), {
    isActive: null,
  });

  assert.equal(nullValue.status, 400);
});

test("allows an administrator to deactivate a normal user", async () => {
  const response = await statusRequest(normalUser._id, createToken(admin), {
    isActive: false,
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.isActive, false);
  assert.equal(response.body.user.role, "user");

  const savedUser = await User.findById(normalUser._id);

  assert.equal(savedUser.isActive, false);
});

test("allows an administrator to reactivate a user", async () => {
  normalUser.isActive = false;
  await normalUser.save();

  const response = await statusRequest(normalUser._id, createToken(admin), {
    isActive: true,
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.isActive, true);

  const savedUser = await User.findById(normalUser._id);

  assert.equal(savedUser.isActive, true);
});

test("prevents an administrator from deactivating their own account", async () => {
  const response = await statusRequest(admin._id, createToken(admin), {
    isActive: false,
  });

  assert.equal(response.status, 400);
  assert.match(response.body.message, /own account/i);

  const savedAdmin = await User.findById(admin._id);

  assert.equal(savedAdmin.isActive, true);
});

test("keeps one active administrator when the only active admin attempts self-deactivation", async () => {
  await User.findByIdAndUpdate(anotherAdmin._id, {
    isActive: false,
  });

  const response = await statusRequest(admin._id, createToken(admin), {
    isActive: false,
  });

  assert.equal(response.status, 400);
  assert.match(response.body.message, /own account/i);

  const activeAdmins = await User.countDocuments({
    role: "admin",
    isActive: true,
  });

  assert.equal(activeAdmins, 1);

  const savedAdmin = await User.findById(admin._id);
  assert.equal(savedAdmin.isActive, true);
});

test("allows deactivating another administrator when one active admin remains", async () => {
  const response = await statusRequest(anotherAdmin._id, createToken(admin), {
    isActive: false,
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.isActive, false);

  const activeAdmins = await User.countDocuments({
    role: "admin",
    isActive: true,
  });

  assert.equal(activeAdmins, 1);
});

test("blocks a deactivated user's existing token from protected routes", async () => {
  const userToken = createToken(normalUser);

  await statusRequest(normalUser._id, createToken(admin), { isActive: false });

  const protectedResponse = await request(app)
    .get("/api/auth/users")
    .set("Authorization", `Bearer ${userToken}`);

  assert.equal(protectedResponse.status, 403);
  assert.match(protectedResponse.body.message, /deactivated|inactive/i);
});

test("admin user listing paginates and keeps search, role, and status filters", async () => {
  const response = await request(app)
    .get("/api/auth/users?page=1&limit=2&role=agent&status=active&search=Test")
    .set("Authorization", `Bearer ${createToken(admin)}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.users.length, 1);
  assert.equal(response.body.users[0]._id, agent._id.toString());
  assert.deepEqual(response.body.pagination, { page: 1, limit: 2, total: 1, totalPages: 1 });
});

test("rejects invalid admin user pagination", async () => {
  const response = await request(app)
    .get("/api/auth/users?page=0&limit=101")
    .set("Authorization", `Bearer ${createToken(admin)}`);
  assert.equal(response.status, 400);
});
