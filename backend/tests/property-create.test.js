const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { Writable } = require("node:stream");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");
const Property = require("../models/Property");
const AgentAccount = require("../models/AgentAccount");
const { cloudinary } = require("../config/cloudinary");
const CloudinaryCleanup = require("../models/CloudinaryCleanup");

let mongoServer;
let agent;
let admin;
let customer;
let uploadCount = 0;
let failUploadNumber = null;
let failCleanupQueue = false;
let failCloudinaryDelete = false;

const originalCleanupCreate = CloudinaryCleanup.create;

const createToken = (user) =>
  jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });

const createUser = (overrides = {}) =>
  User.create({
    name: "Test User",
    email: `user-${new mongoose.Types.ObjectId()}@example.com`,
    phone: "+252610000000",
    password: "test-password-not-used-for-login",
    role: "agent",
    isActive: true,
    ...overrides,
  });

const validFields = (overrides = {}) => ({
  title: "Modern Family House",
  description:
    "A comfortable family property with spacious rooms and excellent location.",
  price: "85000",
  listingType: "sale",
  propertyCategory: "house",
  location: JSON.stringify({
    district: "Hodan",
    landmark: "Near main road",
  }),
  specifications: JSON.stringify({
    bedrooms: 3,
    bathrooms: 2,
    areaSize: "180 sqm",
  }),
  ...overrides,
});

const createRequest = (token, fields = {}, image = true, imageCount = 1) => {
  let req = request(app).post("/api/properties");

  if (token) {
    req = req.set("Authorization", `Bearer ${token}`);
  }

  for (const [key, value] of Object.entries(validFields(fields))) {
    req = req.field(key, value);
  }

  if (image) {
    for (let index = 0; index < imageCount; index += 1) {
      req = req.attach("images", Buffer.from([0xff, 0xd8, 0xff, 0x00]), {
        filename: `property-${index + 1}.jpg`,
        contentType: "image/jpeg",
      });
    }
  }

  return req;
};

cloudinary.uploader.upload_stream = (options, callback) => {
  const currentUpload = ++uploadCount;

  return new Writable({
    write(chunk, encoding, done) {
      done();
    },
    final(done) {
      done();

      if (currentUpload === failUploadNumber) {
        callback(new Error("Simulated Cloudinary upload failure."));
        return;
      }

      callback(null, {
        secure_url: `https://example.com/property-${currentUpload}.jpg`,
        public_id: `hantiraad_properties/property-${currentUpload}`,
      });
    },
  });
};

cloudinary.uploader.destroy = async () => {
  if (failCloudinaryDelete) {
    throw new Error("Simulated Cloudinary deletion failure.");
  }

  return { result: "ok" };
};

CloudinaryCleanup.create = async function (...args) {
  if (failCleanupQueue) {
    throw new Error("Simulated cleanup queue database failure.");
  }

  return originalCleanupCreate.apply(this, args);
};

cloudinary.uploader.destroy = async () => ({ result: "ok" });

before(async () => {
  mongoServer = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  await mongoose.connect(mongoServer.getUri(), {
    dbName: "hantiraad_property_create_tests",
  });
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Property.deleteMany({}),
    CloudinaryCleanup.deleteMany({}),
    AgentAccount.deleteMany({}),
  ]);

  uploadCount = 0;
  failUploadNumber = null;
  failCleanupQueue = false;
  failCloudinaryDelete = false;

  agent = await createUser({
    name: "Test Agent",
    role: "agent",
  });

  admin = await createUser({
    name: "Test Administrator",
    role: "admin",
  });

  customer = await createUser({
    name: "Test Customer",
    role: "user",
  });
});

after(async () => {
  await mongoose.disconnect();

  if (mongoServer) {
    await mongoServer.stop();
  }
});

test("rejects property creation without authentication", async () => {
  const response = await request(app).post("/api/properties");

  assert.equal(response.status, 401);
});

test("prevents customers from creating properties", async () => {
  const response = await createRequest(createToken(customer));

  assert.equal(response.status, 403);
  assert.equal(await Property.countDocuments(), 0);
});

test("rejects property creation without an image", async () => {
  const response = await createRequest(createToken(agent), {}, false);

  assert.equal(response.status, 400);
  assert.equal(
    response.body.message,
    "At least one property image is required.",
  );
  assert.equal(await Property.countDocuments(), 0);
});

test("rejects invalid bedroom values", async () => {
  const response = await createRequest(createToken(agent), {
    specifications: JSON.stringify({
      bedrooms: 2.5,
      bathrooms: 2,
      areaSize: "180 sqm",
    }),
  });

  assert.equal(response.status, 400);
  assert.match(response.body.message, /Bedrooms must be/);
  assert.equal(response.body.fieldErrors[0].field, "bedrooms");
  assert.equal(uploadCount, 0);
  assert.equal(await Property.countDocuments(), 0);
});

test("rejects invalid bathroom values", async () => {
  const response = await createRequest(createToken(agent), {
    specifications: JSON.stringify({
      bedrooms: 3,
      bathrooms: 101,
      areaSize: "180 sqm",
    }),
  });

  assert.equal(response.status, 400);
  assert.match(response.body.message, /Bathrooms must be/);
  assert.equal(uploadCount, 0);
});

test("rejects null and whitespace-only bathroom values", async () => {
  for (const bathrooms of [null, "   "]) {
    const response = await createRequest(createToken(agent), {
      specifications: JSON.stringify({ bedrooms: 3, bathrooms, areaSize: "180 sqm" }),
    });
    assert.equal(response.status, 400);
    assert.ok(response.body.fieldErrors.some((item) => item.field === "bathrooms"));
  }
});

test("accepts a 200-character landmark and rejects a 201-character landmark with field metadata", async () => {
  const accepted = await createRequest(createToken(agent), {
    location: JSON.stringify({ district: "Hodan", landmark: "x".repeat(200) }),
  });
  assert.equal(accepted.status, 201);

  const rejected = await createRequest(createToken(agent), {
    location: JSON.stringify({ district: "Hodan", landmark: "x".repeat(201) }),
  });
  assert.equal(rejected.status, 400);
  assert.ok(rejected.body.fieldErrors.some((item) => item.field === "landmark" && item.code === "LANDMARK_INVALID"));
});

for (const [field, otherField] of [["bedrooms", "bathrooms"], ["bathrooms", "bedrooms"]]) {
  test(`requires ${field} for a House`, async () => {
    const specifications = { areaSize: "180 sqm", [otherField]: 2 };
    const response = await createRequest(createToken(agent), {
      specifications: JSON.stringify(specifications),
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.fieldErrors[0].field, field);
    assert.equal(response.body.fieldErrors[0].code, `${field.toUpperCase()}_REQUIRED`);
    assert.equal(uploadCount, 0);
  });

  test(`requires ${field} for an Apartment`, async () => {
    const specifications = { areaSize: "120 sqm", [otherField]: 2 };
    const response = await createRequest(createToken(agent), {
      propertyCategory: "apartment",
      specifications: JSON.stringify(specifications),
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.fieldErrors[0].field, field);
  });
}

test("rejects room values below zero, above 100, decimal, and nonnumeric", async () => {
  for (const field of ["bedrooms", "bathrooms"]) {
    for (const value of [-1, 101, 1.5, "many", true]) {
      const response = await createRequest(createToken(agent), {
        specifications: JSON.stringify({
          bedrooms: field === "bedrooms" ? value : 2,
          bathrooms: field === "bathrooms" ? value : 2,
          areaSize: "180 sqm",
        }),
      });
      assert.equal(response.status, 400);
      assert.equal(response.body.fieldErrors[0].field, field);
    }
  }
});

test("accepts an Apartment with valid room counts", async () => {
  const response = await createRequest(createToken(agent), {
    propertyCategory: "apartment",
    specifications: JSON.stringify({ bedrooms: 0, bathrooms: 100, areaSize: "120 sqm" }),
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.property.specifications.bedrooms, 0);
  assert.equal(response.body.property.specifications.bathrooms, 100);
});

test("accepts Land without bedroom or bathroom values", async () => {
  const response = await createRequest(createToken(agent), {
    propertyCategory: "land",
    listingType: "sale",
    specifications: JSON.stringify({ areaSize: "20m x 20m" }),
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.property.specifications.bedrooms, 0);
  assert.equal(response.body.property.specifications.bathrooms, 0);
});

test("rejects Land with missing or whitespace-only area", async () => {
  for (const areaSize of [undefined, "   "]) {
    const specifications = areaSize === undefined ? {} : { areaSize };
    const response = await createRequest(createToken(agent), {
      propertyCategory: "land",
      listingType: "sale",
      specifications: JSON.stringify(specifications),
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.fieldErrors[0].field, "areaSize");
    assert.equal(response.body.fieldErrors[0].code, "AREA_SIZE_REQUIRED");
  }
});

test("rejects an area size longer than 100 characters", async () => {
  const response = await createRequest(createToken(agent), {
    specifications: JSON.stringify({
      bedrooms: 3,
      bathrooms: 2,
      areaSize: "A".repeat(101),
    }),
  });

  assert.equal(response.status, 400);
  assert.match(response.body.message, /Area size/);
  assert.equal(uploadCount, 0);
});

test("rejects a price below the minimum", async () => {
  const response = await createRequest(createToken(agent), {
    price: "0",
  });

  assert.equal(response.status, 400);
  assert.equal(uploadCount, 0);
});

test("rejects a price above the maximum", async () => {
  const response = await createRequest(createToken(agent), {
    price: "100000000001",
  });

  assert.equal(response.status, 400);
  assert.equal(uploadCount, 0);
});

test("rejects land properties listed for rent", async () => {
  const response = await createRequest(createToken(agent), {
    propertyCategory: "land",
    listingType: "rent",
  });

  assert.equal(response.status, 400);
  assert.equal(
    response.body.message,
    "Land properties can only be listed for sale.",
  );
  assert.equal(uploadCount, 0);
});

test("creates an agent property as pending and available", async () => {
  const response = await createRequest(createToken(agent));

  assert.equal(response.status, 201);
  assert.equal(response.body.message, "Property created successfully.");

  const property = await Property.findById(response.body.property._id);

  assert.ok(property);
  assert.equal(property.title, "Modern Family House");
  assert.equal(property.price, 85000);
  assert.equal(property.status, "pending");
  assert.equal(property.availability, "available");
  assert.equal(property.agent.toString(), agent._id.toString());
  assert.equal(property.specifications.bedrooms, 3);
  assert.equal(property.specifications.bathrooms, 2);
  assert.equal(property.specifications.areaSize, "180 sqm");
  assert.equal(property.images.length, 1);
  assert.equal(property.imagePublicIds.length, 1);
});

test("stores zero bedrooms and bathrooms for land properties", async () => {
  const response = await createRequest(createToken(agent), {
    propertyCategory: "land",
    listingType: "sale",
    specifications: JSON.stringify({
      bedrooms: 5,
      bathrooms: 3,
      areaSize: "20m x 20m",
    }),
  });

  assert.equal(response.status, 201);

  const property = await Property.findById(response.body.property._id);

  assert.ok(property);
  assert.equal(property.propertyCategory, "land");
  assert.equal(property.specifications.bedrooms, 0);
  assert.equal(property.specifications.bathrooms, 0);
  assert.equal(property.specifications.areaSize, "20m x 20m");
});

test("creates an administrator property as approved", async () => {
  const response = await createRequest(createToken(admin));

  assert.equal(response.status, 201);

  const property = await Property.findById(response.body.property._id);

  assert.ok(property);
  assert.equal(property.status, "approved");
  assert.equal(property.availability, "available");
  assert.equal(property.agent.toString(), admin._id.toString());
});

test("accepts and returns optional property coordinates", async () => {
  const response = await createRequest(createToken(agent), {
    location: JSON.stringify({ district: "Hodan", landmark: "", coordinates: { latitude: -90, longitude: 180 } }),
  });
  assert.equal(response.status, 201);
  assert.deepEqual(response.body.property.location.coordinates, { latitude: -90, longitude: 180 });
  const saved = await Property.findById(response.body.property._id);
  assert.equal(saved.location.coordinates.latitude, -90);
  assert.equal(saved.location.coordinates.longitude, 180);
});

test("accepts properties without coordinates", async () => {
  const response = await createRequest(createToken(agent));
  assert.equal(response.status, 201);
  assert.equal(response.body.property.location.coordinates, undefined);
});

for (const [label, coordinates] of [
  ["latitude below range", { latitude: -90.01, longitude: 0 }],
  ["latitude above range", { latitude: 90.01, longitude: 0 }],
  ["longitude below range", { latitude: 0, longitude: -180.01 }],
  ["longitude above range", { latitude: 0, longitude: 180.01 }],
  ["missing latitude", { longitude: 0 }],
  ["missing longitude", { latitude: 0 }],
  ["non-numeric latitude", { latitude: "9.5", longitude: 0 }],
  ["non-numeric longitude", { latitude: 0, longitude: "44.0" }],
]) {
  test(`rejects ${label}`, async () => {
    const response = await createRequest(createToken(agent), {
      location: JSON.stringify({ district: "Hodan", landmark: "", coordinates }),
    });
    assert.equal(response.status, 400);
    assert.match(response.body.message, /Latitude and longitude/);
    assert.equal(uploadCount, 0);
  });
}

test("reports a cleanup warning when partial upload, cleanup queue, and Cloudinary deletion all fail", async () => {
  const originalDestroy = cloudinary.uploader.destroy;
  const originalCreate = CloudinaryCleanup.create;

  try {
    failUploadNumber = 2;

    CloudinaryCleanup.create = async () => {
      throw new Error("Simulated cleanup queue database failure.");
    };

    cloudinary.uploader.destroy = async () => {
      throw new Error("Simulated Cloudinary deletion failure.");
    };

    const response = await createRequest(createToken(agent), {}, true, 2);

    assert.equal(response.status, 502);

    assert.match(response.body.message, /images could not be uploaded/i);

    assert.equal(typeof response.body.cleanupWarning, "string");

    assert.match(response.body.cleanupWarning, /could not be cleaned up/i);

    assert.equal(
      JSON.stringify(response.body).includes("hantiraad_properties/"),
      false,
    );

    assert.equal(await Property.countDocuments(), 0);
    assert.equal(await CloudinaryCleanup.countDocuments(), 0);
  } finally {
    CloudinaryCleanup.create = originalCreate;
    cloudinary.uploader.destroy = originalDestroy;
  }
});
