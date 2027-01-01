const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { Writable } = require("node:stream");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const CloudinaryCleanup = require("../models/CloudinaryCleanup");
const {
  claimCleanupJob,
  processCleanupJob,
} = require("../services/cloudinaryCleanupWorker");

// Use an isolated test secret before loading the Express application.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");
const Property = require("../models/Property");
const AgentAccount = require("../models/AgentAccount");
const { cloudinary } = require("../config/cloudinary");

let mongoServer;
let agent;
let anotherAgent;
let admin;
let property;

let uploadCount = 0;
let deletedPublicIds = [];
let failUploadNumber = null;
let deleteShouldFail = false;

let failedPublicIds = new Set();

const createToken = (user) =>
  jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

const createUser = async (overrides = {}) => {
  return User.create({
    name: "Test Agent",
    email: `agent-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: "test-password-not-used-for-login",
    role: "agent",
    isActive: true,
    ...overrides,
  });
};

const createProperty = async (overrides = {}) => {
  return Property.create({
    title: "Modern Family House",
    description:
      "A comfortable family property with spacious rooms and a good location.",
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
    images: ["https://example.com/first.jpg", "https://example.com/second.jpg"],
    imagePublicIds: [
      "hantiraad_properties/first",
      "hantiraad_properties/second",
    ],
    agent: agent._id,
    status: "approved",
    availability: "available",
    ...overrides,
  });
};

const validFields = (overrides = {}) => ({
  title: "Updated Modern Family House",
  description:
    "An updated comfortable family property with spacious rooms and excellent location.",
  price: "95000",
  listingType: "sale",
  propertyCategory: "house",
  location: JSON.stringify({
    district: "Hodan",
    landmark: "Near the main road",
  }),
  specifications: JSON.stringify({
    bedrooms: 4,
    bathrooms: 3,
    areaSize: "200 sqm",
  }),
  ...overrides,
});

const editRequest = (propertyId, token, fields = {}) => {
  let req = request(app).put(`/api/properties/${propertyId}`);

  if (token) {
    req = req.set("Authorization", `Bearer ${token}`);
  }

  for (const [key, value] of Object.entries(validFields(fields))) {
    if (value !== undefined) req = req.field(key, value);
  }

  return req;
};

// Mock Cloudinary upload_stream.
cloudinary.uploader.upload_stream = (options, callback) => {
  const currentUpload = ++uploadCount;

  return new Writable({
    write(chunk, encoding, done) {
      done();
    },

    final(done) {
      done();

      if (currentUpload === failUploadNumber) {
        callback(new Error("Simulated Cloudinary upload failure"));
        return;
      }

      callback(null, {
        secure_url: `https://example.com/upload-${currentUpload}.jpg`,
        public_id: `hantiraad_properties/upload-${currentUpload}`,
      });
    },
  });
};

// Mock Cloudinary destroy.
cloudinary.uploader.destroy = async (publicId) => {
  deletedPublicIds.push(publicId);

  if (deleteShouldFail || failedPublicIds.has(publicId)) {
    return { result: "error" };
  }

  return { result: "ok" };
};

before(async () => {
  mongoServer = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });

  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_property_edit_tests",
  });
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Property.deleteMany({}),
    CloudinaryCleanup.deleteMany({}),
    AgentAccount.deleteMany({}),
  ]);
  await mongoose.connection.collection("propertytransactions").deleteMany({});

  uploadCount = 0;
  deletedPublicIds = [];
  failUploadNumber = null;
  deleteShouldFail = false;
  failedPublicIds = new Set();

  agent = await createUser();

  anotherAgent = await createUser({
    name: "Another Agent",
    role: "agent",
  });

  admin = await createUser({
    name: "Test Administrator",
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

test("rejects property editing without authentication", async () => {
  const response = await editRequest(property._id.toString(), null);

  assert.equal(response.status, 401);
  assert.equal(
    response.body.message,
    "Authentication required. Please log in.",
  );
});

test("prevents another agent from editing the property", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(anotherAgent),
  );

  assert.equal(response.status, 403);
  assert.equal(
    response.body.message,
    "You cannot edit another user's property.",
  );

  const unchanged = await Property.findById(property._id);

  assert.equal(unchanged.title, "Modern Family House");
  assert.equal(unchanged.status, "approved");
});

test("authorizes ownership before Multer processes uploaded files", async () => {
  // Attach an invalid MIME file that Multer would reject with 400 if it ran first.
  const nonOwnerResponse = await editRequest(
    property._id.toString(),
    createToken(anotherAgent),
  ).attach("images", Buffer.from("not an image"), {
    filename: "evil.txt",
    contentType: "text/plain",
  });

  assert.equal(nonOwnerResponse.status, 403);
  assert.equal(
    nonOwnerResponse.body.message,
    "You cannot edit another user's property.",
  );
  assert.equal(uploadCount, 0);

  const missingPropertyResponse = await editRequest(
    new mongoose.Types.ObjectId().toString(),
    createToken(agent),
  ).attach("images", Buffer.from("not an image"), {
    filename: "evil.txt",
    contentType: "text/plain",
  });

  assert.equal(missingPropertyResponse.status, 404);
  assert.equal(missingPropertyResponse.body.message, "Property not found.");

  const invalidIdResponse = await editRequest(
    "not-a-valid-id",
    createToken(agent),
  ).attach("images", Buffer.from("not an image"), {
    filename: "evil.txt",
    contentType: "text/plain",
  });

  assert.equal(invalidIdResponse.status, 400);
  assert.equal(invalidIdResponse.body.message, "Invalid property ID.");
});

test("allows the owner to retain one image and queues the removed image", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
    },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.property.title, "Updated Modern Family House");

  assert.deepEqual(response.body.property.images, [
    "https://example.com/first.jpg",
  ]);

  assert.deepEqual(response.body.property.imagePublicIds, [
    "hantiraad_properties/first",
  ]);

  assert.equal(response.body.property.status, "pending");
  assert.equal(response.body.property.availability, "available");

  assert.equal(response.body.cloudinaryCleanup, "queued");
  assert.ok(response.body.cleanupJobId);
  assert.equal(response.body.cleanupFailures, undefined);

  // The route must queue cleanup instead of deleting immediately.
  assert.deepEqual(deletedPublicIds, []);

  const cleanupJob = await CloudinaryCleanup.findById(
    response.body.cleanupJobId,
  );

  assert.ok(cleanupJob);
  assert.equal(cleanupJob.propertyId.toString(), property._id.toString());
  assert.equal(cleanupJob.deleteOnlyIfPropertyMissing, false);

  assert.deepEqual(cleanupJob.publicIds, ["hantiraad_properties/second"]);
});

test("updates and returns saved coordinates for the authorized owner", async () => {
  const response = await editRequest(property._id.toString(), createToken(agent), {
    location: JSON.stringify({ district: "Hodan", landmark: "Near the main road", coordinates: { latitude: 90, longitude: -180 } }),
    keepImagePublicIds: JSON.stringify(property.imagePublicIds),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.property.location.coordinates, { latitude: 90, longitude: -180 });
  const saved = await Property.findById(property._id);
  assert.equal(saved.location.coordinates.latitude, 90);
  assert.equal(saved.location.coordinates.longitude, -180);
});

test("rejects partial coordinates on edit", async () => {
  const response = await editRequest(property._id.toString(), createToken(agent), {
    location: JSON.stringify({ district: "Hodan", landmark: "Near the main road", coordinates: { latitude: 2 } }),
    keepImagePublicIds: JSON.stringify(property.imagePublicIds),
  });
  assert.equal(response.status, 400);
  assert.match(response.body.message, /Latitude and longitude/);
});

test("preserves coordinate ownership authorization on edit", async () => {
  const response = await editRequest(property._id.toString(), createToken(anotherAgent), {
    location: JSON.stringify({ district: "Hodan", landmark: "", coordinates: { latitude: 1, longitude: 2 } }),
  });
  assert.equal(response.status, 403);
});

test("historical archive metadata no longer blocks ordinary property editing", async () => {
  await Property.collection.updateOne({ _id: property._id }, { $set: { archivedAt: new Date("2025-01-01") } });
  const response = await editRequest(property._id.toString(), createToken(agent), {
    title: "Edited historical property",
    keepImagePublicIds: JSON.stringify(property.imagePublicIds),
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.property.title, "Edited historical property");
  assert.ok((await Property.collection.findOne({ _id: property._id })).archivedAt);
});

test("uploads a new image, retains the selected image, and queues the removed image", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
    },
  ).attach("images", Buffer.from([0xff, 0xd8, 0xff, 0x00]), {
    filename: "new-property.jpg",
    contentType: "image/jpeg",
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.property.images.length, 2);
  assert.equal(response.body.property.imagePublicIds.length, 2);

  assert.equal(
    response.body.property.images[0],
    "https://example.com/first.jpg",
  );

  assert.equal(
    response.body.property.images[1],
    "https://example.com/upload-1.jpg",
  );

  assert.equal(
    response.body.property.imagePublicIds[1],
    "hantiraad_properties/upload-1",
  );

  assert.equal(uploadCount, 1);
  assert.equal(response.body.cloudinaryCleanup, "queued");
  assert.ok(response.body.cleanupJobId);

  assert.deepEqual(deletedPublicIds, []);

  const cleanupJob = await CloudinaryCleanup.findById(
    response.body.cleanupJobId,
  );

  assert.ok(cleanupJob);
  assert.equal(cleanupJob.deleteOnlyIfPropertyMissing, false);

  assert.deepEqual(cleanupJob.publicIds, ["hantiraad_properties/second"]);
});

test("preserves legacy images without Cloudinary public IDs", async () => {
  property = await createProperty({
    images: [
      "https://legacy.example.com/old-one.jpg",
      "https://example.com/second.jpg",
    ],
    imagePublicIds: ["hantiraad_properties/second"],
  });

  // This is an inconsistent mapping, so the route must reject it.
  const mismatchResponse = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/second"]),
    },
  );

  assert.equal(mismatchResponse.status, 409);

  // A completely legacy property has no public ID mapping.
  property.images = [
    "https://legacy.example.com/old-one.jpg",
    "https://legacy.example.com/old-two.jpg",
  ];
  property.imagePublicIds = [];
  await property.save();

  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify([]),
    },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.property.images, [
    "https://legacy.example.com/old-one.jpg",
    "https://legacy.example.com/old-two.jpg",
  ]);

  assert.equal(response.body.property.imagePublicIds.length, 2);
  assert.equal(response.body.property.imagePublicIds[0], null);
  assert.equal(response.body.property.imagePublicIds[1], null);
});

test("rejects an invalid image signature", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
    },
  ).attach("images", Buffer.from("this is not a real image"), {
    filename: "fake.jpg",
    contentType: "image/jpeg",
  });

  assert.equal(response.status, 400);
  assert.match(response.body.message, /valid JPEG, PNG or WebP/i);
  assert.equal(uploadCount, 0);
});

test("rejects duplicate retained image IDs", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify([
        "hantiraad_properties/first",
        "hantiraad_properties/first",
      ]),
    },
  );

  assert.equal(response.status, 400);
  assert.match(response.body.message, /Duplicate image identifiers/i);
});

test("rejects an image ID that does not belong to the property", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify(["someone-elses-image"]),
    },
  );

  assert.equal(response.status, 400);
  assert.match(response.body.message, /do not belong to this property/i);
});

test("rejects editing when no images remain", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify([]),
    },
  );

  assert.equal(response.status, 400);
  assert.match(response.body.message, /at least one image/i);
});

test("rejects land properties listed for rent", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      propertyCategory: "land",
      listingType: "rent",
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
    },
  );

  assert.equal(response.status, 400);
  assert.equal(uploadCount, 0);
});

test("requires House and Apartment room counts on edit", async () => {
  for (const propertyCategory of ["house", "apartment"]) {
    for (const [field, otherField] of [["bedrooms", "bathrooms"], ["bathrooms", "bedrooms"]]) {
      const response = await editRequest(property._id.toString(), createToken(agent), {
        propertyCategory,
        specifications: JSON.stringify({ [otherField]: 2, areaSize: "180 sqm" }),
        keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
      });
      assert.equal(response.status, 400);
      assert.ok(response.body.fieldErrors.some((item) => item.field === field));
      assert.equal(uploadCount, 0);
    }
  }
});

test("changing a House to Land does not require room values and normalizes them to zero", async () => {
  const response = await editRequest(property._id.toString(), createToken(agent), {
    propertyCategory: "land",
    listingType: "sale",
    specifications: JSON.stringify({ areaSize: "20m x 20m" }),
    keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.property.propertyCategory, "land");
  assert.equal(response.body.property.specifications.bedrooms, 0);
  assert.equal(response.body.property.specifications.bathrooms, 0);
});

test("changing Land to House requires room values; omitted category uses the stored effective category", async () => {
  property.propertyCategory = "land";
  property.listingType = "sale";
  property.specifications = { areaSize: "20m x 20m" };
  await property.save();

  const toHouse = await editRequest(property._id.toString(), createToken(agent), {
    propertyCategory: "house",
    specifications: JSON.stringify({ areaSize: "180 sqm" }),
    keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
  });
  assert.equal(toHouse.status, 400);
  assert.ok(toHouse.body.fieldErrors.some((item) => item.field === "bedrooms"));

  const omittedCategory = await editRequest(property._id.toString(), createToken(agent), {
    propertyCategory: undefined,
    listingType: "sale",
    specifications: JSON.stringify({ areaSize: "20m x 20m" }),
    keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
  });
  assert.equal(omittedCategory.status, 200);
  assert.equal(omittedCategory.body.property.propertyCategory, "land");
});

test("legacy House records remain readable and require supplied room counts when edited", async () => {
  await Property.collection.updateOne(
    { _id: property._id },
    { $unset: { "specifications.bedrooms": "", "specifications.bathrooms": "" } },
  );
  const readable = await request(app)
    .get(`/api/properties/${property._id}`);
  assert.equal(readable.status, 200);

  const missingCounts = await editRequest(property._id.toString(), createToken(agent), {
    specifications: JSON.stringify({ areaSize: "200 sqm" }),
    keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
  });
  assert.equal(missingCounts.status, 400);
  assert.ok(missingCounts.body.fieldErrors.some((item) => item.field === "bedrooms"));

  const withCounts = await editRequest(property._id.toString(), createToken(agent), {
    specifications: JSON.stringify({ bedrooms: 3, bathrooms: 2, areaSize: "200 sqm" }),
    keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
  });
  assert.equal(withCounts.status, 200);
});

test("rejects Land edits with blank area and returns field error metadata", async () => {
  const response = await editRequest(property._id.toString(), createToken(agent), {
    propertyCategory: "land",
    listingType: "sale",
    specifications: JSON.stringify({ bedrooms: 2, bathrooms: 1, areaSize: "  " }),
    keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
  });
  assert.equal(response.status, 400);
  assert.ok(response.body.fieldErrors.some((item) => item.field === "areaSize" && item.code === "AREA_SIZE_REQUIRED"));
});

test("resets availability when an edit changes to an incompatible listing type", async () => {
  property.availability = "sold";
  await property.save();

  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      listingType: "rent",
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
    },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.property.listingType, "rent");
  assert.equal(response.body.property.availability, "available");
  assert.equal(response.body.property.status, "pending");
});

test("rejects malformed retained image JSON", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: "not-json",
    },
  );

  assert.equal(response.status, 400);
  assert.match(response.body.message, /valid JSON array/i);
});

test("queues successfully uploaded files if another upload fails", async () => {
  // First upload succeeds; second upload fails.
  failUploadNumber = 2;

  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
    },
  )
    .attach("images", Buffer.from([0xff, 0xd8, 0xff, 0x00]), {
      filename: "first.jpg",
      contentType: "image/jpeg",
    })
    .attach("images", Buffer.from([0xff, 0xd8, 0xff, 0x01]), {
      filename: "second.jpg",
      contentType: "image/jpeg",
    });

  assert.equal(response.status, 502);
  assert.equal(uploadCount, 2);

  const unchanged = await Property.findById(property._id);

  assert.equal(unchanged.title, "Modern Family House");
  assert.equal(unchanged.status, "approved");

  // No direct Cloudinary deletion should happen.
  assert.deepEqual(deletedPublicIds, []);

  // The successfully uploaded image must be stored in the cleanup queue.
  const cleanupJob = await CloudinaryCleanup.findOne({
    publicIds: "hantiraad_properties/upload-1",
  });

  assert.ok(cleanupJob);
  assert.equal(cleanupJob.deleteOnlyIfPropertyMissing, false);

  assert.deepEqual(cleanupJob.publicIds, ["hantiraad_properties/upload-1"]);

  // The original property images must remain untouched.
  assert.deepEqual(unchanged.imagePublicIds, [
    "hantiraad_properties/first",
    "hantiraad_properties/second",
  ]);
});

test("keeps the database update and queues removed images for cleanup", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(agent),
    {
      keepImagePublicIds: JSON.stringify(["hantiraad_properties/first"]),
    },
  );

  // The database update succeeds.
  assert.equal(response.status, 200);
  assert.equal(response.body.cloudinaryCleanup, "queued");
  assert.ok(response.body.cleanupJobId);

  // No direct Cloudinary deletion should happen.
  assert.deepEqual(deletedPublicIds, []);

  const updatedProperty = await Property.findById(property._id);

  assert.equal(updatedProperty.images.length, 1);
  assert.equal(updatedProperty.imagePublicIds.length, 1);

  assert.deepEqual(updatedProperty.imagePublicIds, [
    "hantiraad_properties/first",
  ]);

  assert.equal(updatedProperty.status, "pending");

  const cleanupJob = await CloudinaryCleanup.findById(
    response.body.cleanupJobId,
  );

  assert.ok(cleanupJob);
  assert.equal(cleanupJob.deleteOnlyIfPropertyMissing, false);

  assert.deepEqual(cleanupJob.publicIds, ["hantiraad_properties/second"]);
});

test("admin can edit a property without resetting its approval status", async () => {
  const response = await editRequest(
    property._id.toString(),
    createToken(admin),
    {
      keepImagePublicIds: JSON.stringify([
        "hantiraad_properties/first",
        "hantiraad_properties/second",
      ]),
    },
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.property.status, "approved");
  assert.equal(response.body.property.title, "Updated Modern Family House");
});

test("rejects property deletion without authentication", async () => {
  const response = await request(app).delete(`/api/properties/${property._id}`);

  assert.equal(response.status, 401);

  const existingProperty = await Property.findById(property._id);

  assert.ok(existingProperty);
});

test("prevents another agent from deleting the property", async () => {
  const response = await request(app)
    .delete(`/api/properties/${property._id}`)
    .set("Authorization", `Bearer ${createToken(anotherAgent)}`);

  assert.equal(response.status, 403);
  assert.equal(
    response.body.message,
    "You cannot delete another user's property.",
  );

  const existingProperty = await Property.findById(property._id);

  assert.ok(existingProperty);
});

test("removes a deleted property from all customers' favorites", async () => {
  const customerOne = await createUser({
    name: "First Customer",
    role: "user",
  });

  const customerTwo = await createUser({
    name: "Second Customer",
    role: "user",
  });

  await Promise.all([
    User.updateOne(
      { _id: customerOne._id },
      { $addToSet: { favorites: property._id } },
    ),
    User.updateOne(
      { _id: customerTwo._id },
      { $addToSet: { favorites: property._id } },
    ),
  ]);

  const response = await request(app)
    .delete(`/api/properties/${property._id}`)
    .set("Authorization", `Bearer ${createToken(agent)}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.message, "Property deleted successfully.");
  assert.equal(response.body.favoritesCleanup, "completed");

  const [deletedProperty, updatedCustomerOne, updatedCustomerTwo] =
    await Promise.all([
      Property.findById(property._id),
      User.findById(customerOne._id),
      User.findById(customerTwo._id),
    ]);

  assert.equal(deletedProperty, null);
  assert.equal(updatedCustomerOne.favorites.length, 0);
  assert.equal(updatedCustomerTwo.favorites.length, 0);
});

test("claims a cleanup job, locks it, and completes Cloudinary cleanup", async () => {
  const propertyId = new mongoose.Types.ObjectId();

  const cleanupJob = await CloudinaryCleanup.create({
    propertyId,
    publicIds: [
      "hantiraad_properties/worker-first",
      "hantiraad_properties/worker-second",
    ],
    nextAttemptAt: new Date(Date.now() - 1000),
  });

  // 1. Worker must claim the available job.
  const claimedJob = await claimCleanupJob();

  assert.ok(claimedJob);
  assert.equal(claimedJob._id.toString(), cleanupJob._id.toString());

  // 2. The claimed job must have an active lock.
  assert.ok(claimedJob.lockedUntil);
  assert.ok(claimedJob.lockedUntil.getTime() > Date.now());

  // 3. A second claim must not return the same locked job.
  const secondClaim = await claimCleanupJob();

  assert.equal(secondClaim, null);

  // 4. The property does not exist, so image cleanup can proceed.
  const result = await processCleanupJob(claimedJob);

  assert.equal(result.status, "completed");
  assert.equal(result.remaining, 0);

  // 5. Both Cloudinary images must have been deleted.
  assert.deepEqual(deletedPublicIds, [
    "hantiraad_properties/worker-first",
    "hantiraad_properties/worker-second",
  ]);

  // 6. Completed cleanup job must be removed from MongoDB.
  const completedJob = await CloudinaryCleanup.findById(cleanupJob._id);

  assert.equal(completedJob, null);
});

test("queues Cloudinary cleanup after deleting a property", async () => {
  const customer = await createUser({
    name: "Favorites Customer",
    role: "user",
  });

  await User.updateOne(
    { _id: customer._id },
    { $addToSet: { favorites: property._id } },
  );

  const propertyId = property._id.toString();

  const response = await request(app)
    .delete(`/api/properties/${propertyId}`)
    .set("Authorization", `Bearer ${createToken(agent)}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.message, "Property deleted successfully.");
  assert.equal(response.body.cloudinaryCleanup, "queued");
  assert.ok(response.body.cleanupJobId);

  const [deletedProperty, updatedCustomer, cleanupJob] = await Promise.all([
    Property.findById(propertyId),
    User.findById(customer._id),
    CloudinaryCleanup.findById(response.body.cleanupJobId),
  ]);

  assert.equal(deletedProperty, null);
  assert.equal(updatedCustomer.favorites.length, 0);

  assert.ok(cleanupJob);
  assert.deepEqual(cleanupJob.publicIds, [
    "hantiraad_properties/first",
    "hantiraad_properties/second",
  ]);

  // The DELETE request only queues the assets.
  assert.deepEqual(deletedPublicIds, []);
});

test("does not delete a property that has historical transaction records", async () => {
  await mongoose.connection.collection("propertytransactions").insertOne({
    accountId: new mongoose.Types.ObjectId(), propertyId: property._id, recordType: "payment", createdAt: new Date(),
  });

  const response = await request(app)
    .delete(`/api/properties/${property._id}`)
    .set("Authorization", `Bearer ${createToken(agent)}`);

  assert.equal(response.status, 409);
  assert.equal(response.body.code, "PROPERTY_HAS_HISTORY");
  assert.ok(await Property.findById(property._id));
  assert.equal(await mongoose.connection.collection("propertytransactions").countDocuments({ propertyId: property._id }), 1);
});

test("retains only failed Cloudinary IDs and retries them successfully", async () => {
  failedPublicIds.add("hantiraad_properties/second");

  const response = await request(app)
    .delete(`/api/properties/${property._id}`)
    .set("Authorization", `Bearer ${createToken(agent)}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.cloudinaryCleanup, "queued");

  let cleanupJob = await CloudinaryCleanup.findById(response.body.cleanupJobId);

  assert.ok(cleanupJob);

  const firstAttempt = await processCleanupJob(cleanupJob);

  assert.equal(firstAttempt.status, "partial");
  assert.equal(firstAttempt.remaining, 1);

  cleanupJob = await CloudinaryCleanup.findById(response.body.cleanupJobId);

  assert.ok(cleanupJob);
  assert.deepEqual(cleanupJob.publicIds, ["hantiraad_properties/second"]);

  // The first image succeeded and must not be retried.
  assert.equal(
    deletedPublicIds.filter((id) => id === "hantiraad_properties/first").length,
    1,
  );

  failedPublicIds.clear();

  const secondAttempt = await processCleanupJob(cleanupJob);

  assert.equal(secondAttempt.status, "completed");

  const completedJob = await CloudinaryCleanup.findById(
    response.body.cleanupJobId,
  );

  assert.equal(completedJob, null);

  // The failed image was retried.
  assert.equal(
    deletedPublicIds.filter((id) => id === "hantiraad_properties/second")
      .length,
    2,
  );
});

test("does not delete Cloudinary images while the property still exists", async () => {
  const cleanupJob = await CloudinaryCleanup.create({
    propertyId: property._id,
    publicIds: ["hantiraad_properties/first", "hantiraad_properties/second"],
  });

  const result = await processCleanupJob(cleanupJob);

  assert.equal(result.status, "postponed");
  assert.equal(result.remaining, 2);

  const unchangedProperty = await Property.findById(property._id);
  const postponedJob = await CloudinaryCleanup.findById(cleanupJob._id);

  assert.ok(unchangedProperty);
  assert.ok(postponedJob);

  assert.deepEqual(deletedPublicIds, []);
});

test("processes edit cleanup jobs while the property still exists", async () => {
  const cleanupJob = await CloudinaryCleanup.create({
    propertyId: property._id,
    publicIds: ["hantiraad_properties/second"],
    deleteOnlyIfPropertyMissing: false,
  });

  const result = await processCleanupJob(cleanupJob);

  assert.equal(result.status, "completed");
  assert.equal(result.remaining, 0);

  // The property must still exist.
  const existingProperty = await Property.findById(property._id);

  assert.ok(existingProperty);

  // The removed image must be deleted.
  assert.deepEqual(deletedPublicIds, ["hantiraad_properties/second"]);

  // The completed cleanup job must be removed.
  const completedJob = await CloudinaryCleanup.findById(cleanupJob._id);

  assert.equal(completedJob, null);
});

test("does not leave a cleanup job when MongoDB property deletion fails", async () => {
  const originalDeleteOne = Property.prototype.deleteOne;

  Property.prototype.deleteOne = async function () {
    throw new Error("Simulated MongoDB deletion failure");
  };

  let response;

  try {
    response = await request(app)
      .delete(`/api/properties/${property._id}`)
      .set("Authorization", `Bearer ${createToken(agent)}`);
  } finally {
    Property.prototype.deleteOne = originalDeleteOne;
  }

  assert.equal(response.status, 500);

  const [existingProperty, cleanupJobs] = await Promise.all([
    Property.findById(property._id),
    CloudinaryCleanup.find({ propertyId: property._id }),
  ]);

  assert.ok(existingProperty);
  assert.equal(cleanupJobs.length, 0);
  assert.deepEqual(deletedPublicIds, []);
});
