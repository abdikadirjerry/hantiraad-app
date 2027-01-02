const ManualPayment = require("../models/ManualPayment");
const ManualFinanceLedgerState = require("../models/ManualFinanceLedgerState");
const ManualPaymentAuditEvent = require("../models/ManualPaymentAuditEvent");

const MODELS = [
  ManualPayment,
  ManualFinanceLedgerState,
  ManualPaymentAuditEvent,
];

// These fields are server metadata or legacy build controls, not index semantics.
const SERVER_GENERATED_OPTIONS = new Set(["v", "ns", "background"]);
const DEFAULT_FALSE_OPTIONS = new Set(["unique", "sparse", "hidden"]);
const canonicalValue = (value) => {
  if (value instanceof RegExp)
    return { $regex: value.source, $options: value.flags };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (Buffer.isBuffer(value)) return { $binary: value.toString("base64") };
  if (value && typeof value === "object" && value._bsontype) {
    return { $bsonType: value._bsontype, value: value.toString() };
  }
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalValue(value[key])]),
    );
  }
  return value;
};

const isSimpleCollation = (collation) =>
  collation &&
  Object.keys(collation).every((key) => key === "locale") &&
  collation.locale === "simple";

const indexDefinition = (name, key, options = {}) => {
  const normalizedOptions = {};
  for (const optionName of Object.keys(options).sort()) {
    if (
      optionName === "name" ||
      optionName === "key" ||
      SERVER_GENERATED_OPTIONS.has(optionName)
    )
      continue;
    const value = options[optionName];
    if (
      value === undefined ||
      (DEFAULT_FALSE_OPTIONS.has(optionName) && value === false)
    )
      continue;
    if (optionName === "collation" && isSimpleCollation(value)) continue;
    normalizedOptions[optionName] = canonicalValue(value);
  }
  return {
    name,
    // Index key order is meaningful in MongoDB and is deliberately preserved.
    key: Object.entries(key),
    options: normalizedOptions,
  };
};

const expectedModelIndexes = (model) =>
  model.schema.indexes().map(([key, options]) =>
    indexDefinition(
      options.name ||
        Object.entries(key)
          .map(([field, direction]) => `${field}_${direction}`)
          .join("_"),
      key,
      options,
    ),
  );

const actualIndexDefinition = (index) =>
  indexDefinition(index.name, index.key, index);
const canonical = (value) => JSON.stringify(value);

async function listIndexes(model) {
  try {
    return await model.collection.listIndexes().toArray();
  } catch (error) {
    throw new Error(
      `Could not inspect indexes for ${model.collection.collectionName}: ${error.message}`,
      { cause: error },
    );
  }
}

async function verifyModelIndexes(model) {
  const actual = await listIndexes(model);
  const actualWithoutId = actual
    .filter((index) => index.name !== "_id_")
    .map(actualIndexDefinition);
  const expected = expectedModelIndexes(model);
  const missing = expected.filter(
    (index) =>
      !actualWithoutId.some((found) => canonical(found) === canonical(index)),
  );
  const unexpected = actualWithoutId.filter(
    (index) =>
      !expected.some((wanted) => canonical(wanted) === canonical(index)),
  );
  if (missing.length || unexpected.length) {
    throw new Error(
      `Index verification failed for ${model.collection.collectionName}. ` +
        `Missing or mismatched: ${JSON.stringify(missing)}. Unexpected: ${JSON.stringify(unexpected)}.`,
    );
  }
  return actual;
}

async function assertRequiredManualFinanceIndexes() {
  for (const model of MODELS) {
    try {
      await verifyModelIndexes(model);
    } catch (error) {
      throw Object.assign(
        new Error(
          `Manual Finance indexes are not ready for ${model.collection.collectionName}: ${error.message}`,
        ),
        { code: "MANUAL_FINANCE_INDEXES_NOT_READY", status: 503, cause: error },
      );
    }
  }
}

module.exports = {
  MODELS,
  assertRequiredManualFinanceIndexes,
  expectedModelIndexes,
  indexDefinition,
  verifyModelIndexes,
};
