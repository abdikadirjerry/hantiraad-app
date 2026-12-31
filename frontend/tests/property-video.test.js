import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  MAX_PROPERTY_VIDEO_SIZE,
  canPubliclyPlayVideo,
  getPropertyMedia,
  validatePropertyVideo,
} from "../src/utils/propertyVideo.js";
import translations from "../src/translations/translations.js";

const srcRoot = fileURLToPath(new URL("../src/", import.meta.url));

const video = (type = "video/mp4", size = 1024) => ({ type, size });

test("accepts MP4 and QuickTime clips within the 50 MB limit", () => {
  assert.equal(validatePropertyVideo(video()).valid, true);
  assert.equal(validatePropertyVideo(video("video/quicktime")).valid, true);
  assert.equal(validatePropertyVideo(video("video/mp4", MAX_PROPERTY_VIDEO_SIZE)).valid, true);
});

test("reports unsupported and oversized video files", () => {
  assert.equal(validatePropertyVideo(video("video/webm")).error, "type");
  assert.equal(validatePropertyVideo(video("video/mp4", MAX_PROPERTY_VIDEO_SIZE + 1)).error, "size");
});

test("media gallery includes all images and optional video, and reports empty media", () => {
  assert.deepEqual(getPropertyMedia({ images: ["a.jpg", "b.jpg"], video: { videoId: "v1" } }), {
    images: ["a.jpg", "b.jpg"], video: { videoId: "v1" }, isEmpty: false,
  });
  assert.deepEqual(getPropertyMedia({ images: [] }), { images: [], video: null, isEmpty: true });
});

test("public playback is limited to approved available properties", () => {
  const approved = { status: "approved", availability: "available", video: { videoId: "v1" } };
  assert.equal(canPubliclyPlayVideo(approved), true);
  assert.equal(canPubliclyPlayVideo({ ...approved, status: "pending" }), false);
  assert.equal(canPubliclyPlayVideo({ ...approved, status: "rejected" }), false);
  assert.equal(canPubliclyPlayVideo({ ...approved, availability: "sold" }), false);
});

test("agent and admin video controls and public player use the secured video endpoints", () => {
  const agentPage = readFileSync(`${srcRoot}/pages/AgentDashboard.jsx`, "utf8");
  const adminPage = readFileSync(`${srcRoot}/pages/AdminDashboard.jsx`, "utf8");
  const detailsPage = readFileSync(`${srcRoot}/pages/PropertyDetails.jsx`, "utf8");
  assert.match(agentPage, /accept="video\/mp4,video\/quicktime"/);
  assert.match(agentPage, /formData\.append\("video", newVideo\)/);
  assert.match(agentPage, /formData\.append\("removeVideo", "true"\)/);
  assert.match(adminPage, /getPropertyMedia\(property\)/);
  assert.match(adminPage, /\/properties\/videos\/\$\{property\._id\}/);
  assert.match(adminPage, /propertyMedia\.images\.map/);
  assert.match(adminPage, /controls autoPlay playsInline/);
  assert.match(adminPage, /No images or video uploaded\./);
  assert.match(agentPage, /newVideoPreview/);
  assert.match(agentPage, /Tirtir fiidiyowga/);
  assert.match(detailsPage, /\/properties\/\$\{id\}\/video/);
  assert.match(detailsPage, /<video src=\{activeVideoState\.url\} controls/);
});

test("property video player messages are localized in Somali and English", () => {
  for (const key of ["propertyVideo", "videoLoading", "videoUnavailable", "videoRetry"]) {
    assert.equal(typeof translations.so.details[key], "string");
    assert.ok(translations.so.details[key].length > 0);
    assert.equal(typeof translations.en.details[key], "string");
    assert.ok(translations.en.details[key].length > 0);
  }
});
