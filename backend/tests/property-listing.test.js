const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");
const Property = require("../models/Property");

let mongoServer;
let agent;

const createUser = () =>
  User.create({
    name: "Public Listing Agent",
    email: `agent-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: "test-password-not-used-for-login",
    role: "agent",
    isActive: true,
  });

const createProperty = (overrides = {}) =>
  Property.create({
    title: "Modern Family House",
    description:
      "A comfortable family property with spacious rooms and excellent location.",
    price: 85000,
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
    imagePublicIds: ["hantiraad_properties/property"],
    agent: agent._id,
    status: "approved",
    availability: "available",
    ...overrides,
  });

const getListings = (query = "") =>
  request(app).get(`/api/properties${query}`);

before(async () => {
  mongoServer = await MongoMemoryServer.create();

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_property_listing_tests",
  });
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Property.deleteMany({})]);
  agent = await createUser();
});

after(async () => {
  await mongoose.disconnect();

  if (mongoServer) {
    await mongoServer.stop();
  }
});

test("returns only approved and available properties", async () => {
  const visible = await createProperty({
    title: "Available House",
  });

  await createProperty({
    title: "Pending House",
    status: "pending",
  });

  await createProperty({
    title: "Rejected House",
    status: "rejected",
  });

  await createProperty({
    title: "Sold House",
    availability: "sold",
  });

  await createProperty({
    title: "Rented House",
    listingType: "rent",
    availability: "rented",
  });

  const response = await getListings();

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0]._id, visible._id.toString());
});

test("legacy archive metadata does not hide an otherwise public listing", async () => {
  const property = await createProperty();
  await Property.collection.updateOne({ _id: property._id }, { $set: { archivedAt: new Date("2025-01-01") } });
  const response = await getListings();
  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0]._id, property._id.toString());
});

test("searches properties by title", async () => {
  await createProperty({ title: "Luxury Villa in Hargeisa" });
  await createProperty({ title: "Family Apartment" });

  const response = await getListings("?keyword=Luxury");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.match(response.body[0].title, /Luxury/);
});

test("searches properties by description", async () => {
  await createProperty({
    description:
      "A beautiful property located close to the university and shops.",
  });

  await createProperty({
    title: "Another Property",
  });

  const response = await getListings("?keyword=university");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
});

test("searches properties by landmark", async () => {
  await createProperty({
    location: {
      district: "Hodan",
      landmark: "Near Central Market",
    },
  });

  const response = await getListings("?keyword=Central");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
});

test("filters properties by district without case sensitivity", async () => {
  await createProperty({
    location: { district: "Hodan", landmark: "" },
  });

  await createProperty({
    location: { district: "Karaan", landmark: "" },
  });

  const response = await getListings("?district=hodan");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0].location.district, "Hodan");
});

test("filters properties by category", async () => {
  await createProperty({ propertyCategory: "house" });
  await createProperty({
    title: "Apartment Listing",
    propertyCategory: "apartment",
  });

  const response = await getListings("?propertyCategory=apartment");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0].propertyCategory, "apartment");
});

test("filters properties by transaction type", async () => {
  await createProperty({ listingType: "sale" });
  await createProperty({
    title: "Rental House",
    listingType: "rent",
  });

  const response = await getListings("?listingType=rent");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0].listingType, "rent");
});

test("filters properties by minimum and maximum price", async () => {
  await createProperty({ price: 30000 });
  await createProperty({
    title: "Mid Price House",
    price: 60000,
  });
  await createProperty({
    title: "Expensive House",
    price: 120000,
  });

  const response = await getListings("?minPrice=40000&maxPrice=90000");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0].price, 60000);
});

test("rejects a minimum price greater than maximum price", async () => {
  const response = await getListings("?minPrice=90000&maxPrice=10000");

  assert.equal(response.status, 400);
  assert.match(response.body.message, /cannot exceed/);
});

test("rejects invalid category filters", async () => {
  const response = await getListings("?propertyCategory=office");

  assert.equal(response.status, 400);
});

test("rejects invalid transaction filters", async () => {
  const response = await getListings("?listingType=lease");

  assert.equal(response.status, 400);
});

test("rejects invalid sorting options", async () => {
  const response = await getListings("?sort=random");

  assert.equal(response.status, 400);
});

test("rejects invalid pagination values", async () => {
  const response = await getListings("?page=0&limit=12");

  assert.equal(response.status, 400);
});

test("rejects a page size greater than 50", async () => {
  const response = await getListings("?limit=51");

  assert.equal(response.status, 400);
});

test("rejects invalid search keywords", async () => {
  const response = await getListings(`?keyword=${"a".repeat(101)}`);

  assert.equal(response.status, 400);
});

test("sorts properties from lowest to highest price", async () => {
  await createProperty({ price: 90000 });
  await createProperty({ title: "Affordable House", price: 30000 });
  await createProperty({ title: "Mid Price House", price: 60000 });

  const response = await getListings("?sort=price-low");

  assert.equal(response.status, 200);
  assert.deepEqual(
    response.body.map((property) => property.price),
    [30000, 60000, 90000],
  );
});

test("sorts properties from highest to lowest price", async () => {
  await createProperty({ price: 30000 });
  await createProperty({ title: "Expensive House", price: 90000 });
  await createProperty({ title: "Mid Price House", price: 60000 });

  const response = await getListings("?sort=price-high");

  assert.equal(response.status, 200);
  assert.deepEqual(
    response.body.map((property) => property.price),
    [90000, 60000, 30000],
  );
});

test("returns pagination headers and the requested page", async () => {
  await createProperty({ price: 30000 });
  await createProperty({ title: "Second House", price: 40000 });
  await createProperty({ title: "Third House", price: 50000 });

  const response = await getListings("?page=2&limit=2");

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.headers["x-total-count"], "3");
  assert.equal(response.headers["x-current-page"], "2");
  assert.equal(response.headers["x-total-pages"], "2");
});

test("does not expose internal image IDs or rejection reasons", async () => {
  await createProperty({
    rejectionReason: "Internal moderation information",
  });

  const response = await getListings();

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(
    Object.hasOwn(response.body[0], "imagePublicIds"),
    false,
  );
  assert.equal(
    Object.hasOwn(response.body[0], "rejectionReason"),
    false,
  );
  assert.equal(Object.hasOwn(response.body[0], "__v"), false);
});

test("populates public agent contact information", async () => {
  await createProperty();

  const response = await getListings();

  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(response.body[0].agent.name, "Public Listing Agent");
  assert.equal(response.body[0].agent.email, agent.email);
  assert.equal(response.body[0].agent.phone, agent.phone);
});
