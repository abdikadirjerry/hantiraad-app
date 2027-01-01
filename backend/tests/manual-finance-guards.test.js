const { test } = require("node:test");
const assert = require("node:assert/strict");

const ManualPayment = require("../models/ManualPayment");
const ManualFinanceLedgerState = require("../models/ManualFinanceLedgerState");
const ManualPaymentAuditEvent = require("../models/ManualPaymentAuditEvent");
const { expectedModelIndexes, indexDefinition } = require("../utils/manualFinanceIndexes");

const paymentId = "64b000000000000000000001";
const actorId = "64b000000000000000000002";
const mutationError = (error) => error?.code === "MANUAL_FINANCE_MUTATION_BLOCKED";

test("index comparison rejects partial, hidden, TTL, and other semantic option mismatches", () => {
  const paymentIndexes = expectedModelIndexes(ManualPayment);
  const idempotency = paymentIndexes.find((index) => index.name === "manual_payment_idempotency_unique");
  const statusIndex = paymentIndexes.find((index) => index.name === "manual_payment_status_date_created");

  assert.notDeepEqual(indexDefinition(idempotency.name, { idempotencyKey: 1 }, {
    unique: true,
    partialFilterExpression: { status: "pending" },
  }), idempotency);
  assert.notDeepEqual(indexDefinition(statusIndex.name, { status: 1, paymentDate: -1, createdAt: -1 }, {
    hidden: true,
  }), statusIndex);
  assert.notDeepEqual(indexDefinition(statusIndex.name, { status: 1, paymentDate: -1, createdAt: -1 }, {
    expireAfterSeconds: 3600,
  }), statusIndex);
  assert.notDeepEqual(indexDefinition(idempotency.name, { idempotencyKey: 1 }, {
    unique: true,
    sparse: true,
  }), idempotency);
});

test("index comparison normalizes server metadata and equivalent default options", () => {
  const idempotency = expectedModelIndexes(ManualPayment)
    .find((index) => index.name === "manual_payment_idempotency_unique");
  const actualEquivalent = indexDefinition("manual_payment_idempotency_unique", { idempotencyKey: 1 }, {
    unique: true,
    hidden: false,
    sparse: false,
    background: true,
    v: 2,
    ns: "hantiraad.manualpayments",
  });
  assert.deepEqual(actualEquivalent, idempotency);
});

test("document deleteOne is blocked for payments and audit events", async () => {
  const payment = new ManualPayment({ _id: paymentId });
  const event = new ManualPaymentAuditEvent({ _id: actorId });
  await assert.rejects(payment.deleteOne(), mutationError);
  await assert.rejects(event.deleteOne(), mutationError);
});

test("payment and audit query mutations remain blocked with middleware disabled", async () => {
  const models = [ManualPayment, ManualPaymentAuditEvent];
  const staticMutations = [
    (model) => model.updateOne({ _id: paymentId }, { $set: { status: "verified" } }, { middleware: false }),
    (model) => model.updateMany({}, { $set: { status: "verified" } }, { middleware: false }),
    (model) => model.findOneAndUpdate({ _id: paymentId }, { $set: { status: "verified" } }, { middleware: false }),
    (model) => model.replaceOne({ _id: paymentId }, { status: "verified" }, { middleware: false }),
    (model) => model.findOneAndReplace({ _id: paymentId }, { status: "verified" }, { middleware: false }),
    (model) => model.deleteOne({ _id: paymentId }, { middleware: false }),
    (model) => model.deleteMany({}, { middleware: false }),
    (model) => model.findOneAndDelete({ _id: paymentId }, { middleware: false }),
  ];

  for (const model of models) {
    for (const createMutation of staticMutations) {
      await assert.rejects(Promise.resolve().then(() => createMutation(model)), mutationError);
    }
    await assert.rejects(
      Promise.resolve().then(() => model.findOne({ _id: paymentId })
        .updateOne({ $set: { status: "verified" } }).setOptions({ middleware: false }).exec()),
      mutationError,
    );
  }
});

test("payment and audit bulk mutation entry points reject middleware bypass options", async () => {
  for (const model of [ManualPayment, ManualPaymentAuditEvent]) {
    await assert.rejects(model.bulkWrite([
      { updateOne: { filter: { _id: paymentId }, update: { $set: { status: "verified" } } } },
    ], { middleware: false }), mutationError);
    await assert.rejects(model.bulkSave([new model({ _id: paymentId })], { middleware: false }), mutationError);
    await assert.rejects(model.insertMany([{ _id: paymentId }], { middleware: false, lean: true }), mutationError);
  }
});

test("payment and audit aggregation write stages are blocked", async () => {
  for (const model of [ManualPayment, ManualPaymentAuditEvent]) {
    await assert.rejects(
      Promise.resolve().then(() => model.aggregate([{ $out: model.collection.name }]).exec()),
      mutationError,
    );
    await assert.rejects(
      Promise.resolve().then(() => model.aggregate([{ $merge: { into: model.collection.name } }]).exec()),
      mutationError,
    );
  }
});

test("payment saves cannot explicitly disable validation or pre-save protections", async () => {
  const payment = new ManualPayment({ _id: paymentId });
  await assert.rejects(payment.save({ validateBeforeSave: false }), mutationError);
  await assert.rejects(payment.save({ middleware: false }), mutationError);
  await assert.rejects(payment.save({ middleware: { pre: false } }), mutationError);
  await assert.rejects(ManualPayment.create([{ _id: paymentId }], { validateBeforeSave: false }), mutationError);
  await assert.rejects(ManualPayment.create([{ _id: paymentId }], { middleware: false }), mutationError);
});

test("ledger model query writes remain available for transactional reservation", () => {
  const reservation = ManualFinanceLedgerState.updateOne(
    { key: "global" },
    { $inc: { totalCents: "1" } },
    { session: null },
  );
  assert.equal(reservation.model.modelName, "ManualFinanceLedgerState");
  assert.equal(reservation.op, "updateOne");
});
