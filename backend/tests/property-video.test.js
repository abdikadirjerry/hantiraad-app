const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { Writable } = require("node:stream");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-video-tests-secret-2026";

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
let uploadCount = 0;
let failVideoUpload = false;
let deletedVideos = [];
let uploadedVideoStorageIds = [];
let signedAsset;

const tokenFor = (user) => jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: "1h" });
const makeUser = (role) => User.create({ name: `Video ${role}`, email: `${role}-${new mongoose.Types.ObjectId()}@example.com`, phone: "+252610000001", password: "not-used-password", role, isActive: true });
const fields = { title: "Video Review House", description: "A comfortable property with a supporting video tour.", price: "90000", listingType: "sale", propertyCategory: "house", location: JSON.stringify({ district: "Hodan" }), specifications: JSON.stringify({ bedrooms: 3, bathrooms: 2, areaSize: "180 sqm" }) };
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.from("00000000")]);
const image = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
const pdf = Buffer.from("%PDF-1.7\nproof");

cloudinary.uploader.upload_stream = (options, callback) => new Writable({
  write(chunk, encoding, done) { done(); },
  final(done) {
    done();
    uploadCount += 1;
    if (options.resource_type === "video" && failVideoUpload) return callback(new Error("Simulated video upload failure."));
    if (options.resource_type === "video") uploadedVideoStorageIds.push(options.public_id);
    callback(null, {
      public_id: options.public_id || `hantiraad_properties/image-${uploadCount}`,
      secure_url: "https://images.example/property.jpg",
    });
  },
});
cloudinary.uploader.destroy = async (publicId, options) => {
  if (options.resource_type === "video") deletedVideos.push(publicId);
  return { result: "ok" };
};
cloudinary.utils.private_download_url = (storageId, extension, options) => {
  signedAsset = { storageId, extension, options };
  return `https://cloudinary.example/signed/${encodeURIComponent(storageId)}.${extension}`;
};

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(mongo.getUri());
  [agent, otherAgent, admin] = await Promise.all([makeUser("agent"), makeUser("agent"), makeUser("admin")]);
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    Property.deleteMany({}),
    CloudinaryCleanup.deleteMany({}),
    AgentAccount.deleteMany({}),
  ]);
  const agentAccount = await AgentAccount.create({ type: "personal", ownerUserId: agent._id, status: "active" });
  uploadCount = 0;
  failVideoUpload = false;
  deletedVideos = [];
  uploadedVideoStorageIds = [];
  signedAsset = null;
});

const createRequest = (user, { withVideo = true, withDocument = false } = {}) => {
  const req = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(user)}`);
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  req.attach("images", image, { filename: "house.jpg", contentType: "image/jpeg" });
  if (withDocument) req.attach("documents", pdf, { filename: "title.pdf", contentType: "application/pdf" });
  if (withVideo) req.attach("video", mp4, { filename: "walkthrough.mp4", contentType: "video/mp4" });
  return req;
};

const videoEndpoint = (propertyId) => `/api/properties/videos/${propertyId}`;

test("agent uploads one authenticated MP4 and the public route denies pending video access", async () => {
  const created = await createRequest(agent).expect(201);
  assert.equal(created.body.property.video.filename, "walkthrough.mp4");
  assert.equal(Object.hasOwn(created.body.property.video, "storageId"), false);
  const property = await Property.findById(created.body.property._id).select("+video.storageId");
  assert.match(property.video.storageId, /^hantiraad_private_videos\//);
  await request(app).get(`/api/properties/${property._id}/video`).expect(404);
  const ownerPlayback = await request(app).get(videoEndpoint(property._id)).set("Authorization", `Bearer ${tokenFor(agent)}`).expect(200);
  assert.match(ownerPlayback.body.url, /^https:\/\/cloudinary\.example\/signed/);
  assert.equal(signedAsset.options.type, "authenticated");
  const adminPlayback = await request(app).get(videoEndpoint(property._id)).set("Authorization", `Bearer ${tokenFor(admin)}`).expect(200);
  assert.ok(adminPlayback.body.url);
  await request(app).get(videoEndpoint(property._id)).expect(401);
  await request(app).get(videoEndpoint(property._id)).set("Authorization", `Bearer ${tokenFor(otherAgent)}`).expect(403);
  property.status = "approved";
  await property.save();
  const publicPlayback = await request(app).get(`/api/properties/${property._id}/video`).expect(200);
  assert.ok(publicPlayback.body.url);
  assert.equal(publicPlayback.body.expiresAt > Math.floor(Date.now() / 1000), true);
  property.status = "rejected";
  await property.save();
  await request(app).get(`/api/properties/${property._id}/video`).expect(404);
});

test("rejects invalid video MIME types and file signatures", async () => {
  const wrongMime = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) wrongMime.field(key, value);
  wrongMime.attach("images", image, { filename: "house.jpg", contentType: "image/jpeg" });
  wrongMime.attach("video", mp4, { filename: "walkthrough.webm", contentType: "video/webm" });
  await wrongMime.expect(400);
  const invalidSignature = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) invalidSignature.field(key, value);
  invalidSignature.attach("images", image, { filename: "house.jpg", contentType: "image/jpeg" });
  invalidSignature.attach("video", Buffer.from("not an mp4 video"), { filename: "walkthrough.mp4", contentType: "video/mp4" });
  await invalidSignature.expect(400);
});

test("enforces one video and the 50 MB size limit", async () => {
  const tooLarge = Buffer.alloc(50 * 1024 * 1024 + 1, 0);
  mp4.copy(tooLarge);
  const req = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) req.field(key, value);
  req.attach("images", image, { filename: "house.jpg", contentType: "image/jpeg" });
  req.attach("video", tooLarge, { filename: "large.mp4", contentType: "video/mp4" });
  await req.expect(400);
  const duplicate = request(app).post("/api/properties").set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) duplicate.field(key, value);
  duplicate.attach("images", image, { filename: "house.jpg", contentType: "image/jpeg" });
  duplicate.attach("video", mp4, { filename: "one.mp4", contentType: "video/mp4" });
  duplicate.attach("video", mp4, { filename: "two.mp4", contentType: "video/mp4" });
  await duplicate.expect(400);
});

test("replacement and deletion preserve images and documents and clean old video assets", async () => {
  const created = await createRequest(agent, { withDocument: true }).expect(201);
  const original = created.body.property;
  const originalDocument = await Property.findById(original._id).select("+video.storageId");
  const originalVideoStorageId = originalDocument.video.storageId;
  const replacement = request(app).put(`/api/properties/${original._id}`).set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) replacement.field(key, value);
  replacement.field("keepImagePublicIds", JSON.stringify(original.imagePublicIds));
  replacement.attach("video", mp4, { filename: "replacement.mp4", contentType: "video/mp4" });
  const updatedResponse = await replacement.expect(200);
  assert.equal(updatedResponse.body.property.video.filename, "replacement.mp4");
  const updated = await Property.findById(original._id).select("+video.storageId +documents.storageId");
  assert.equal(updated.images.length, 1);
  assert.equal(updated.documents.length, 1);
  assert.notEqual(updated.video.videoId, original.video.videoId);
  const cleanupJob = await CloudinaryCleanup.findOne({ resourceType: "video" });
  assert.ok(cleanupJob);
  assert.deepEqual(cleanupJob.publicIds, [originalVideoStorageId]);
  await request(app).delete(videoEndpoint(original._id)).set("Authorization", `Bearer ${tokenFor(otherAgent)}`).expect(403);
  await request(app).delete(videoEndpoint(original._id)).set("Authorization", `Bearer ${tokenFor(agent)}`).expect(200);
  const afterDelete = await Property.findById(original._id).select("+documents.storageId");
  assert.equal(afterDelete.video, undefined);
  assert.equal(afterDelete.images.length, 1);
  assert.equal(afterDelete.documents.length, 1);
});

test("only the owning agent can upload a video and failed uploads clean up already uploaded assets", async () => {
  const created = await createRequest(otherAgent, { withVideo: false }).expect(201);
  const unauthorized = request(app).put(`/api/properties/${created.body.property._id}`).set("Authorization", `Bearer ${tokenFor(agent)}`);
  for (const [key, value] of Object.entries(fields)) unauthorized.field(key, value);
  unauthorized.field("keepImagePublicIds", JSON.stringify(created.body.property.imagePublicIds));
  unauthorized.attach("video", mp4, { filename: "other.mp4", contentType: "video/mp4" });
  await unauthorized.expect(403);
  failVideoUpload = true;
  const failed = await createRequest(agent).expect(502);
  assert.equal(failed.body.message.includes("video") || failed.body.message.includes("files"), true);
  assert.equal(await Property.countDocuments({}), 1);
  assert.equal(uploadedVideoStorageIds.length, 0);
});

test("cleans up an uploaded video if saving the property fails", async () => {
  const created = await createRequest(agent, { withVideo: false }).expect(201);
  const originalSave = Property.prototype.save;
  Property.prototype.save = async function simulatedSaveFailure() {
    throw new Error("Simulated property save failure.");
  };
  try {
    const edit = request(app).put(`/api/properties/${created.body.property._id}`).set("Authorization", `Bearer ${tokenFor(agent)}`);
    for (const [key, value] of Object.entries(fields)) edit.field(key, value);
    edit.field("keepImagePublicIds", JSON.stringify(created.body.property.imagePublicIds));
    edit.attach("video", mp4, { filename: "walkthrough.mp4", contentType: "video/mp4" });
    await edit.expect(500);
    const cleanupJob = await CloudinaryCleanup.findOne({ resourceType: "video" });
    assert.ok(cleanupJob);
    assert.deepEqual(cleanupJob.publicIds, [uploadedVideoStorageIds[0]]);
  } finally {
    Property.prototype.save = originalSave;
  }
});

test("cleanup worker deletes authenticated video assets using Cloudinary video resource type", async () => {
  const job = await CloudinaryCleanup.create({
    publicIds: ["hantiraad_private_videos/cleanup-test"],
    resourceType: "video",
    deleteOnlyIfPropertyMissing: false,
  });
  let optionsSeen;
  cloudinary.uploader.destroy = async (_publicId, options) => {
    optionsSeen = options;
    return { result: "ok" };
  };
  const result = await processCleanupJob(job);
  assert.equal(result.status, "completed");
  assert.equal(optionsSeen.resource_type, "video");
  assert.equal(optionsSeen.type, "authenticated");
});
