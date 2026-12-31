import test from "node:test";
import assert from "node:assert/strict";
import { validatePropertyDocumentSelection, MAX_PROPERTY_DOCUMENT_SIZE } from "../src/utils/propertyDocuments.js";

const file = (name, type, size = 100) => ({ name, type, size });

test("accepts supported PDF, JPG and PNG document files", () => {
  const result = validatePropertyDocumentSelection([
    file("proof.pdf", "application/pdf"),
    file("front.jpg", "image/jpeg"),
    file("plan.png", "image/png"),
  ]);
  assert.equal(result.files.length, 3);
  assert.equal(result.invalidTypes.length, 0);
});

test("reports unsupported and oversized document selections", () => {
  const result = validatePropertyDocumentSelection([
    file("script.exe", "application/octet-stream"),
    file("large.pdf", "application/pdf", MAX_PROPERTY_DOCUMENT_SIZE + 1),
  ]);
  assert.equal(result.invalidTypes.length, 1);
  assert.equal(result.oversized.length, 1);
});

test("enforces five documents across existing and newly selected files", () => {
  const result = validatePropertyDocumentSelection([
    file("a.pdf", "application/pdf"),
    file("b.pdf", "application/pdf"),
  ], 4);
  assert.equal(result.files.length, 1);
  assert.equal(result.exceededLimit, true);
});
