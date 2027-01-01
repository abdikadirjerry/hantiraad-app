const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { Writable } = require("node:stream");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-document-tests-secret-2026";

const { app } = require("../server");
const User = require("../models/User");
const Property = require("../models/Property");
const AgentAccount = require("../models/AgentAccount");
const CloudinaryCleanup = require("../models/CloudinaryCleanup");
const { processCleanupJob } = require("../services/cloudinaryCleanupWorker");
const { cloudinary } = require("../config/cloudinary");

let mongo;
let agent;
let otherAgent;
let admin;
let customer;
let privateUploadCount = 0;
let failPrivateUploadAt = null;
let deletedRawIds = [];
let uploadedRawIds = [];

const tokenFor = (user) => jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: "1h" });
const makeUser = (role) => User.create({ name: `Test ${role}`, email: `${role}-${new mongoose.Types.ObjectId()}@example.com`, phone: "+252610000001", password: "not-used-password", role, isActive: true });
const fields = { title: "Document Review House", description: "A comfortable property with supporting ownership documents.", price: "90000", listingType: "sale", propertyCategory: "house", location: JSON.stringify({ district: "Hodan" }), specifications: JSON.stringify({ bedrooms: 3, bathrooms: 2, areaSize: "180 sqm" }) };
const pdf = Buffer.from("%PDF-1.7\nvalid test bytes");
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

cloudinary.uploader.upload_stream = (options, callback) => new Writable({
  write(chunk, encoding, done) { done(); },
  final(done) {
    done();
    if (options.resource_type === "raw") {
      privateUploadCount += 1;
      if (privateUploadCount === failPrivateUploadAt) return callback(new Error("Simulated private document upload failure."));
      uploadedRawIds.push(options.public_id);
    }
    callback(null, { public_id: options.public_id || `hantiraad_properties/${new mongoose.Types.ObjectId()}`, secure_url: "https://public-image.example/image.jpg" });
  },
});
cloudinary.uploader.destroy = async (publicId, options) => {
  if (options.resource_type === "raw") deletedRawIds.push(publicId);
  return { result: "ok" };
};
cloudinary.utils.private_download_url = () => "https://cloudinary.example/signed-temporary-url";

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(mongo.getUri());
  [agent, otherAgent, admin, customer] = await Promise.all([makeUser("agent"), makeUser("agent"), makeUser("admin"), makeUser("user")]);
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Property.deleteMany({});
  await AgentAccount.deleteMany({});
  privateUploadCount = 0;
  failPrivateUploadAt = null;
  deletedRawIds = [];
  uploadedRawIds = [];
  await CloudinaryCleanup.deleteMany({});
});

const createUploadRequest = (user, { document = { bytes: pdf, filename: "ownership.pdf", type: "application/pdf" } } = {}) => {
  const req = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(user)}`);
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  req.attach("images", jpg, { filename: "house.jpg", contentType: "image/jpeg" });
  if (document) req.attach("documents", document.bytes, { filename: document.filename, contentType: document.type });
  return req;
};

test("agent can upload valid private documents to their own property and public APIs omit them", async () => {
  const response = await createUploadRequest(agent).expect(201);
  assert.equal(response.body.property.documents.length, 1);
  assert.equal(response.body.property.documents[0].filename, "ownership.pdf");
  assert.equal(response.body.property.documents[0].mimeType, "application/pdf");
  const property = await Property.findById(response.body.property._id).select("+documents.storageId");
  assert.equal(property.documents[0].storageId.startsWith("hantiraad_private_documents/"), true);
  assert.equal(property.documents[0].storageId.includes("ownership"), false);
  property.status = "approved";
  await property.save();
  const publicResponse = await request(app).get(`/api/properties/${property._id}`).expect(200);
  assert.equal(Object.hasOwn(publicResponse.body, "documents"), false);
  assert.equal(JSON.stringify(publicResponse.body).includes("hantiraad_private_documents"), false);
});

test("documents require valid signatures and unsupported MIME types are rejected", async () => {
  await createUploadRequest(agent, { document: { bytes: Buffer.from("not a pdf"), filename: "proof.pdf", type: "application/pdf" } }).expect(400);
  await createUploadRequest(agent, { document: { bytes: pdf, filename: "proof.txt", type: "text/plain" } }).expect(400);
});

test("rejects an oversized document and more than five documents", async () => {
  const oversized = Buffer.alloc(10 * 1024 * 1024 + 1, 0x41);
  oversized.write("%PDF-1.7", 0, "ascii");
  await createUploadRequest(agent, { document: { bytes: oversized, filename: "large.pdf", type: "application/pdf" } }).expect(400);
  const req = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  req.attach("images", jpg, { filename: "house.jpg", contentType: "image/jpeg" });
  for (let index = 0; index < 6; index += 1) req.attach("documents", pdf, { filename: `proof-${index}.pdf`, contentType: "application/pdf" });
  await req.expect(400);
});

test("cleans up successful private uploads when property creation fails", async () => {
  failPrivateUploadAt = 2;
  const req = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  req.attach("images", jpg, { filename: "house.jpg", contentType: "image/jpeg" });
  req.attach("documents", pdf, { filename: "first.pdf", contentType: "application/pdf" });
  req.attach("documents", pdf, { filename: "second.pdf", contentType: "application/pdf" });
  await req.expect(502);
  assert.equal(await Property.countDocuments({}), 0);
  const cleanupJob = await CloudinaryCleanup.findOne({ resourceType: "raw" });
  assert.ok(cleanupJob);
  assert.deepEqual(cleanupJob.publicIds, uploadedRawIds);
});

test("document list and bytes require property ownership or admin authorization", async () => {
  const createResponse = await createUploadRequest(agent).expect(201);
  const property = createResponse.body.property;
  const documentId = property.documents[0].documentId;
  await request(app).get(`/api/properties/documents/${property._id}`).expect(401);
  const unauthenticatedUpload = request(app).post("/api/properties");
  for (const [key, value] of Object.entries(fields)) unauthenticatedUpload.field(key, value);
  unauthenticatedUpload.attach("images", jpg, { filename: "house.jpg", contentType: "image/jpeg" }).attach("documents", pdf, { filename: "proof.pdf", contentType: "application/pdf" });
  await unauthenticatedUpload.expect(401);
  await request(app).delete(`/api/properties/documents/${property._id}/${documentId}`).expect(401);
  await request(app).get(`/api/properties/documents/${property._id}/${documentId}`).set("Authorization", `Bearer ${tokenFor(customer)}`).expect(403);
  await request(app).get(`/api/properties/documents/${property._id}/${documentId}`).set("Authorization", `Bearer ${tokenFor(otherAgent)}`).expect(403);
  const metadata = await request(app).get(`/api/properties/documents/${property._id}`).set("Authorization", `Bearer ${tokenFor(agent)}`).expect(200);
  assert.deepEqual(metadata.body.map((item) => item.filename), ["ownership.pdf"]);
  const oldFetch = global.fetch;
  global.fetch = async () => ({ ok: true, arrayBuffer: async () => pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) });
  try {
    const response = await request(app).get(`/api/properties/documents/${property._id}/${documentId}`).set("Authorization", `Bearer ${tokenFor(admin)}`).expect(200);
    assert.equal(response.headers["content-type"], "application/pdf");
    assert.equal(response.text, undefined);
    assert.match(response.headers["cache-control"], /no-store/);
  } finally {
    global.fetch = oldFetch;
  }
});

test("ordinary property edits preserve documents and agents cannot address another owner's documents", async () => {
  const response = await createUploadRequest(agent).expect(201);
  const property = response.body.property;
  const edit = request(app).put(`/api/properties/${property._id}`).set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) edit.field(key, value);
  edit.field("keepImagePublicIds", JSON.stringify(property.imagePublicIds));
  await edit.expect(200);
  const updated = await Property.findById(property._id);
  assert.equal(updated.documents.length, 1);
  const unauthorizedEdit = request(app).put(`/api/properties/${property._id}`).set("Authorization", `Bearer ${tokenFor(otherAgent)}`);
  for (const [key, value] of Object.entries(fields)) unauthorizedEdit.field(key, value);
  unauthorizedEdit.field("keepImagePublicIds", JSON.stringify(property.imagePublicIds));
  unauthorizedEdit.attach("documents", pdf, { filename: "other.pdf", contentType: "application/pdf" });
  await unauthorizedEdit.expect(403);
  await request(app).delete(`/api/properties/documents/${property._id}/${property.documents[0].documentId}`).set("Authorization", `Bearer ${tokenFor(otherAgent)}`).expect(403);
  await request(app).delete(`/api/properties/documents/${property._id}/${property.documents[0].documentId}`).set("Authorization", `Bearer ${tokenFor(agent)}`).expect(200);
  assert.equal((await Property.findById(property._id)).documents.length, 0);
});

test("empty document collection is valid", async () => {
  const response = await createUploadRequest(agent, { document: null }).expect(201);
  assert.deepEqual(response.body.property.documents, []);
  const listed = await request(app).get(`/api/properties/documents/${response.body.property._id}`).set("Authorization", `Bearer ${tokenFor(agent)}`).expect(200);
  assert.deepEqual(listed.body, []);
});

test("cleanup worker deletes authenticated raw document assets with the raw resource type", async () => {
  const cleanupJob = await CloudinaryCleanup.create({
    publicIds: ["hantiraad_private_documents/test-id"],
    resourceType: "raw",
    deleteOnlyIfPropertyMissing: false,
  });
  let deleteOptions;
  cloudinary.uploader.destroy = async (publicId, options) => {
    assert.equal(publicId, "hantiraad_private_documents/test-id");
    deleteOptions = options;
    return { result: "ok" };
  };
  const result = await processCleanupJob(cleanupJob);
  assert.equal(result.status, "completed");
  assert.equal(deleteOptions.resource_type, "raw");
  assert.equal(deleteOptions.type, "authenticated");
});
