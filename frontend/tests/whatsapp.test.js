import { test } from "node:test";
import assert from "node:assert/strict";

import { formatWhatsAppNumber } from "../src/utils/whatsapp.js";

test("formats Somali local numbers with the 252 country code", () => {
  assert.equal(formatWhatsAppNumber("0634000000"), "252634000000");
  assert.equal(formatWhatsAppNumber("06 340 0000"), "25263400000");
});

test("keeps +252 and 252-prefixed Somali numbers unchanged", () => {
  assert.equal(formatWhatsAppNumber("+252 63 4000000"), "252634000000");
  assert.equal(formatWhatsAppNumber("252634000000"), "252634000000");
  assert.equal(formatWhatsAppNumber("00252634000000"), "252634000000");
});

test("does not prepend 252 to valid non-Somali international numbers", () => {
  assert.equal(formatWhatsAppNumber("+1 555 123 4567"), "15551234567");
  assert.equal(formatWhatsAppNumber("+44 20 7946 0958"), "442079460958");
  assert.equal(formatWhatsAppNumber("15551234567"), "15551234567");
});

test("rejects empty, malformed, and too-short numbers", () => {
  assert.equal(formatWhatsAppNumber(""), "");
  assert.equal(formatWhatsAppNumber("   "), "");
  assert.equal(formatWhatsAppNumber(null), "");
  assert.equal(formatWhatsAppNumber(undefined), "");
  assert.equal(formatWhatsAppNumber(12345), "");
  assert.equal(formatWhatsAppNumber("12"), "");
  assert.equal(formatWhatsAppNumber("12345"), "");
  assert.equal(formatWhatsAppNumber("abc"), "");
  assert.equal(formatWhatsAppNumber("+25263"), "");
});
