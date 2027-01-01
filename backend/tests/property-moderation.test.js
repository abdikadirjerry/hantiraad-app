
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");
const Property = require("../models/Property");
const AgentAccount = require("../models/AgentAccount");

let mongoServer;
let agent;
let admin;
let property;

const createToken = (user) =>
  jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

const createUser = async (overrides = {}) =>
  User.create({
    name: "Moderation Test User",
    email: `moderation-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: "test-password-not-used-for-login",
    role: "agent",
    isActive: true,
    ...overrides,
  });

const createProperty = async (overrides = {}) =>
  Property.create({
    title: "Moderation Test Property",
    description:
      "A property created to test the HantiRaad approval and moderation system.",
    price: 75000,
    listingType: "sale",
    propertyCategory: "house",
    location: {
      district: "Hodan",
      landmark: "Near main road",
    },
    specifications: {
      bedrooms: 3,
      bathrooms: 2,
      areaSize: "180 sqm",
    },
    images: ["https://example.com/property.jpg"],
    imagePublicIds: ["hantiraad_properties/moderation-test"],
    agent: agent._id,
    status: "pending",
    availability: "available",
    ...overrides,
  });

const moderationRequest = (propertyId, token, body) => {
  let req = request(app)
    .patch(`/api/properties/${propertyId}/status`)
    .send(body);

  if (token) {
    req = req.set("Authorization", `Bearer ${token}`);
  }

  return req;
};

before(async () => {
  mongoServer = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_property_moderation_tests",
  });
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Property.deleteMany({}),
    AgentAccount.deleteMany({}),
  ]);

  agent = await createUser();

  admin = await createUser({
    name: "Moderation Administrator",
    role: "admin",
  });

  property = await createProperty();
});

after(async () => {
  await mongoose.disconnect();

  if (mongoServer) {
    await mongoServer.stop();
  }
});

test("rejects moderation without authentication", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    null,
    { status: "approved" },
  );

  assert.equal(response.status, 401);
});

test("admin property collection paginates filtered results with stable metadata", async () => {
  await createProperty({ title: "Approved Hodan Listing", status: "approved" });
  const response = await request(app)
    .get("/api/properties/admin/all?page=1&limit=1&status=approved&search=Hodan")
    .set("Authorization", `Bearer ${createToken(admin)}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.properties.length, 1);
  assert.equal(response.body.pagination.total, 1);
  assert.equal(response.body.properties[0].status, "approved");
});

test("admin property statistics aggregate sale and monthly rent prices across all statuses", async () => {
  await createProperty({ title: "Approved Sale Listing", listingType: "sale", price: 200000, status: "approved", availability: "sold" });
  await createProperty({ title: "Available Rental Listing", listingType: "rent", price: 1200, status: "approved" });
  await createProperty({ title: "Rejected Rental Listing", listingType: "rent", price: 800, status: "rejected", availability: "rented" });
  await Property.collection.insertOne({
    _id: new mongoose.Types.ObjectId(),
    listingType: "rent",
    price: "invalid",
    status: "pending",
    availability: "available",
  });

  const response = await request(app)
    .get("/api/properties/admin/all?page=1&limit=2")
    .set("Authorization", `Bearer ${createToken(admin)}`)
    .expect(200);

  assert.equal(response.body.properties.length, 2);
  assert.deepEqual({
    totalProperties: response.body.summary.totalProperties,
    totalPropertiesPrice: response.body.summary.totalPropertiesPrice,
    totalSaleProperties: response.body.summary.totalSaleProperties,
    totalSalePrice: response.body.summary.totalSalePrice,
    totalRentProperties: response.body.summary.totalRentProperties,
    totalMonthlyRentPrice: response.body.summary.totalMonthlyRentPrice,
  }, {
    totalProperties: 5,
    totalPropertiesPrice: 277000,
    totalSaleProperties: 2,
    totalSalePrice: 275000,
    totalRentProperties: 3,
    totalMonthlyRentPrice: 2000,
  });
});

test("admin property statistics require Admin authorization and return zero for an empty database", async () => {
  const denied = await request(app)
    .get("/api/properties/admin/all")
    .set("Authorization", `Bearer ${createToken(agent)}`);
  assert.equal(denied.status, 403);

  await Property.deleteMany({});
  const empty = await request(app)
    .get("/api/properties/admin/all")
    .set("Authorization", `Bearer ${createToken(admin)}`)
    .expect(200);
  assert.deepEqual({
    totalProperties: empty.body.summary.totalProperties,
    totalPropertiesPrice: empty.body.summary.totalPropertiesPrice,
    totalSaleProperties: empty.body.summary.totalSaleProperties,
    totalSalePrice: empty.body.summary.totalSalePrice,
    totalRentProperties: empty.body.summary.totalRentProperties,
    totalMonthlyRentPrice: empty.body.summary.totalMonthlyRentPrice,
  }, {
    totalProperties: 0,
    totalPropertiesPrice: 0,
    totalSaleProperties: 0,
    totalSalePrice: 0,
    totalRentProperties: 0,
    totalMonthlyRentPrice: 0,
  });
});

test("prevents agents from moderating properties", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    createToken(agent),
    { status: "approved" },
  );

  assert.equal(response.status, 403);

  const unchanged = await Property.findById(property._id);

  assert.equal(unchanged.status, "pending");
});

test("rejects invalid property IDs", async () => {
  const response = await moderationRequest(
    "invalid-property-id",
    createToken(admin),
    { status: "approved" },
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Invalid property ID.");
});

test("rejects unsupported moderation statuses", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    { status: "published" },
  );

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Invalid moderation status.");
});

test("requires a rejection reason", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    { status: "rejected" },
  );

  assert.equal(response.status, 400);
  assert.match(response.body.message, /5 and 1000 characters/i);
});

test("rejects rejection reasons shorter than five characters", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    {
      status: "rejected",
      rejectionReason: "Bad",
    },
  );

  assert.equal(response.status, 400);
});

test("rejects rejection reasons longer than 1000 characters", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    {
      status: "rejected",
      rejectionReason: "A".repeat(1001),
    },
  );

  assert.equal(response.status, 400);
});

test("rejects a non-string rejection reason", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    {
      status: "rejected",
      rejectionReason: 12345,
    },
  );

  assert.equal(response.status, 400);
});

test("allows an admin to reject a property with a valid reason", async () => {
  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    {
      status: "rejected",
      rejectionReason: "  Property images are unclear.  ",
    },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.property.status, "rejected");
  assert.equal(
    response.body.property.rejectionReason,
    "Property images are unclear.",
  );

  const savedProperty = await Property.findById(property._id);

  assert.equal(savedProperty.status, "rejected");
  assert.equal(
    savedProperty.rejectionReason,
    "Property images are unclear.",
  );
});

test("allows an admin to approve a property", async () => {
  property = await createProperty({
    status: "rejected",
    rejectionReason: "Previous rejection reason.",
  });

  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    { status: "approved" },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.property.status, "approved");
  assert.equal(response.body.property.rejectionReason, "");

  const savedProperty = await Property.findById(property._id);

  assert.equal(savedProperty.status, "approved");
  assert.equal(savedProperty.rejectionReason, "");
});

test("clears the previous rejection reason when returning a property to pending", async () => {
  property = await createProperty({
    status: "rejected",
    rejectionReason: "Previous rejection reason.",
  });

  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    { status: "pending" },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.property.status, "pending");
  assert.equal(response.body.property.rejectionReason, "");
});

test("returns 404 when the property does not exist", async () => {
  const missingPropertyId = new mongoose.Types.ObjectId();

  const response = await moderationRequest(
    missingPropertyId.toString(),
    createToken(admin),
    { status: "approved" },
  );

  assert.equal(response.status, 404);
  assert.equal(response.body.message, "Property not found.");
});

test("admin approval sets property availability to Available", async () => {
  await Property.findByIdAndUpdate(property._id, { availability: "sold" });

  const response = await moderationRequest(
    property._id.toString(),
    createToken(admin),
    {
      status: "approved",
    },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.property.status, "approved");
  assert.equal(response.body.property.availability, "available");

  const savedProperty = await Property.findById(property._id);

  assert.equal(savedProperty.availability, "available");
});
