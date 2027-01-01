const { test, before, after } = require("node:test");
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
let activeUser;
let inactiveUser;
let activeToken;
let passwordUser;
let passwordToken;

const tokenFor = (user, expiresIn = "1h") => jwt.sign(
  { id: user._id.toString(), tokenVersion: user.tokenVersion ?? 0 },
  process.env.JWT_SECRET,
  { expiresIn },
);

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), { dbName: "hantiraad_form_auth_tests" });

  activeUser = await User.create({
    name: "Short Password User",
    email: "short-password@example.com",
    phone: "+252610000041",
    password: await bcrypt.hash("short", 12),
    role: "user",
  });
  inactiveUser = await User.create({
    name: "Inactive User",
    email: "inactive@example.com",
    phone: "+252610000042",
    password: await bcrypt.hash("ValidPassword123", 12),
    role: "user",
    isActive: false,
  });
  activeToken = tokenFor(activeUser);
  passwordUser = await User.create({
    name: "Password User",
    email: "password-user@example.com",
    phone: "+252610000046",
    password: await bcrypt.hash("ValidPassword123", 12),
    role: "user",
  });
  passwordToken = tokenFor(passwordUser);
});

after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test("invalid login credentials use INVALID_CREDENTIALS and short historical passwords still work", async () => {
  const invalid = await request(app).post("/api/auth/login").send({
    email: activeUser.email,
    password: "incorrect",
  });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.body.code, "INVALID_CREDENTIALS");
  assert.equal(invalid.body.message, "Invalid email or password.");

  const validShortPassword = await request(app).post("/api/auth/login").send({
    email: activeUser.email,
    password: "short",
  });
  assert.equal(validShortPassword.status, 200);
});

test("expired protected tokens still return TOKEN_INVALID", async () => {
  const expiredToken = tokenFor(activeUser, -1);
  const response = await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${expiredToken}`);
  assert.equal(response.status, 401);
  assert.equal(response.body.code, "TOKEN_INVALID");
});

test("inactive account login uses ACCOUNT_DEACTIVATED", async () => {
  const response = await request(app).post("/api/auth/login").send({
    email: inactiveUser.email,
    password: "ValidPassword123",
  });
  assert.equal(response.status, 403);
  assert.equal(response.body.code, "ACCOUNT_DEACTIVATED");
});

test("registration returns dedicated email and duplicate codes", async () => {
  const invalidEmail = await request(app).post("/api/auth/register").send({
    name: "Invalid Email",
    email: "bad-email",
    phone: "+252610000043",
    password: "ValidPassword123",
  });
  assert.equal(invalidEmail.status, 400);
  assert.equal(invalidEmail.body.code, "INVALID_EMAIL");
  assert.notEqual(invalidEmail.body.code, "INVALID_PHONE");

  const existingEmail = await request(app).post("/api/auth/register").send({
    name: "Duplicate Email",
    email: activeUser.email,
    phone: "+252610000044",
    password: "ValidPassword123",
  });
  assert.equal(existingEmail.status, 409);
  assert.equal(existingEmail.body.code, "EMAIL_ALREADY_EXISTS");
});

test("duplicate-key registration race uses EMAIL_ALREADY_EXISTS", async () => {
  const originalCreate = User.create;
  User.create = async () => {
    const duplicate = new Error("duplicate key internals should not escape");
    duplicate.code = 11000;
    throw duplicate;
  };

  try {
    const response = await request(app).post("/api/auth/register").send({
      name: "Race Customer",
      email: "race-customer@example.com",
      phone: "+252610000045",
      password: "ValidPassword123",
    });
    assert.equal(response.status, 409);
    assert.equal(response.body.code, "EMAIL_ALREADY_EXISTS");
    assert.equal(response.body.message, "An account with this email already exists.");
    assert.doesNotMatch(response.body.message, /duplicate key internals/);
  } finally {
    User.create = originalCreate;
  }
});

test("same-password change returns PASSWORD_UNCHANGED and new-password rules remain enforced", async () => {
  const wrongCurrentPassword = await request(app)
    .patch("/api/auth/me/password")
    .set("Authorization", `Bearer ${passwordToken}`)
    .send({ currentPassword: "incorrect", newPassword: "AnotherValidPass123" });
  assert.equal(wrongCurrentPassword.status, 400);
  assert.equal(wrongCurrentPassword.body.code, "CURRENT_PASSWORD_INVALID");

  const samePassword = await request(app)
    .patch("/api/auth/me/password")
    .set("Authorization", `Bearer ${passwordToken}`)
    .send({ currentPassword: "ValidPassword123", newPassword: "ValidPassword123" });
  assert.equal(samePassword.status, 400);
  assert.equal(samePassword.body.code, "PASSWORD_UNCHANGED");

  const tooShort = await request(app)
    .patch("/api/auth/me/password")
    .set("Authorization", `Bearer ${passwordToken}`)
    .send({ currentPassword: "ValidPassword123", newPassword: "short2" });
  assert.equal(tooShort.status, 400);
  assert.equal(tooShort.body.code, "VALIDATION_ERROR");
});
