import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearCategoryDependentErrors,
  formatPropertyFieldError,
  mapPropertyFieldErrors,
  validatePropertyFields,
} from "../src/utils/propertyValidation.js";

const validHouse = {
  title: "Modern family house",
  description: "A comfortable house with enough room for the whole family.",
  price: "100000000000",
  district: "Hodan",
  listingType: "sale",
  propertyCategory: "house",
  bedrooms: "0",
  bathrooms: "100",
  areaSize: "",
};

test("House and Apartment require integer bedroom and bathroom counts", () => {
  for (const propertyCategory of ["house", "apartment"]) {
    const empty = validatePropertyFields({ ...validHouse, propertyCategory, bedrooms: "", bathrooms: "" });
    assert.equal(empty.bedrooms, "BEDROOMS_REQUIRED");
    assert.equal(empty.bathrooms, "BATHROOMS_REQUIRED");

    for (const value of ["-1", "101", "1.5", "many"]) {
      const invalid = validatePropertyFields({ ...validHouse, propertyCategory, bedrooms: value, bathrooms: "2" });
      assert.equal(invalid.bedrooms, "BEDROOMS_INVALID");
    }

    for (const value of [null, undefined, "   ", "1.5", "many", "-1", "101"]) {
      const invalid = validatePropertyFields({ ...validHouse, propertyCategory, bedrooms: "2", bathrooms: value });
      assert.ok(["BATHROOMS_REQUIRED", "BATHROOMS_INVALID"].includes(invalid.bathrooms));
    }

    assert.deepEqual(validatePropertyFields({ ...validHouse, propertyCategory }), {});
  }
});

test("landmark is optional, trimmed, and limited to 200 characters", () => {
  assert.equal(validatePropertyFields({ ...validHouse, landmark: "   " }).landmark, undefined);
  assert.equal(validatePropertyFields({ ...validHouse, landmark: ` ${"x".repeat(200)} ` }).landmark, undefined);
  assert.equal(validatePropertyFields({ ...validHouse, landmark: "x".repeat(201) }).landmark, "LANDMARK_INVALID");
});

test("Land does not require rooms and requires a nonempty area", () => {
  const land = { ...validHouse, propertyCategory: "land", bedrooms: "", bathrooms: "", listingType: "sale", areaSize: "20m x 20m" };
  assert.deepEqual(validatePropertyFields(land), {});
  assert.equal(validatePropertyFields({ ...land, areaSize: "   " }).areaSize, "AREA_SIZE_REQUIRED");
  assert.equal(validatePropertyFields({ ...land, areaSize: "x".repeat(101) }).areaSize, "AREA_SIZE_INVALID");
  assert.equal(validatePropertyFields({ ...land, listingType: "rent" }).listingType, "LAND_SALE_ONLY");
});

test("price and district limits match backend validation", () => {
  assert.deepEqual(validatePropertyFields(validHouse), {});
  assert.equal(validatePropertyFields({ ...validHouse, price: "100000000001" }).price, "PRICE_INVALID");
  assert.equal(validatePropertyFields({ ...validHouse, price: "Infinity" }).price, "PRICE_INVALID");
  assert.equal(validatePropertyFields({ ...validHouse, price: "0" }).price, "PRICE_INVALID");
  assert.equal(validatePropertyFields({ ...validHouse, district: "x".repeat(101) }).district, "DISTRICT_INVALID");
});

test("backend field error codes use localized property messages", () => {
  const translate = (_so, en) => en;
  assert.equal(formatPropertyFieldError("BEDROOMS_REQUIRED", translate), "Bedrooms are required.");
  assert.equal(formatPropertyFieldError("LANDMARK_INVALID", translate), "Landmark must not exceed 200 characters.");
  assert.equal(formatPropertyFieldError("AREA_SIZE_REQUIRED", translate), "Land area is required.");
  assert.equal(formatPropertyFieldError("UNRECOGNIZED", translate), null);
});

test("category changes clear dependent errors while preserving unrelated field errors", () => {
  const existing = { title: "Keep title error", areaSize: "Old land area error", bedrooms: "Old room error" };
  const afterChange = clearCategoryDependentErrors(existing);
  assert.equal(afterChange.areaSize, null);
  assert.equal(afterChange.bedrooms, null);
  assert.equal(afterChange.title, "Keep title error");
});

test("field-error mapping requires own recognized codes and rendered fields", () => {
  const translate = (_so, en) => en;
  const unknownField = mapPropertyFieldErrors([{ field: "notAField", code: "BEDROOMS_REQUIRED" }], translate);
  assert.deepEqual(unknownField.mappedErrors, {});
  assert.equal(unknownField.hasUnmappedError, true);

  const unknownCode = mapPropertyFieldErrors([{ field: "bedrooms", code: "NOT_A_CODE" }], translate);
  assert.deepEqual(unknownCode.mappedErrors, {});
  assert.equal(unknownCode.hasUnmappedError, true);

  const mixed = mapPropertyFieldErrors([
    { field: "landmark", code: "LANDMARK_INVALID" },
    { field: "futureField", code: "PRICE_INVALID" },
    { field: "price", code: "UNKNOWN_CODE" },
  ], translate);
  assert.equal(mixed.mappedErrors.landmark, "Landmark must not exceed 200 characters.");
  assert.equal(mixed.hasUnmappedError, true);

  for (const code of ["__proto__", "constructor", "toString"]) {
    assert.equal(formatPropertyFieldError(code, translate), null);
  }
  for (const field of ["__proto__", "constructor", "toString"]) {
    const result = mapPropertyFieldErrors([{ field, code: "PRICE_INVALID" }], translate);
    assert.equal(result.hasUnmappedError, true);
    assert.equal(Object.hasOwn(result.mappedErrors, field), false);
  }
});

test("areaSize field errors map only while Land Area is rendered", () => {
  const translate = (_so, en) => en;
  const fieldErrors = [{ field: "areaSize", code: "AREA_SIZE_INVALID" }];

  const land = mapPropertyFieldErrors(fieldErrors, translate, "land");
  assert.equal(land.mappedErrors.areaSize, "Area size must be text and cannot exceed 100 characters.");
  assert.equal(land.hasUnmappedError, false);

  for (const propertyCategory of ["house", "apartment"]) {
    const hidden = mapPropertyFieldErrors(fieldErrors, translate, propertyCategory);
    assert.deepEqual(hidden.mappedErrors, {});
    assert.equal(hidden.hasUnmappedError, true);
  }
});

test("visible field errors remain mapped alongside a hidden areaSize fallback", () => {
  const translate = (_so, en) => en;
  const result = mapPropertyFieldErrors([
    { field: "price", code: "PRICE_INVALID" },
    { field: "areaSize", code: "AREA_SIZE_INVALID" },
  ], translate, "house");

  assert.equal(result.mappedErrors.price, "Price must be between $1 and $100,000,000,000.");
  assert.equal(Object.hasOwn(result.mappedErrors, "areaSize"), false);
  assert.equal(result.hasUnmappedError, true);
});
