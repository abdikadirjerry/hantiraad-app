import { test } from "node:test";
import assert from "node:assert/strict";

import { getAgentAvailabilityControl } from "../src/utils/propertyAvailability.js";

const property = (overrides = {}) => ({
  status: "approved",
  listingType: "sale",
  propertyCategory: "house",
  availability: "available",
  ...overrides,
});

test("pending and rejected properties cannot change availability", () => {
  assert.deepEqual(
    getAgentAvailabilityControl(property({ status: "pending" })),
    { disabled: true, values: ["available"], reason: "approval" },
  );
  assert.equal(
    getAgentAvailabilityControl(property({ status: "rejected" })).disabled,
    true,
  );
});

test("approved sale properties allow Available to Sold and make Sold terminal", () => {
  assert.deepEqual(
    getAgentAvailabilityControl(property()),
    { disabled: false, values: ["available", "sold"], reason: null },
  );
  assert.deepEqual(
    getAgentAvailabilityControl(property({ availability: "sold" })),
    { disabled: true, values: ["sold"], reason: "sold" },
  );
});

test("approved rent properties allow Available to Rented to Available", () => {
  assert.deepEqual(
    getAgentAvailabilityControl(property({ listingType: "rent" })),
    { disabled: false, values: ["available", "rented"], reason: null },
  );
  assert.deepEqual(
    getAgentAvailabilityControl(
      property({ listingType: "rent", availability: "rented" }),
    ),
    { disabled: false, values: ["rented", "available"], reason: null },
  );
});

test("land follows the sale lifecycle and incompatible states are disabled", () => {
  assert.deepEqual(
    getAgentAvailabilityControl(property({ propertyCategory: "land" })),
    { disabled: false, values: ["available", "sold"], reason: null },
  );
  assert.equal(
    getAgentAvailabilityControl(
      property({ propertyCategory: "land", listingType: "rent" }),
    ).reason,
    "invalid",
  );
  assert.equal(
    getAgentAvailabilityControl(property({ listingType: "rent", availability: "sold" })).disabled,
    true,
  );
});
