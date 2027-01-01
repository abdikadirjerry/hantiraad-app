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
const Property = require("../models/Property");
const Inquiry = require("../models/Inquiry");

let mongoServer;
let customer;
let agent;
let anotherAgent;
let admin;
let property;

const createToken = (user) =>
  jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

const createUser = async (overrides = {}) =>
  User.create({
    name: "Inquiry Test User",
    email: `inquiry-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: "test-password-not-used-for-login",
    role: "user",
    isActive: true,
    ...overrides,
  });

const createProperty = async (overrides = {}) =>
  Property.create({
    title: "Inquiry Test Property",
    description: "A property created to test the HantiRaad inquiry system.",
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
    agent: agent._id,
    status: "approved",
    availability: "available",
    ...overrides,
  });

const createInquiry = async (overrides = {}) =>
  Inquiry.create({
    property: property._id,
    user: customer._id,
    agent: agent._id,
    message: "I would like more information about this property.",
    phone: customer.phone,
    ...overrides,
  });

const apiRequest = (method, path, token, body) => {
  let req = request(app)[method](path);

  if (token) {
    req = req.set("Authorization", `Bearer ${token}`);
  }

  if (body !== undefined) {
    req = req.send(body);
  }

  return req;
};

const createInquiryRequest = (token, body) =>
  apiRequest("post", "/api/inquiries", token, body);

before(async () => {
  mongoServer = await MongoMemoryServer.create();

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_inquiry_tests",
  });
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Property.deleteMany({}),
    Inquiry.deleteMany({}),
  ]);

  customer = await createUser();

  agent = await createUser({
    name: "Property Agent",
    role: "agent",
  });

  anotherAgent = await createUser({
    name: "Another Property Agent",
    role: "agent",
  });

  admin = await createUser({
    name: "System Administrator",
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

test("rejects inquiry creation without authentication", async () => {
  const response = await createInquiryRequest(null, {
    propertyId: property._id.toString(),
    message: "I want more information about this property.",
    phone: customer.phone,
  });

  assert.equal(response.status, 401);
});

test("prevents agents from creating customer inquiries", async () => {
  const response = await createInquiryRequest(createToken(agent), {
    propertyId: property._id.toString(),
    message: "I want more information about this property.",
    phone: agent.phone,
  });

  assert.equal(response.status, 403);
  assert.equal(await Inquiry.countDocuments(), 0);
});

test("rejects an invalid property ID", async () => {
  const response = await createInquiryRequest(createToken(customer), {
    propertyId: "invalid-id",
    message: "I want more information about this property.",
    phone: customer.phone,
  });

  assert.equal(response.status, 400);
});

test("returns 404 when the property does not exist", async () => {
  const response = await createInquiryRequest(createToken(customer), {
    propertyId: new mongoose.Types.ObjectId().toString(),
    message: "I want more information about this property.",
    phone: customer.phone,
  });

  assert.equal(response.status, 404);
});

test("rejects inquiries for pending properties", async () => {
  property = await createProperty({ status: "pending" });

  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "I want more information about this property.",
    phone: customer.phone,
  });

  assert.equal(response.status, 400);
  assert.equal(await Inquiry.countDocuments(), 0);
});

test("rejects inquiries for rejected properties", async () => {
  property = await createProperty({ status: "rejected" });

  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "I want more information about this property.",
    phone: customer.phone,
  });

  assert.equal(response.status, 400);
});

test("rejects inquiries for unavailable properties", async () => {
  property = await createProperty({ availability: "sold" });

  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "I want more information about this property.",
    phone: customer.phone,
  });

  assert.equal(response.status, 400);
});

test("rejects messages shorter than 10 characters", async () => {
  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "Too short",
    phone: customer.phone,
  });

  assert.equal(response.status, 400);
});

test("rejects messages longer than 1000 characters", async () => {
  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "A".repeat(1001),
    phone: customer.phone,
  });

  assert.equal(response.status, 400);
});

test("rejects invalid phone numbers", async () => {
  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "I want more information about this property.",
    phone: "abc",
  });

  assert.equal(response.status, 400);
});

test("creates an inquiry using trusted database relationships", async () => {
  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "  I would like to arrange a property viewing.  ",
    phone: "+252 61 000 0000",
    user: new mongoose.Types.ObjectId().toString(),
    agent: anotherAgent._id.toString(),
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.inquiry.user, customer._id.toString());
  assert.equal(response.body.inquiry.agent, agent._id.toString());
  assert.equal(response.body.inquiry.property, property._id.toString());
  assert.equal(
    response.body.inquiry.message,
    "I would like to arrange a property viewing.",
  );
  assert.equal(response.body.inquiry.status, "pending");

  const savedInquiry = await Inquiry.findById(response.body.inquiry._id);

  assert.equal(savedInquiry.user.toString(), customer._id.toString());
  assert.equal(savedInquiry.agent.toString(), agent._id.toString());
});

test("uses the customer's account phone when no phone is submitted", async () => {
  const response = await createInquiryRequest(createToken(customer), {
    propertyId: property._id.toString(),
    message: "I would like to arrange a property viewing.",
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.inquiry.phone, customer.phone);
});

test("customer can only view their own inquiries", async () => {
  const anotherCustomer = await createUser({
    name: "Another Customer",
  });

  await createInquiry();

  await createInquiry({
    user: anotherCustomer._id,
  });

  const response = await apiRequest(
    "get",
    "/api/inquiries/my-inquiries",
    createToken(customer),
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0].user, customer._id.toString());
  assert.equal(
    response.body[0].message,
    "I would like more information about this property.",
  );
});

test("agent can only view their own inquiries", async () => {
  const anotherProperty = await createProperty({
    agent: anotherAgent._id,
    title: "Another Agent Property",
  });

  await createInquiry();

  await createInquiry({
    property: anotherProperty._id,
    agent: anotherAgent._id,
  });

  const response = await apiRequest(
    "get",
    "/api/inquiries/agent",
    createToken(agent),
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.inquiries.length, 1);
  assert.equal(response.body.pagination.total, 1);
  assert.equal(response.body.inquiries[0].agent._id, agent._id.toString());
  assert.equal(response.body.inquiries[0].property.title, property.title);
});

test("admin can view inquiries from all agents", async () => {
  const anotherProperty = await createProperty({
    agent: anotherAgent._id,
    title: "Another Agent Property",
  });

  await createInquiry();

  await createInquiry({
    property: anotherProperty._id,
    agent: anotherAgent._id,
  });

  const response = await apiRequest(
    "get",
    "/api/inquiries/agent",
    createToken(admin),
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.inquiries.length, 2);
  assert.equal(response.body.pagination.total, 2);
});

test("inquiry listing paginates filtered results while keeping agent scope", async () => {
  const anotherProperty = await createProperty({ agent: anotherAgent._id });
  await createInquiry({ status: "pending" });
  await createInquiry({ property: anotherProperty._id, agent: anotherAgent._id, status: "closed" });
  const response = await apiRequest("get", "/api/inquiries/agent?page=1&limit=1&status=pending", createToken(agent));
  assert.equal(response.status, 200);
  assert.equal(response.body.inquiries.length, 1);
  assert.equal(response.body.pagination.total, 1);
  assert.equal(response.body.inquiries[0].agent._id, agent._id.toString());
});

test("rejects inquiry status updates without authentication", async () => {
  const inquiry = await createInquiry();

  const response = await apiRequest(
    "patch",
    `/api/inquiries/${inquiry._id}/status`,
    null,
    { status: "contacted" },
  );

  assert.equal(response.status, 401);
});

test("rejects invalid inquiry IDs", async () => {
  const response = await apiRequest(
    "patch",
    "/api/inquiries/invalid-id/status",
    createToken(agent),
    { status: "contacted" },
  );

  assert.equal(response.status, 400);
});

test("rejects unsupported inquiry statuses", async () => {
  const inquiry = await createInquiry();

  const response = await apiRequest(
    "patch",
    `/api/inquiries/${inquiry._id}/status`,
    createToken(agent),
    { status: "approved" },
  );

  assert.equal(response.status, 400);
});

test("prevents another agent from updating an inquiry", async () => {
  const inquiry = await createInquiry();

  const response = await apiRequest(
    "patch",
    `/api/inquiries/${inquiry._id}/status`,
    createToken(anotherAgent),
    { status: "contacted" },
  );

  assert.equal(response.status, 403);

  const unchanged = await Inquiry.findById(inquiry._id);
  assert.equal(unchanged.status, "pending");
});

test("allows the owning agent to mark an inquiry as contacted", async () => {
  const inquiry = await createInquiry();

  const response = await apiRequest(
    "patch",
    `/api/inquiries/${inquiry._id}/status`,
    createToken(agent),
    { status: "contacted" },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.inquiry.status, "contacted");
});

test("allows an admin to close an inquiry", async () => {
  const inquiry = await createInquiry();

  const response = await apiRequest(
    "patch",
    `/api/inquiries/${inquiry._id}/status`,
    createToken(admin),
    { status: "closed" },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.inquiry.status, "closed");
});

test("does not allow a closed inquiry to be reopened", async () => {
  const inquiry = await createInquiry({ status: "closed" });

  const response = await apiRequest(
    "patch",
    `/api/inquiries/${inquiry._id}/status`,
    createToken(agent),
    { status: "contacted" },
  );

  assert.equal(response.status, 400);
});
