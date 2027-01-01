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

let mongoServer;
let customer;
let anotherCustomer;
let agent;
let admin;
let property;

const createToken = (user) =>
  jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

const createUser = async (overrides = {}) =>
  User.create({
    name: "Favorites Test User",
    email: `favorites-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: "test-password-not-used-for-login",
    role: "user",
    isActive: true,
    ...overrides,
  });

const createProperty = async (overrides = {}) =>
  Property.create({
    title: "Favorites Test Property",
    description: "A property created to test the HantiRaad favorites system.",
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

const apiRequest = (method, path, token) => {
  let req = request(app)[method](path);

  if (token) {
    req = req.set("Authorization", `Bearer ${token}`);
  }

  return req;
};

const favoritesRequest = (method, path, token) =>
  apiRequest(method, `/api/favorites${path}`, token);

before(async () => {
  mongoServer = await MongoMemoryServer.create();

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_favorites_tests",
  });
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Property.deleteMany({})]);

  customer = await createUser();

  anotherCustomer = await createUser({
    name: "Another Customer",
  });

  agent = await createUser({
    name: "Property Agent",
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

test("rejects favorites requests without authentication", async () => {
  const response = await favoritesRequest("get", "", null);

  assert.equal(response.status, 401);
});

test("prevents agents from accessing customer favorites", async () => {
  const response = await favoritesRequest("get", "", createToken(agent));

  assert.equal(response.status, 403);
});

test("prevents admins from accessing customer favorites", async () => {
  const response = await favoritesRequest("get", "", createToken(admin));

  assert.equal(response.status, 403);
});

test("returns an empty favorites list for a new customer", async () => {
  const response = await favoritesRequest("get", "", createToken(customer));

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.count, 0);
  assert.deepEqual(response.body.favorites, []);
});

test("rejects adding a favorite with an invalid property ID", async () => {
  const response = await favoritesRequest(
    "post",
    "/invalid-id",
    createToken(customer),
  );

  assert.equal(response.status, 400);
});

test("returns 404 when adding a property that does not exist", async () => {
  const missingPropertyId = new mongoose.Types.ObjectId().toString();

  const response = await favoritesRequest(
    "post",
    `/${missingPropertyId}`,
    createToken(customer),
  );

  assert.equal(response.status, 404);
});

test("rejects adding a pending property", async () => {
  const pendingProperty = await createProperty({
    status: "pending",
  });

  const response = await favoritesRequest(
    "post",
    `/${pendingProperty._id}`,
    createToken(customer),
  );

  assert.equal(response.status, 400);

  const savedUser = await User.findById(customer._id);
  assert.equal(savedUser.favorites.length, 0);
});

test("rejects adding a rejected property", async () => {
  const rejectedProperty = await createProperty({
    status: "rejected",
  });

  const response = await favoritesRequest(
    "post",
    `/${rejectedProperty._id}`,
    createToken(customer),
  );

  assert.equal(response.status, 400);
});

test("rejects adding a sold property", async () => {
  const soldProperty = await createProperty({
    availability: "sold",
  });

  const response = await favoritesRequest(
    "post",
    `/${soldProperty._id}`,
    createToken(customer),
  );

  assert.equal(response.status, 400);
});

test("rejects adding a rented property", async () => {
  const rentedProperty = await createProperty({
    listingType: "rent",
    availability: "rented",
  });

  const response = await favoritesRequest(
    "post",
    `/${rentedProperty._id}`,
    createToken(customer),
  );

  assert.equal(response.status, 400);
});

test("allows a customer to add an approved available property", async () => {
  const response = await favoritesRequest(
    "post",
    `/${property._id}`,
    createToken(customer),
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.alreadySaved, false);
  assert.equal(response.body.propertyId, property._id.toString());

  const savedUser = await User.findById(customer._id);

  assert.equal(savedUser.favorites.length, 1);
  assert.equal(savedUser.favorites[0].toString(), property._id.toString());
});

test("prevents duplicate favorites", async () => {
  await favoritesRequest("post", `/${property._id}`, createToken(customer));

  const response = await favoritesRequest(
    "post",
    `/${property._id}`,
    createToken(customer),
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.alreadySaved, true);

  const savedUser = await User.findById(customer._id);

  assert.equal(savedUser.favorites.length, 1);
});

test("returns only the authenticated customer's favorites", async () => {
  const anotherProperty = await createProperty({
    title: "Another Customer Property",
  });

  await User.findByIdAndUpdate(customer._id, {
    $addToSet: { favorites: property._id },
  });

  await User.findByIdAndUpdate(anotherCustomer._id, {
    $addToSet: { favorites: anotherProperty._id },
  });

  const response = await favoritesRequest("get", "", createToken(customer));

  assert.equal(response.status, 200);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.favorites[0]._id, property._id.toString());
  assert.equal(response.body.favorites[0].title, property.title);
});

test("includes properties that become unavailable after being saved", async () => {
  await User.findByIdAndUpdate(customer._id, {
    $addToSet: { favorites: property._id },
  });

  await Property.findByIdAndUpdate(property._id, {
    availability: "sold",
  });

  const response = await favoritesRequest("get", "", createToken(customer));

  assert.equal(response.status, 200);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.favorites[0].availability, "sold");
});

test("does not expose internal property image IDs or rejection reasons", async () => {
  await User.findByIdAndUpdate(customer._id, {
    $addToSet: { favorites: property._id },
  });

  const response = await favoritesRequest("get", "", createToken(customer));

  assert.equal(response.status, 200);

  const savedProperty = response.body.favorites[0];

  assert.equal(Object.hasOwn(savedProperty, "imagePublicIds"), false);

  assert.equal(Object.hasOwn(savedProperty, "rejectionReason"), false);
});

test("rejects removing a favorite with an invalid property ID", async () => {
  const response = await favoritesRequest(
    "delete",
    "/invalid-id",
    createToken(customer),
  );

  assert.equal(response.status, 400);
});

test("allows a customer to remove their own favorite", async () => {
  await User.findByIdAndUpdate(customer._id, {
    $addToSet: { favorites: property._id },
  });

  const response = await favoritesRequest(
    "delete",
    `/${property._id}`,
    createToken(customer),
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);

  const savedUser = await User.findById(customer._id);

  assert.equal(savedUser.favorites.length, 0);
});

test("does not remove another customer's favorites", async () => {
  await User.findByIdAndUpdate(anotherCustomer._id, {
    $addToSet: { favorites: property._id },
  });

  await favoritesRequest("delete", `/${property._id}`, createToken(customer));

  const otherUser = await User.findById(anotherCustomer._id);

  assert.equal(otherUser.favorites.length, 1);
});

test("allows removing a reference to a deleted property", async () => {
  const deletedPropertyId = new mongoose.Types.ObjectId();

  await User.findByIdAndUpdate(customer._id, {
    $addToSet: { favorites: deletedPropertyId },
  });

  const response = await favoritesRequest(
    "delete",
    `/${deletedPropertyId}`,
    createToken(customer),
  );

  assert.equal(response.status, 200);

  const savedUser = await User.findById(customer._id);

  assert.equal(savedUser.favorites.length, 0);
});

test("hides pending and rejected properties from customer favorites", async () => {
  const pendingProperty = await createProperty({
    title: "Pending Property",
    status: "pending",
  });

  const rejectedProperty = await createProperty({
    title: "Rejected Property",
    status: "rejected",
  });

  const approvedProperty = await createProperty({
    title: "Approved Property",
  });

  await User.findByIdAndUpdate(customer._id, {
    $addToSet: {
      favorites: {
        $each: [
          pendingProperty._id,
          rejectedProperty._id,
          approvedProperty._id,
        ],
      },
    },
  });

  const response = await favoritesRequest("get", "", createToken(customer));

  assert.equal(response.status, 200);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.favorites.length, 1);
  assert.equal(response.body.favorites[0]._id, approvedProperty._id.toString());

  // Hidden properties remain saved in the database.
  const savedUser = await User.findById(customer._id);

  assert.equal(savedUser.favorites.length, 3);
});

test("keeps sold and rented approved properties in customer favorites", async () => {
  const soldProperty = await createProperty({
    title: "Sold Property",
    availability: "sold",
  });

  const rentedProperty = await createProperty({
    title: "Rented Property",
    listingType: "rent",
    availability: "rented",
  });

  await User.findByIdAndUpdate(customer._id, {
    $addToSet: {
      favorites: {
        $each: [soldProperty._id, rentedProperty._id],
      },
    },
  });

  const response = await favoritesRequest("get", "", createToken(customer));

  assert.equal(response.status, 200);
  assert.equal(response.body.count, 2);

  const availabilityValues = response.body.favorites
    .map((item) => item.availability)
    .sort();

  assert.deepEqual(availabilityValues, ["rented", "sold"]);
});
