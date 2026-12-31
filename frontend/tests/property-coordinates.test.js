import test from "node:test";
import assert from "node:assert/strict";
import { getDirectionsUrl, getMapViewport, isValidCoordinates } from "../src/utils/propertyCoordinates.js";

test("accepts coordinate boundaries and rejects partial or out-of-range values", () => {
  assert.equal(isValidCoordinates({ latitude: -90, longitude: 180 }), true);
  assert.equal(isValidCoordinates({ latitude: 90, longitude: -180 }), true);
  assert.equal(isValidCoordinates({ latitude: 90.1, longitude: 0 }), false);
  assert.equal(isValidCoordinates({ latitude: 0 }), false);
  assert.equal(isValidCoordinates({ latitude: "9", longitude: 44 }), false);
});

test("builds Google Maps directions from the saved destination", () => {
  assert.equal(getDirectionsUrl({ latitude: 9.5, longitude: 44.1 }), "https://www.google.com/maps/dir/?api=1&destination=9.5,44.1");
  assert.equal(getDirectionsUrl(null), "");
});

test("returns a saved-coordinate viewport and restores the default viewport when cleared", () => {
  assert.deepEqual(getMapViewport({ latitude: 10, longitude: 45 }), { center: [10, 45], zoom: 16 });
  assert.deepEqual(getMapViewport(null), { center: [9.56, 44.06], zoom: 11 });
});
