const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";
process.env.TRUST_PROXY = "";
process.env.CLIENT_URLS = "http://localhost:5173";

const { app } = require("../server");
const User = require("../models/User");
const Property = require("../models/Property");
const Inquiry = require("../models/Inquiry");
const AgentAccount = require("../models/AgentAccount");
const {
  isValidPhone,
  isValidObjectId,
  parseStrictInt,
  parseStrictIsoDate,
  isValidImageUrl,
  isWithinBcryptByteLimit,
} = require("../utils/validators");

let mongoServer;

const TEST_PASSWORD = "SecurePassword123";
const TEST_PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 12);

const createUser = (overrides = {}) =>
  User.create({
    name: "Phase One User",
    email: `phase1-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: TEST_PASSWORD_HASH,
    role: "user",
    isActive: true,
    ...overrides,
  });

const createToken = (user, payloadOverrides = {}, options = {}) =>
  jwt.sign(
    {
      id: user._id.toString(),
      tokenVersion: user.tokenVersion ?? 0,
      ...payloadOverrides,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "1h",
      ...options,
    },
  );

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });
const updatePropertyAvailability = (propertyId, token, availability) =>
  request(app)
    .patch(`/api/properties/${propertyId}/availability`)
    .set(authHeader(token))
    .send({ availability });

const createProperty = (agent, overrides = {}) =>
  Property.create({
    title: "Phase One Security Property",
    description:
      "A valid approved property used for Phase 1 security regression tests.",
    price: 1000,
    listingType: "sale",
    propertyCategory: "house",
    location: { district: "Hodan", landmark: "Main road" },
    specifications: { bedrooms: 2, bathrooms: 1, areaSize: "100 sqm" },
    images: ["https://example.com/property.jpg"],
    agent: agent._id,
    status: "approved",
    availability: "available",
    ...overrides,
  });

before(async () => {
  mongoServer = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_phase1_security_tests",
  });
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Property.deleteMany({}),
    Inquiry.deleteMany({}),
    AgentAccount.deleteMany({}),
  ]);
});

after(async () => {
  await mongoose.disconnect();

  if (mongoServer) {
    await mongoServer.stop();
  }
});

test("shared validators enforce strict phone, ID, integer, date, URL, and byte formats", () => {
  assert.equal(isValidPhone("+252 (61) 000-0000"), true);
  assert.equal(isValidPhone("123abc4567"), false);
  assert.equal(isValidPhone("123456"), false);
  assert.equal(isValidPhone("+2526100000001234"), false);
  assert.equal(isValidPhone("1".repeat(21)), false);

  assert.equal(isValidObjectId("507f1f77bcf86cd799439011"), true);
  assert.equal(isValidObjectId("abcdefghijkl"), false);
  assert.equal(isValidObjectId("507f1f77bcf86cd79943901z"), false);
  assert.equal(isValidObjectId(null), false);

  assert.equal(parseStrictInt("10"), 10);
  assert.equal(parseStrictInt(10), 10);
  assert.equal(parseStrictInt(undefined, 5), 5);
  assert.equal(parseStrictInt("", 5), 5);
  assert.equal(parseStrictInt("1abc"), null);
  assert.equal(parseStrictInt("1.5"), null);
  assert.equal(parseStrictInt("-1"), null);

  assert.equal(parseStrictIsoDate("2026-02-31"), null);
  assert.equal(parseStrictIsoDate("2026-13-01"), null);
  assert.equal(parseStrictIsoDate("2026-02-31T10:00:00.000Z"), null);
  assert.equal(parseStrictIsoDate("not-a-date"), null);
  assert.equal(
    parseStrictIsoDate("2026-02-28").toISOString(),
    "2026-02-28T00:00:00.000Z",
  );
  assert.equal(
    parseStrictIsoDate("2026-02-28", true).toISOString(),
    "2026-02-28T23:59:59.999Z",
  );
  assert.ok(parseStrictIsoDate("2026-01-15T10:00:00.000Z") instanceof Date);

  assert.equal(isValidImageUrl("https://example.com/property.jpg"), true);
  assert.equal(isValidImageUrl("http://example.com/property.jpg"), false);
  assert.equal(isValidImageUrl("javascript:alert(1)"), false);
  assert.equal(isValidImageUrl("/relative-image.jpg"), false);

  assert.equal(isWithinBcryptByteLimit("a".repeat(72)), true);
  assert.equal(isWithinBcryptByteLimit("a".repeat(73)), false);
  assert.equal(isWithinBcryptByteLimit("é".repeat(37)), false);
});

test("rejects disallowed CORS origins with 403 without logging server errors", async () => {
  const originalConsoleError = console.error;
  const loggedErrors = [];

  console.error = (...args) => {
    loggedErrors.push(args);
  };

  try {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "https://evil.example");

    assert.equal(response.status, 403);
    assert.match(response.body.message, /not allowed to access the API/i);
    assert.equal(loggedErrors.length, 0);
  } finally {
    console.error = originalConsoleError;
  }
});

test("rejects expired and incorrectly signed authentication tokens", async () => {
  const user = await createUser();
  const expiredToken = jwt.sign(
    {
      id: user._id.toString(),
      tokenVersion: 0,
      exp: Math.floor(Date.now() / 1000) - 60,
    },
    process.env.JWT_SECRET,
    { algorithm: "HS256" },
  );
  const forgedToken = jwt.sign(
    { id: user._id.toString(), tokenVersion: 0 },
    "different-isolated-test-secret-2026",
    { algorithm: "HS256", expiresIn: "1h" },
  );

  const expiredResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(expiredToken));
  const forgedResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(forgedToken));

  assert.equal(expiredResponse.status, 401);
  assert.equal(forgedResponse.status, 401);
});

test("rejects tokens whose tokenVersion no longer matches the account", async () => {
  const user = await createUser({ tokenVersion: 2 });
  const staleToken = createToken(user, { tokenVersion: 1 });

  const response = await request(app)
    .get("/api/auth/me")
    .set(authHeader(staleToken));

  assert.equal(response.status, 401);
  assert.match(response.body.message, /session is no longer valid/i);
});

test("deactivation revokes old sessions and reactivation does not revive them", async () => {
  const admin = await createUser({ name: "Admin User", role: "admin" });
  const target = await createUser({ name: "Normal User", role: "user" });
  const adminToken = createToken(admin);
  const oldToken = createToken(target);

  const deactivateResponse = await request(app)
    .patch(`/api/auth/users/${target._id}/status`)
    .set(authHeader(adminToken))
    .send({ isActive: false });

  assert.equal(deactivateResponse.status, 200);

  const blockedResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(oldToken));

  assert.equal(blockedResponse.status, 403);

  const revokedUser = await User.findById(target._id);
  assert.equal(revokedUser.tokenVersion, 1);

  const reactivateResponse = await request(app)
    .patch(`/api/auth/users/${target._id}/status`)
    .set(authHeader(adminToken))
    .send({ isActive: true });

  assert.equal(reactivateResponse.status, 200);

  const staleTokenResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(oldToken));

  assert.equal(staleTokenResponse.status, 401);

  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({ email: target.email, password: TEST_PASSWORD });

  assert.equal(loginResponse.status, 200);
  assert.ok(loginResponse.body.token);

  const freshTokenResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(loginResponse.body.token));

  assert.equal(freshTokenResponse.status, 200);
  assert.equal(freshTokenResponse.body.email, target.email);
});

test("reactivating a legacy inactive account revokes old tokens and allows fresh login", async () => {
  const admin = await createUser({ name: "Reactivation Admin", role: "admin" });
  const target = await createUser({
    name: "Legacy Inactive User",
    role: "user",
    isActive: false,
    tokenVersion: 0,
  });
  const oldToken = createToken(target, { tokenVersion: 0 });
  const preVersionClaimToken = jwt.sign(
    { id: target._id.toString() },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "1h" },
  );

  const beforeReactivation = await request(app)
    .get("/api/auth/me")
    .set(authHeader(oldToken));
  assert.equal(beforeReactivation.status, 403);

  const reactivateResponse = await request(app)
    .patch(`/api/auth/users/${target._id}/status`)
    .set(authHeader(createToken(admin)))
    .send({ isActive: true });

  assert.equal(reactivateResponse.status, 200);

  const reactivatedUser = await User.findById(target._id);
  assert.equal(reactivatedUser.isActive, true);
  assert.equal(reactivatedUser.tokenVersion, 1);

  const staleTokenResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(oldToken));
  assert.equal(staleTokenResponse.status, 401);

  const preVersionClaimResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(preVersionClaimToken));
  assert.equal(preVersionClaimResponse.status, 401);

  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({ email: target.email, password: TEST_PASSWORD });

  assert.equal(loginResponse.status, 200);
  assert.ok(loginResponse.body.token);

  const freshTokenResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(loginResponse.body.token));
  assert.equal(freshTokenResponse.status, 200);
  assert.equal(freshTokenResponse.body.email, target.email);
});

test("activating an already active account does not revoke its sessions", async () => {
  const admin = await createUser({ name: "Status Admin", role: "admin" });
  const target = await createUser({
    name: "Already Active User",
    role: "user",
    isActive: true,
    tokenVersion: 2,
  });
  const activeToken = createToken(target, { tokenVersion: 2 });

  const repeatActivation = await request(app)
    .patch(`/api/auth/users/${target._id}/status`)
    .set(authHeader(createToken(admin)))
    .send({ isActive: true });

  assert.equal(repeatActivation.status, 200);

  const unchangedUser = await User.findById(target._id);
  assert.equal(unchangedUser.tokenVersion, 2);

  const meResponse = await request(app)
    .get("/api/auth/me")
    .set(authHeader(activeToken));
  assert.equal(meResponse.status, 200);
});

test("legacy invalid phone records allow unrelated saves while modified phones stay strict", async () => {
  const admin = await createUser({ name: "Phone Admin", role: "admin" });
  const legacyId = new mongoose.Types.ObjectId();
  const legacyEmail = `legacy-${legacyId}@example.com`;
  const now = new Date();

  await User.collection.insertOne({
    _id: legacyId,
    name: "Legacy Phone User",
    email: legacyEmail,
    phone: "123abc4567",
    password: TEST_PASSWORD_HASH,
    role: "user",
    isActive: true,
    agentApprovalStatus: null,
    tokenVersion: 0,
    favorites: [],
    createdAt: now,
    updatedAt: now,
  });

  const legacyUser = await User.findById(legacyId);
  const legacyToken = createToken(legacyUser);

  const profileResponse = await request(app)
    .put("/api/auth/me")
    .set(authHeader(legacyToken))
    .send({ name: "Legacy Phone Renamed" });

  assert.equal(profileResponse.status, 200);
  assert.equal(profileResponse.body.user.name, "Legacy Phone Renamed");
  assert.equal(profileResponse.body.user.phone, "123abc4567");

  const invalidPhoneUpdate = await request(app)
    .put("/api/auth/me")
    .set(authHeader(legacyToken))
    .send({ phone: "123abc4567" });

  assert.equal(invalidPhoneUpdate.status, 400);

  const deactivateResponse = await request(app)
    .patch(`/api/auth/users/${legacyId}/status`)
    .set(authHeader(createToken(admin)))
    .send({ isActive: false });

  assert.equal(deactivateResponse.status, 200);
  assert.equal(deactivateResponse.body.user.isActive, false);

  await assert.rejects(
    createUser({ phone: "123abc4567" }),
    /valid phone number/i,
  );

  const persistedLegacyUser = await User.findById(legacyId);
  persistedLegacyUser.phone = "123abc45678";
  await assert.rejects(
    persistedLegacyUser.save(),
    /valid phone number/i,
  );
});

test("registration rejects invalid phones, oversized bcrypt passwords, and admin self-registration", async () => {
  const basePayload = {
    name: "Registration Tester",
    email: `register-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: TEST_PASSWORD,
  };

  const invalidPhoneResponse = await request(app)
    .post("/api/auth/register")
    .send({ ...basePayload, phone: "123abc4567" });

  assert.equal(invalidPhoneResponse.status, 400);

  const longPasswordResponse = await request(app)
    .post("/api/auth/register")
    .send({
      ...basePayload,
      email: `register-${new mongoose.Types.ObjectId()}@example.com`,
      password: "é".repeat(37),
    });

  assert.equal(longPasswordResponse.status, 400);
  assert.match(longPasswordResponse.body.message, /72 bytes/i);

  const adminEmail = `register-${new mongoose.Types.ObjectId()}@example.com`;
  const adminRoleResponse = await request(app)
    .post("/api/auth/register")
    .send({
      ...basePayload,
      email: adminEmail,
      role: "admin",
    });

  assert.equal(adminRoleResponse.status, 201);
  assert.equal(adminRoleResponse.body.role, "user");
  assert.equal(adminRoleResponse.body.agentApprovalStatus, null);

  const savedUser = await User.findOne({ email: adminEmail });
  assert.ok(savedUser);
  assert.equal(savedUser.role, "user");
});

test("issues shorter-lived tokens for administrator accounts", async () => {
  const admin = await createUser({ name: "Token Admin", role: "admin" });
  const user = await createUser({ name: "Token User", role: "user" });

  const adminLogin = await request(app)
    .post("/api/auth/login")
    .send({ email: admin.email, password: TEST_PASSWORD });
  const userLogin = await request(app)
    .post("/api/auth/login")
    .send({ email: user.email, password: TEST_PASSWORD });

  assert.equal(adminLogin.status, 200);
  assert.equal(userLogin.status, 200);

  const adminPayload = jwt.decode(adminLogin.body.token);
  const userPayload = jwt.decode(userLogin.body.token);

  assert.equal(adminPayload.exp - adminPayload.iat, 24 * 60 * 60);
  assert.equal(userPayload.exp - userPayload.iat, 7 * 24 * 60 * 60);
});

test("login performs a bcrypt comparison even when the email does not exist", async () => {
  const originalCompare = bcrypt.compare;
  let compareCalls = 0;

  bcrypt.compare = async (...args) => {
    compareCalls += 1;
    return originalCompare.apply(bcrypt, args);
  };

  try {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: `missing-${new mongoose.Types.ObjectId()}@example.com`,
        password: TEST_PASSWORD,
      });

    assert.equal(response.status, 401);
    assert.equal(compareCalls, 1);
  } finally {
    bcrypt.compare = originalCompare;
  }
});

test("rate limits repeated failed password change attempts per user", async () => {
  const user = await createUser();
  const token = createToken(user);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await request(app)
      .patch("/api/auth/me/password")
      .set(authHeader(token))
      .send({
        currentPassword: "WrongPassword123",
        newPassword: "AnotherPassword123",
      });

    assert.equal(response.status, 400);
  }

  const blockedResponse = await request(app)
    .patch("/api/auth/me/password")
    .set(authHeader(token))
    .send({
      currentPassword: "WrongPassword123",
      newPassword: "AnotherPassword123",
    });

  assert.equal(blockedResponse.status, 429);
  assert.match(blockedResponse.body.message, /too many failed password attempts/i);
});

test("prevents agents from changing a pending property's availability", async () => {
  const ownerAgent = await createUser({
    name: "Pending Owner Agent",
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const property = await createProperty(ownerAgent, { status: "pending" });

  const response = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "sold",
  );

  assert.equal(response.status, 409);
  assert.equal(response.body.code, "PROPERTY_AVAILABILITY_APPROVAL_REQUIRED");
  assert.equal((await Property.findById(property._id)).availability, "available");
});

test("rejects invalid availability values", async () => {
  const ownerAgent = await createUser({
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const property = await createProperty(ownerAgent);

  const response = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "pending",
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.code, "VALIDATION_ERROR");
});

test("sale properties can move from Available to Sold but not to Rented", async () => {
  const ownerAgent = await createUser({
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const property = await createProperty(ownerAgent, { listingType: "sale" });

  const rentedResponse = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "rented",
  );
  assert.equal(rentedResponse.status, 400);
  assert.equal(rentedResponse.body.code, "PROPERTY_AVAILABILITY_TRANSITION_INVALID");

  const soldResponse = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "sold",
  );
  assert.equal(soldResponse.status, 200);
  assert.equal(soldResponse.body.property.availability, "sold");
});

test("agents cannot reopen a Sold property", async () => {
  const ownerAgent = await createUser({
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const property = await createProperty(ownerAgent, {
    listingType: "sale",
    availability: "sold",
  });

  const response = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "available",
  );

  assert.equal(response.status, 409);
  assert.equal(response.body.code, "PROPERTY_AVAILABILITY_SOLD_TERMINAL");
  assert.equal((await Property.findById(property._id)).availability, "sold");
});

test("rent properties reject Sold and can move Available to Rented and back", async () => {
  const ownerAgent = await createUser({
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const property = await createProperty(ownerAgent, { listingType: "rent" });

  const soldResponse = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "sold",
  );
  assert.equal(soldResponse.status, 400);
  assert.equal(soldResponse.body.code, "PROPERTY_AVAILABILITY_TRANSITION_INVALID");

  const rentedResponse = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "rented",
  );
  assert.equal(rentedResponse.status, 200);
  assert.equal(rentedResponse.body.property.availability, "rented");

  const availableResponse = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "available",
  );
  assert.equal(availableResponse.status, 200);
  assert.equal(availableResponse.body.property.availability, "available");
});

test("preserves ownership and authentication protections for availability updates", async () => {
  const ownerAgent = await createUser({
    name: "Owner Agent",
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const otherAgent = await createUser({
    name: "Other Agent",
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const property = await createProperty(ownerAgent);

  const unauthenticatedResponse = await request(app)
    .patch(`/api/properties/${property._id}/availability`)
    .send({ availability: "sold" });
  assert.equal(unauthenticatedResponse.status, 401);

  const forbiddenResponse = await updatePropertyAvailability(
    property._id,
    createToken(otherAgent),
    "sold",
  );

  assert.equal(forbiddenResponse.status, 403);

  const unchangedProperty = await Property.findById(property._id);
  assert.equal(unchangedProperty.availability, "available");

  const ownerResponse = await updatePropertyAvailability(
    property._id,
    createToken(ownerAgent),
    "sold",
  );

  assert.equal(ownerResponse.status, 200);
  assert.equal(ownerResponse.body.property.availability, "sold");
});

test("rate limits inquiry creation per customer", async () => {
  const customer = await createUser({ role: "user" });
  const agent = await createUser({
    name: "Inquiry Agent",
    role: "agent",
    agentApprovalStatus: "approved",
  });
  const property = await createProperty(agent);
  const customerToken = createToken(customer);

  for (let index = 0; index < 10; index += 1) {
    const response = await request(app)
      .post("/api/inquiries")
      .set(authHeader(customerToken))
      .send({
        propertyId: property._id,
        message: `Inquiry message number ${index + 1} for this property.`,
        phone: customer.phone,
      });

    assert.equal(response.status, 201);
  }

  const blockedResponse = await request(app)
    .post("/api/inquiries")
    .set(authHeader(customerToken))
    .send({
      propertyId: property._id,
      message: "This inquiry should be rate limited by the API.",
      phone: customer.phone,
    });

  assert.equal(blockedResponse.status, 429);
  assert.equal(await Inquiry.countDocuments(), 10);
});

test("property model zeroes land room counts and rejects non-HTTPS image URLs", async () => {
  const property = new Property({
    title: "Model Validation Land",
    description:
      "A valid property description used for model validation testing.",
    price: 1000,
    listingType: "sale",
    propertyCategory: "land",
    location: { district: "Hodan", landmark: "" },
    specifications: { bedrooms: 4, bathrooms: 2, areaSize: "20m x 20m" },
    images: ["https://example.com/land.jpg"],
    agent: new mongoose.Types.ObjectId(),
  });

  await property.validate();

  assert.equal(property.specifications.bedrooms, 0);
  assert.equal(property.specifications.bathrooms, 0);

  for (const invalidUrl of [
    "http://example.com/land.jpg",
    "javascript:alert(1)",
  ]) {
    const invalidProperty = new Property({
      title: "Invalid Image Land",
      description:
        "A valid property description used for image validation testing.",
      price: 1000,
      listingType: "sale",
      propertyCategory: "house",
      location: { district: "Hodan", landmark: "" },
      images: [invalidUrl],
      agent: new mongoose.Types.ObjectId(),
    });

    await assert.rejects(
      invalidProperty.validate(),
      /Property image URLs must use HTTPS/,
    );
  }
});

test("property model rejects availability values incompatible with listing type", async () => {
  const ownerAgent = await createUser({ role: "agent" });
  const saleProperty = await createProperty(ownerAgent, { listingType: "sale" });
  const rentProperty = await createProperty(ownerAgent, { listingType: "rent" });
  saleProperty.availability = "rented";
  rentProperty.availability = "sold";

  await assert.rejects(() => saleProperty.validate(), /Sale properties cannot have rented availability/);
  await assert.rejects(() => rentProperty.validate(), /Rent properties cannot have sold availability/);
});
