const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");

let mongoServer;
let user;
let token;

const createToken = (account) =>
  jwt.sign(
    {
      id: account._id.toString(),
      tokenVersion: account.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );

const createUser = async () => {
  return User.create({
    name: "Test Customer",
    email: "customer@example.com",
    phone: "+252610000000",
    password: await bcrypt.hash("OriginalPassword123", 12),
    role: "user",
  });
};

before(async () => {
  mongoServer = await MongoMemoryServer.create();

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_auth_profile_tests",
  });
});

beforeEach(async () => {
  await User.deleteMany({});

  user = await createUser();
  token = createToken(user);
});

after(async () => {
  await mongoose.disconnect();

  if (mongoServer) {
    await mongoServer.stop();
  }
});

const authenticatedRequest = (method, path, authToken = token) => {
  let req = request(app)[method](path);

  if (authToken) {
    req = req.set("Authorization", `Bearer ${authToken}`);
  }

  return req;
};

test("GET /me returns the authenticated user's safe profile", async () => {
  const response = await authenticatedRequest("get", "/api/auth/me");

  assert.equal(response.status, 200);
  assert.equal(response.body.name, user.name);
  assert.equal(response.body.email, user.email);
  assert.equal(response.body.role, "user");
  assert.equal(response.body.password, undefined);
  assert.equal(response.body.token, undefined);
});

test("GET /me rejects unauthenticated requests", async () => {
  const response = await authenticatedRequest("get", "/api/auth/me", null);

  assert.equal(response.status, 401);
});

test("PUT /me updates the user's name and phone", async () => {
  const response = await authenticatedRequest("put", "/api/auth/me").send({
    name: "Updated Customer",
    phone: "+252612345678",
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.name, "Updated Customer");
  assert.equal(response.body.user.phone, "+252612345678");

  const savedUser = await User.findById(user._id);

  assert.equal(savedUser.name, "Updated Customer");
  assert.equal(savedUser.phone, "+252612345678");
});

test("PUT /me rejects invalid names", async () => {
  const response = await authenticatedRequest("put", "/api/auth/me").send({
    name: "AB",
  });

  assert.equal(response.status, 400);
});

test("PUT /me rejects invalid phone numbers", async () => {
  const response = await authenticatedRequest("put", "/api/auth/me").send({
    phone: "123",
  });

  assert.equal(response.status, 400);
});

test("PUT /me prevents changing email or role", async () => {
  const response = await authenticatedRequest("put", "/api/auth/me").send({
    email: "attacker@example.com",
    role: "admin",
  });

  assert.equal(response.status, 400);

  const savedUser = await User.findById(user._id);

  assert.equal(savedUser.email, "customer@example.com");
  assert.equal(savedUser.role, "user");
});

test("PUT /me rejects empty profile updates", async () => {
  const response = await authenticatedRequest("put", "/api/auth/me").send({});

  assert.equal(response.status, 400);
});

test("password change rejects an incorrect current password", async () => {
  const response = await authenticatedRequest(
    "patch",
    "/api/auth/me/password",
  ).send({
    currentPassword: "WrongPassword123",
    newPassword: "NewPassword123",
  });

  assert.equal(response.status, 400);

  const savedUser = await User.findById(user._id).select("+password");

  assert.equal(
    await bcrypt.compare("OriginalPassword123", savedUser.password),
    true,
  );
});

test("password change rejects passwords shorter than 8 characters", async () => {
  const response = await authenticatedRequest(
    "patch",
    "/api/auth/me/password",
  ).send({
    currentPassword: "OriginalPassword123",
    newPassword: "Short1",
  });

  assert.equal(response.status, 400);
});

test("password change rejects the current password as the new password", async () => {
  const response = await authenticatedRequest(
    "patch",
    "/api/auth/me/password",
  ).send({
    currentPassword: "OriginalPassword123",
    newPassword: "OriginalPassword123",
  });

  assert.equal(response.status, 400);
});

test("password change updates the hash and invalidates the old token", async () => {
  const response = await authenticatedRequest(
    "patch",
    "/api/auth/me/password",
  ).send({
    currentPassword: "OriginalPassword123",
    newPassword: "NewSecurePassword123",
  });

  assert.equal(response.status, 200);

  const savedUser = await User.findById(user._id).select("+password");

  assert.equal(savedUser.tokenVersion, 1);

  assert.equal(
    await bcrypt.compare("NewSecurePassword123", savedUser.password),
    true,
  );

  const oldTokenResponse = await authenticatedRequest(
    "get",
    "/api/auth/me",
    token,
  );

  assert.equal(oldTokenResponse.status, 401);

  const loginResponse = await request(app).post("/api/auth/login").send({
    email: user.email,
    password: "NewSecurePassword123",
  });

  assert.equal(loginResponse.status, 200);
  assert.ok(loginResponse.body.token);
});

test("logout invalidates existing tokens", async () => {
  const response = await authenticatedRequest("post", "/api/auth/logout");

  assert.equal(response.status, 200);

  const savedUser = await User.findById(user._id);

  assert.equal(savedUser.tokenVersion, 1);

  const oldTokenResponse = await authenticatedRequest(
    "get",
    "/api/auth/me",
    token,
  );

  assert.equal(oldTokenResponse.status, 401);
});

test("logout rejects unauthenticated requests", async () => {
  const response = await authenticatedRequest("post", "/api/auth/logout", null);

  assert.equal(response.status, 401);
});

test("old tokens without tokenVersion remain compatible with existing accounts", async () => {
  const legacyToken = jwt.sign(
    { id: user._id.toString() },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );

  const response = await authenticatedRequest(
    "get",
    "/api/auth/me",
    legacyToken,
  );

  assert.equal(response.status, 200);
});

test("Agent registration creates a pending application", async () => {
  const response = await request(app).post("/api/auth/register").send({
    name: "Test Agent",
    email: "agent-registration@example.com",
    phone: "+252610000001",
    password: "SecurePassword123",
    role: "agent",
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.role, "agent");
  assert.equal(response.body.agentApprovalStatus, "pending");
  assert.ok(response.body.token);

  const savedUser = await User.findOne({
    email: "agent-registration@example.com",
  });

  assert.equal(savedUser.agentApprovalStatus, "pending");
});

test("Customer registration does not create an Agent application", async () => {
  const response = await request(app).post("/api/auth/register").send({
    name: "New Customer",
    email: "new-customer@example.com",
    phone: "+252610000002",
    password: "SecurePassword123",
    role: "user",
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.role, "user");
  assert.equal(response.body.agentApprovalStatus, null);
});

test("Pending Agent can log in and access their profile", async () => {
  const agent = await User.create({
    name: "Pending Agent",
    email: "pending-agent@example.com",
    phone: "+252610000003",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "pending",
  });

  const loginResponse = await request(app).post("/api/auth/login").send({
    email: agent.email,
    password: "SecurePassword123",
  });

  assert.equal(loginResponse.status, 200);
  assert.equal(loginResponse.body.agentApprovalStatus, "pending");
  assert.ok(loginResponse.body.token);

  const profileResponse = await authenticatedRequest(
    "get",
    "/api/auth/me",
    loginResponse.body.token,
  );

  assert.equal(profileResponse.status, 200);
  assert.equal(profileResponse.body.agentApprovalStatus, "pending");
});

test("Pending Agent cannot access Agent property API", async () => {
  const agent = await User.create({
    name: "Pending Agent",
    email: "pending-property@example.com",
    phone: "+252610000004",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "pending",
  });

  const response = await authenticatedRequest(
    "get",
    "/api/properties/agent/my-properties",
    createToken(agent),
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.code, "AGENT_APPROVAL_REQUIRED");
  assert.equal(response.body.agentApprovalStatus, "pending");
});

test("Rejected Agent cannot access Agent inquiry API", async () => {
  const agent = await User.create({
    name: "Rejected Agent",
    email: "rejected-agent@example.com",
    phone: "+252610000005",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "rejected",
  });

  const response = await authenticatedRequest(
    "get",
    "/api/inquiries/agent",
    createToken(agent),
  );

  assert.equal(response.status, 403);
  assert.equal(response.body.code, "AGENT_APPROVAL_REQUIRED");
  assert.equal(response.body.agentApprovalStatus, "rejected");
});

test("Previously existing Agent without approval status remains compatible", async () => {
  const agent = await User.create({
    name: "Legacy Agent",
    email: "legacy-agent@example.com",
    phone: "+252610000006",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
  });

  const response = await authenticatedRequest(
    "get",
    "/api/properties/agent/my-properties",
    createToken(agent),
  );

  assert.equal(response.status, 200);
});

test("Admin can approve a pending Agent application", async () => {
  const admin = await User.create({
    name: "Test Administrator",
    email: "approval-admin@example.com",
    phone: "+252610000007",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "admin",
  });

  const agent = await User.create({
    name: "Agent Applicant",
    email: "applicant@example.com",
    phone: "+252610000008",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "pending",
  });

  const response = await authenticatedRequest(
    "patch",
    `/api/auth/users/${agent._id}/agent-approval`,
    createToken(admin),
  ).send({
    status: "approved",
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.agentApprovalStatus, "approved");

  const savedAgent = await User.findById(agent._id);

  assert.equal(savedAgent.agentApprovalStatus, "approved");
});

test("Admin can reject a pending Agent application", async () => {
  const admin = await User.create({
    name: "Test Administrator",
    email: "rejection-admin@example.com",
    phone: "+252610000009",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "admin",
  });

  const agent = await User.create({
    name: "Agent Applicant",
    email: "rejection-applicant@example.com",
    phone: "+252610000010",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "pending",
  });

  const response = await authenticatedRequest(
    "patch",
    `/api/auth/users/${agent._id}/agent-approval`,
    createToken(admin),
  ).send({
    status: "rejected",
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.agentApprovalStatus, "rejected");
});

test("Non-admin users cannot approve Agent applications", async () => {
  const agent = await User.create({
    name: "Another Agent",
    email: "another-agent@example.com",
    phone: "+252610000011",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "pending",
  });

  const response = await authenticatedRequest(
    "patch",
    `/api/auth/users/${agent._id}/agent-approval`,
  ).send({
    status: "approved",
  });

  assert.equal(response.status, 403);
});

test("Admin approval endpoint rejects invalid approval statuses", async () => {
  const admin = await User.create({
    name: "Test Administrator",
    email: "invalid-status-admin@example.com",
    phone: "+252610000012",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "admin",
  });

  const agent = await User.create({
    name: "Agent Applicant",
    email: "invalid-status-agent@example.com",
    phone: "+252610000013",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "pending",
  });

  const response = await authenticatedRequest(
    "patch",
    `/api/auth/users/${agent._id}/agent-approval`,
    createToken(admin),
  ).send({
    status: "active",
  });

  assert.equal(response.status, 400);
});

test("Approved Agent can access Agent property API", async () => {
  const agent = await User.create({
    name: "Approved Agent",
    email: "approved-agent@example.com",
    phone: "+252610000014",
    password: await bcrypt.hash("SecurePassword123", 12),
    role: "agent",
    agentApprovalStatus: "approved",
  });

  const response = await authenticatedRequest(
    "get",
    "/api/properties/agent/my-properties",
    createToken(agent),
  );

  assert.equal(response.status, 200);
});

test("login rate limiter ignores successful logins and blocks the 11th failed attempt", async () => {
  // First 9 failed login attempts.
  for (let i = 0; i < 9; i += 1) {
    const response = await request(app).post("/api/auth/login").send({
      email: "customer@example.com",
      password: "WrongPassword123!",
    });

    assert.equal(response.status, 401);
  }

  // A successful login should not count toward the failed attempts.
  const successfulLogin = await request(app).post("/api/auth/login").send({
    email: "customer@example.com",
    password: "OriginalPassword123",
  });
  assert.equal(successfulLogin.status, 200);

  // The 10th failed attempt should still be allowed.
  const tenthFailedAttempt = await request(app).post("/api/auth/login").send({
    email: "customer@example.com",
    password: "WrongPassword123!",
  });

  assert.equal(tenthFailedAttempt.status, 401);

  // The 11th failed attempt should be blocked.
  const eleventhFailedAttempt = await request(app)
    .post("/api/auth/login")
    .send({
      email: "customer@example.com",
      password: "WrongPassword123!",
    });

  assert.equal(eleventhFailedAttempt.status, 429);
});

test("registration rate limiter blocks attempts exceeding its limit", async () => {
  // Two registration requests already occurred in earlier tests.
  // Three additional requests reach the limit of five.
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await request(app).post("/api/auth/register").send({
      name: "Invalid Registration",
      email: "invalid-email",
      phone: "+252610000099",
      password: "SecurePassword123",
    });

    assert.equal(response.status, 400);
  }

  // The sixth registration request should be blocked.
  const blockedResponse = await request(app).post("/api/auth/register").send({
    name: "Another Customer",
    email: "another-customer@example.com",
    phone: "+252610000098",
    password: "SecurePassword123",
  });

  assert.equal(blockedResponse.status, 429);
  assert.match(blockedResponse.body.message, /too many registration attempts/i);
});
