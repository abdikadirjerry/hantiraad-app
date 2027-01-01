const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const { Binary } = require("mongodb");
const ManualFinanceLedgerState = require("../models/ManualFinanceLedgerState");
const ManualPayment = require("../models/ManualPayment");
const {
  createReservationTrace,
  finishReservationTrace,
  handleManualFinanceCommandEvent,
  installManualFinanceCommandMonitoring,
  instrumentReservationQuery,
  reportQueryConstruction,
  reportQueryExecution,
  reportReservationOperandTypes,
} = require("../utils/manualFinanceDiagnosticContext");

const fakeModel = {
  collection: { collectionName: "manualfinanceledgerstates" },
  schema: { path: () => ({ instance: "Decimal128" }) },
};

const fakeSessionId = (bytes) => ({ id: new Binary(Buffer.from(bytes), Binary.SUBTYPE_UUID) });

test("reservation instrumentation reports safe runtime, casting, and driver stages", () => {
  const logs = [];
  const logger = (stage, outcome, detail = {}) => logs.push({ operation: "ledger-reservation", stage, outcome, ...detail });
  const session = { id: fakeSessionId([1, 2, 3, 4]) };
  const secretSentinel = "sensitive-operand-must-not-be-logged";
  const filterOperand = mongoose.Types.Decimal128.fromString("123456789");
  const updateOperand = mongoose.Types.Decimal128.fromString("1000");
  const trace = createReservationTrace({ model: fakeModel, session, logger });
  reportReservationOperandTypes(trace, filterOperand, updateOperand);

  const query = {
    cast() { return this; },
    _castUpdate(update) { return update; },
  };
  instrumentReservationQuery(trace, query);
  reportQueryConstruction(trace, "passed");
  query.cast();
  query._castUpdate({ $inc: { totalCents: secretSentinel } });
  reportQueryExecution(trace, "resolved");

  const commandSessionId = fakeSessionId([1, 2, 3, 4]);
  handleManualFinanceCommandEvent({
    name: "commandStarted",
    commandName: "update",
    requestId: 73,
    command: { update: "manualfinanceledgerstates", lsid: commandSessionId },
  });
  handleManualFinanceCommandEvent({ name: "commandSucceeded", commandName: "update", requestId: 73 });
  handleManualFinanceCommandEvent({
    name: "commandStarted",
    commandName: "update",
    requestId: 74,
    command: { update: "manualfinanceledgerstates", lsid: commandSessionId },
  });
  handleManualFinanceCommandEvent({
    name: "commandFailed",
    commandName: "update",
    requestId: 74,
    failure: { message: "private driver error text" },
  });
  finishReservationTrace(trace);

  const stages = logs.map((metadata) => `${metadata.stage}:${metadata.outcome}`);
  assert.deepEqual(stages, [
    "runtime-metadata:available",
    "reservation-operand-types:available",
    "reservation-query-construction:passed",
    "reservation-filter-casting:started",
    "reservation-filter-casting:passed",
    "reservation-update-casting:started",
    "reservation-update-casting:passed",
    "reservation-query-middleware-execution:resolved",
    "mongodb-driver-dispatch:occurred",
    "mongodb-driver-server-response:succeeded",
    "mongodb-driver-dispatch:occurred",
    "mongodb-driver-server-response:failed",
  ]);
  assert.equal(logs[0].nodeVersion, process.version);
  assert.equal(logs[0].mongooseVersion, mongoose.version);
  assert.equal(logs[0].schemaPathInstance, "Decimal128");
  assert.equal(logs[1].filterOperandJsType, "object");
  assert.equal(logs[1].filterOperandBsonType, "Decimal128");
  assert.equal(logs[1].updateOperandConstructor, "Decimal128");
  assert.equal(logs.some((entry) => JSON.stringify(entry).includes(secretSentinel)), false);
  assert.equal(logs.some((entry) => JSON.stringify(entry).includes("123456789")), false);
  assert.equal(logs.some((entry) => JSON.stringify(entry).includes("1000")), false);
  assert.equal(logs.some((entry) => JSON.stringify(entry).includes("private driver error text")), false);
});

test("filter and update cast failures report their stage and preserve the original error", () => {
  for (const [method, expectedStage] of [
    ["cast", "reservation-filter-casting"],
    ["_castUpdate", "reservation-update-casting"],
  ]) {
    const logs = [];
    const originalError = new Error("private error text");
    const query = { [method]() { throw originalError; } };
    const trace = createReservationTrace({
      model: fakeModel,
      session: { id: fakeSessionId([9, 8, 7, 6]) },
      logger: (stage, outcome, detail = {}) => logs.push({ operation: "ledger-reservation", stage, outcome, ...detail }),
    });
    instrumentReservationQuery(trace, query);

    assert.throws(() => query[method](), (error) => error === originalError);
    assert.deepEqual(logs.at(-1), {
      operation: "ledger-reservation",
      stage: expectedStage,
      outcome: "failed",
    });
    assert.equal(JSON.stringify(logs).includes("private error text"), false);
    finishReservationTrace(trace);
  }
});

test("instrumented Mongoose 9.13.1 reservation casts filter and update independently without execution", () => {
  const logs = [];
  const maximumBeforeAdd = mongoose.Types.Decimal128.fromString("999999999999999999999999999000");
  const increment = mongoose.Types.Decimal128.fromString("1000");
  const query = ManualFinanceLedgerState.updateOne(
    { key: "global", totalCents: { $lte: maximumBeforeAdd } },
    { $inc: { totalCents: increment } },
    { session: null },
  );
  const trace = createReservationTrace({
    model: ManualFinanceLedgerState,
    session: null,
    logger: (stage, outcome, detail = {}) => logs.push({ operation: "ledger-reservation", stage, outcome, ...detail }),
  });
  instrumentReservationQuery(trace, query);

  assert.doesNotThrow(() => query.cast(ManualFinanceLedgerState));
  assert.doesNotThrow(() => query._castUpdate(query.getUpdate()));
  assert.equal(query.op, "updateOne");
  assert.equal(logs.filter((entry) => entry.outcome === "passed").length, 2);
  assert.equal(logs.some((entry) => entry.stage === "mongodb-driver-dispatch"), false);
  finishReservationTrace(trace);
});

test("sanitizeFilter rejects the raw reservation operator and accepts only the trusted server condition", () => {
  const previousSanitizeFilter = mongoose.get("sanitizeFilter");
  try {
    mongoose.set("sanitizeFilter", true);
    const maximumBeforeAdd = mongoose.Types.Decimal128.fromString("999999999999999999999999999000");
    const makeQuery = (condition) => ManualFinanceLedgerState.updateOne(
      { key: "global", totalCents: condition },
      { $inc: { totalCents: mongoose.Types.Decimal128.fromString("1000") } },
      { session: null },
    );

    const untrustedQuery = makeQuery({ $lte: maximumBeforeAdd });
    untrustedQuery._castConditions();
    assert.equal(untrustedQuery.error()?.name, "CastError");
    assert.equal(untrustedQuery.error()?.path, "totalCents");
    assert.equal(untrustedQuery.error()?.kind, "Decimal128");

    const trustedQuery = makeQuery(mongoose.trusted({ $lte: maximumBeforeAdd }));
    trustedQuery._castConditions();
    assert.equal(trustedQuery.error() == null, true);
    assert.equal(trustedQuery.getFilter().totalCents.$lte instanceof mongoose.Types.Decimal128, true);
  } finally {
    mongoose.set("sanitizeFilter", previousSanitizeFilter);
  }
});

test("sanitizeFilter accepts only the trusted server-generated payment date range", () => {
  const previousSanitizeFilter = mongoose.get("sanitizeFilter");
  const route = fs.readFileSync(path.join(__dirname, "../routes/manualFinanceRoutes.js"), "utf8");
  try {
    mongoose.set("sanitizeFilter", true);
    const paymentDate = {
      $gte: new Date("2026-12-01T00:00:00.000Z"),
      $lte: new Date("2026-12-31T23:59:59.999Z"),
    };

    const untrustedQuery = ManualPayment.find({ paymentDate });
    untrustedQuery._castConditions();
    assert.equal(untrustedQuery.error()?.name, "CastError");
    assert.equal(untrustedQuery.error()?.path, "paymentDate");
    assert.equal(untrustedQuery.error()?.kind, "date");

    const trustedQuery = ManualPayment.find({ paymentDate: mongoose.trusted({ ...paymentDate }) });
    trustedQuery._castConditions();
    assert.equal(trustedQuery.error(), undefined);
    assert.equal(trustedQuery.getFilter().paymentDate.$gte instanceof Date, true);
    assert.equal(trustedQuery.getFilter().paymentDate.$lte instanceof Date, true);

    assert.match(route, /paymentDate:\s*mongoose\.trusted\(filter\.paymentDate\)/);
    assert.match(route, /ManualPayment\.find\(paymentQueryFilter\)/);
  } finally {
    mongoose.set("sanitizeFilter", previousSanitizeFilter);
  }
});

test("driver monitoring is opt-in and ignores unrelated commands and sessions", () => {
  const previous = process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
  process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = "true";
  try {
    const client = new EventEmitter();
    assert.equal(installManualFinanceCommandMonitoring(client), true);
    assert.equal(installManualFinanceCommandMonitoring(client), false);

    const logs = [];
    const trace = createReservationTrace({
      model: fakeModel,
      session: { id: fakeSessionId([4, 3, 2, 1]) },
      logger: (stage, outcome, detail = {}) => logs.push({ operation: "ledger-reservation", stage, outcome, ...detail }),
    });
    client.emit("commandStarted", {
      name: "commandStarted",
      commandName: "update",
      requestId: 1,
      command: { update: "manualfinanceledgerstates", lsid: fakeSessionId([1, 1, 1, 1]) },
    });
    assert.equal(trace.dispatchOccurred, false);
    client.emit("commandStarted", {
      name: "commandStarted",
      commandName: "update",
      requestId: 2,
      command: { update: "othercollection", lsid: fakeSessionId([4, 3, 2, 1]) },
    });
    assert.equal(trace.dispatchOccurred, false);
    finishReservationTrace(trace);
    assert.deepEqual(logs, [{
      operation: "ledger-reservation",
      stage: "runtime-metadata",
      outcome: "available",
      nodeVersion: process.version,
      mongooseVersion: mongoose.version,
      schemaPathInstance: "Decimal128",
    }]);
  } finally {
    if (previous === undefined) delete process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
    else process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = previous;
  }
});

test("production wiring scopes cast instrumentation to ledger reservation and gates monitoring", () => {
  const route = fs.readFileSync(path.join(__dirname, "../routes/manualFinanceRoutes.js"), "utf8");
  const dbConfig = fs.readFileSync(path.join(__dirname, "../config/db.js"), "utf8");
  const server = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  assert.match(route, /beginManualFinanceReservationTrace\(/);
  assert.match(route, /instrumentReservationQuery\(reservationTrace, query\)/);
  assert.match(dbConfig, /monitorCommands:\s*process\.env\.MANUAL_FINANCE_CAST_DIAGNOSTICS\s*===\s*"true"/);
  assert.match(server, /installManualFinanceCommandMonitoring\(mongoose\.connection\.getClient\(\)\)/);
  assert.doesNotMatch(route, /comment\s*:/);
});

test("command events stay enabled while the driver's command logger is explicitly off", () => {
  const configPath = require.resolve("../config/db");
  const previous = process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
  try {
    process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = "true";
    delete require.cache[configPath];
    const connectDB = require("../config/db");
    assert.equal(connectDB.DATABASE_OPTIONS.monitorCommands, true);
    assert.deepEqual(connectDB.DATABASE_OPTIONS.mongodbLogComponentSeverities, { command: "off" });

    process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = "false";
    delete require.cache[configPath];
    const disabledOptions = require("../config/db").DATABASE_OPTIONS;
    assert.equal(disabledOptions.monitorCommands, false);
    assert.equal(Object.hasOwn(disabledOptions, "mongodbLogComponentSeverities"), false);
  } finally {
    delete require.cache[configPath];
    if (previous === undefined) delete process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
    else process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = previous;
  }
});
