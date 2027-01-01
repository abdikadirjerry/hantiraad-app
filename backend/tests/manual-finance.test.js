const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";

const { app } = require("../server");
const User = require("../models/User");
const ManualPayment = require("../models/ManualPayment");
const ManualPaymentAuditEvent = require("../models/ManualPaymentAuditEvent");
const ManualFinanceLedgerState = require("../models/ManualFinanceLedgerState");
const { MODELS, verifyModelIndexes } = require("../utils/manualFinanceIndexes");
const { exactTotalPages } = require("../utils/exactPagination");

const LEDGER_CEILING = "999999999999999999999999999999";

let mongoServer;
let admin;
let customer;
const tokenFor = (user) => jwt.sign({ id: user._id.toString(), tokenVersion: user.tokenVersion ?? 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });
const makeUser = (role, suffix) => User.create({ name: `${role} ${suffix}`, email: `${role}-${suffix}@example.com`, phone: "+252610000000", password: "not-used-in-test", role, isActive: true });
const createBody = (overrides = {}) => ({ category: "commission", amount: "125.45", description: "Manual finance test payment", paymentDate: "2026-12-01", ...overrides });
const createPayment = async (body = createBody(), key = `finance-key-${new mongoose.Types.ObjectId()}`) => request(app).post("/api/admin/finance/payments").set(auth(admin)).set("Idempotency-Key", key).send(body);

before(async () => {
  mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(mongoServer.getUri(), { dbName: "hantiraad_manual_finance_tests" });
  await Promise.all([ManualPayment.init(), ManualPaymentAuditEvent.init(), ManualFinanceLedgerState.init()]);
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    mongoose.connection.db.collection(ManualPayment.collection.collectionName).deleteMany({}),
    mongoose.connection.db.collection(ManualPaymentAuditEvent.collection.collectionName).deleteMany({}),
    mongoose.connection.db.collection(ManualFinanceLedgerState.collection.collectionName).deleteMany({}),
  ]);
  admin = await makeUser("admin", "finance");
  customer = await makeUser("user", "finance");
});

after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test("all manual finance endpoints are Global Admin-only", async () => {
  const endpoints = [
    ["get", "/api/admin/finance/summary"],
    ["get", "/api/admin/finance/payments"],
    ["get", `/api/admin/finance/payments/${new mongoose.Types.ObjectId()}/audit`],
    ["post", "/api/admin/finance/payments"],
    ["patch", `/api/admin/finance/payments/${new mongoose.Types.ObjectId()}/verify`],
    ["patch", `/api/admin/finance/payments/${new mongoose.Types.ObjectId()}/reject`],
  ];
  for (const [method, path] of endpoints) {
    const noAuth = await request(app)[method](path);
    assert.equal(noAuth.status, 401, `${method} ${path} requires authentication`);
    const customerResponse = await request(app)[method](path).set(auth(customer));
    assert.equal(customerResponse.status, 403, `${method} ${path} rejects non-admin`);
  }
  const result = await request(app).get("/api/admin/finance/summary").set(auth(admin));
  assert.equal(result.status, 200);
});

test("creates a pending payment in exact cents with one create audit event", async () => {
  const response = await createPayment();
  assert.equal(response.status, 201);
  assert.equal(response.body.payment.status, "pending");
  assert.equal(response.body.payment.amountCents, "12545");
  assert.match(response.body.payment.reference, /^HR-MP-[A-F0-9-]+$/);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: response.body.payment._id, action: "created" }), 1);
});

test("all declared finance model indexes are present with their exact definitions", async () => {
  for (const model of MODELS) await verifyModelIndexes(model);
});

test("index verification rejects an unexpected index without deleting it", async () => {
  await ManualPayment.collection.createIndex({ description: 1 }, { name: "manual_finance_unexpected_test_index" });
  try {
    await assert.rejects(verifyModelIndexes(ManualPayment), /Unexpected/);
    const indexes = await ManualPayment.collection.listIndexes().toArray();
    assert.ok(indexes.some((index) => index.name === "manual_finance_unexpected_test_index"));
  } finally {
    await ManualPayment.collection.dropIndex("manual_finance_unexpected_test_index");
  }
});

test("payment writes fail closed when a required unique index is absent", async () => {
  await ManualPayment.collection.dropIndex("manual_payment_idempotency_unique");
  try {
    const response = await createPayment();
    assert.equal(response.status, 503);
    assert.equal(response.body.code, "MANUAL_FINANCE_INDEXES_NOT_READY");
    assert.equal(await ManualPayment.countDocuments({}), 0);
    assert.equal(await ManualPaymentAuditEvent.countDocuments({}), 0);
  } finally {
    await ManualPayment.collection.createIndex({ idempotencyKey: 1 }, { unique: true, name: "manual_payment_idempotency_unique" });
  }
});

test("status transitions fail closed when a required audit uniqueness index is absent", async () => {
  const created = await createPayment();
  await ManualPaymentAuditEvent.collection.dropIndex("manual_payment_audit_payment_action_unique");
  try {
    const response = await request(app).patch(`/api/admin/finance/payments/${created.body.payment._id}/verify`).set(auth(admin)).send({});
    assert.equal(response.status, 503);
    assert.equal(response.body.code, "MANUAL_FINANCE_INDEXES_NOT_READY");
    const unchanged = await ManualPayment.findById(created.body.payment._id).lean();
    assert.equal(unchanged.status, "pending");
    assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: created.body.payment._id }), 1);
  } finally {
    await ManualPaymentAuditEvent.collection.createIndex({ paymentId: 1, action: 1 }, { unique: true, name: "manual_payment_audit_payment_action_unique" });
  }
});

test("idempotency replay returns the existing payment, while a different normalized payload conflicts", async () => {
  const key = "manual-finance-idempotency-1";
  const first = await createPayment(createBody(), key);
  const replay = await createPayment(createBody(), key);
  assert.equal(first.status, 201);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.payment._id, first.body.payment._id);
  assert.equal(await ManualPayment.countDocuments({}), 1);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: first.body.payment._id }), 1);
  const conflict = await createPayment(createBody({ amount: "126.45" }), key);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.code, "IDEMPOTENCY_KEY_REUSED");
});

test("concurrent duplicate creates produce one payment and one created event", async () => {
  const key = "manual-finance-concurrent-1";
  const [first, second] = await Promise.all([createPayment(createBody(), key), createPayment(createBody(), key)]);
  assert.ok([200, 201].includes(first.status));
  assert.ok([200, 201].includes(second.status));
  assert.equal(first.body.payment._id, second.body.payment._id);
  assert.equal(await ManualPayment.countDocuments({ idempotencyKey: key }), 1);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: first.body.payment._id, action: "created" }), 1);
});

test("concurrent same-key requests with different payloads allow exactly one payload", async () => {
  const key = "manual-finance-key-payload-race";
  const [first, second] = await Promise.all([
    createPayment(createBody({ amount: "125.45" }), key),
    createPayment(createBody({ amount: "126.45" }), key),
  ]);
  const successful = [first, second].filter((item) => item.status === 201);
  const conflicts = [first, second].filter((item) => item.status === 409);
  assert.equal(successful.length, 1);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].body.code, "IDEMPOTENCY_KEY_REUSED");
  assert.equal(await ManualPayment.countDocuments({ idempotencyKey: key }), 1);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ action: "created" }), 1);
});

test("rejects invalid categories, amounts, and idempotency keys", async () => {
  for (const body of [
    createBody({ category: "buyer_payment" }),
    createBody({ amount: "0" }),
    createBody({ amount: "-1.00" }),
    createBody({ amount: "1.001" }),
    createBody({ amount: "100000000000.01" }),
  ]) {
    const response = await createPayment(body);
    assert.equal(response.status, 400);
  }
  const noKey = await request(app).post("/api/admin/finance/payments").set(auth(admin)).send(createBody());
  assert.equal(noKey.status, 400);
  const invalidDate = await createPayment(createBody({ paymentDate: "2026-02-31" }));
  assert.equal(invalidDate.status, 400);
});

test("enforces backend payment status metadata invariants", async () => {
  const pending = new ManualPayment({ category: "commission", amountCents: mongoose.Types.Decimal128.fromString("100"), reference: "HR-MP-TEST-PENDING", description: "Pending test payment", recordedBy: admin._id, idempotencyKey: "status-test-pending", requestHash: "a".repeat(64), status: "pending", verifiedBy: admin._id });
  await assert.rejects(pending.validate(), /Pending payments cannot/);
  const invalidVerified = new ManualPayment({ category: "commission", amountCents: mongoose.Types.Decimal128.fromString("100"), reference: "HR-MP-TEST-VERIFIED", description: "Verified test payment", recordedBy: admin._id, idempotencyKey: "status-test-verified", requestHash: "b".repeat(64), status: "verified" });
  await assert.rejects(invalidVerified.validate(), /Verified payments require/);
  const invalidRejected = new ManualPayment({ category: "commission", amountCents: mongoose.Types.Decimal128.fromString("100"), reference: "HR-MP-TEST-REJECTED", description: "Rejected test payment", recordedBy: admin._id, idempotencyKey: "status-test-rejected", requestHash: "c".repeat(64), status: "rejected", rejectedBy: admin._id, rejectedAt: new Date() });
  await assert.rejects(invalidRejected.validate(), /Rejected payments require/);
});

test("verifies once and rejects only with a reason, writing exactly one transition event", async () => {
  const verifyCreated = await createPayment();
  const verifyId = verifyCreated.body.payment._id;
  const verified = await request(app).patch(`/api/admin/finance/payments/${verifyId}/verify`).set(auth(admin)).send({});
  assert.equal(verified.status, 200);
  assert.equal(verified.body.payment.status, "verified");
  assert.equal(verified.body.payment.verifiedBy._id || verified.body.payment.verifiedBy, admin._id.toString());
  const duplicateVerify = await request(app).patch(`/api/admin/finance/payments/${verifyId}/verify`).set(auth(admin)).send({});
  assert.equal(duplicateVerify.status, 409);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: verifyId, action: "verified" }), 1);

  const rejectCreated = await createPayment(createBody({ category: "service_fee" }));
  const rejectId = rejectCreated.body.payment._id;
  const missingReason = await request(app).patch(`/api/admin/finance/payments/${rejectId}/reject`).set(auth(admin)).send({ reason: "  " });
  assert.equal(missingReason.status, 400);
  const rejected = await request(app).patch(`/api/admin/finance/payments/${rejectId}/reject`).set(auth(admin)).send({ reason: "Receipt could not be confirmed." });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.payment.status, "rejected");
  assert.equal(rejected.body.payment.rejectionReason, "Receipt could not be confirmed.");
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: rejectId, action: "rejected" }), 1);
});

test("concurrent verification and rejection commit only one terminal transition and event", async () => {
  const created = await createPayment();
  const id = created.body.payment._id;
  const results = await Promise.all([
    request(app).patch(`/api/admin/finance/payments/${id}/verify`).set(auth(admin)).send({}),
    request(app).patch(`/api/admin/finance/payments/${id}/reject`).set(auth(admin)).send({ reason: "Concurrent review test." }),
  ]);
  assert.equal(results.filter((item) => item.status === 200).length, 1);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: id, action: { $in: ["verified", "rejected"] } }), 1);
});

test("transition session-start failures are handled without changing the payment", async () => {
  const created = await createPayment();
  const id = created.body.payment._id;
  const originalStartSession = mongoose.startSession;
  mongoose.startSession = async () => { throw new Error("injected session startup failure"); };
  try {
    const response = await request(app).patch(`/api/admin/finance/payments/${id}/verify`).set(auth(admin)).send({});
    assert.equal(response.status, 500);
    assert.equal(response.body.code, "SERVER_ERROR");
    const payment = await ManualPayment.findById(id).lean();
    assert.equal(payment.status, "pending");
    assert.equal(await ManualPaymentAuditEvent.countDocuments({ paymentId: id }), 1);
  } finally {
    mongoose.startSession = originalStartSession;
  }
});

test("only verified records count and aggregation remains exact above Number.MAX_SAFE_INTEGER", async () => {
  const createdAt = new Date();
  const bulk = Array.from({ length: 901 }, (_, index) => ({
    category: "commission",
    amountCents: mongoose.Types.Decimal128.fromString("10000000000000"),
    currency: "USD",
    status: "verified",
    reference: `HR-MP-EXACT-${index}`,
    description: "Exact aggregate precision fixture",
    paymentDate: new Date("2026-12-01T00:00:00.000Z"),
    recordedBy: admin._id,
    verifiedBy: admin._id,
    verifiedAt: createdAt,
    idempotencyKey: `exact-aggregate-key-${index}`,
    requestHash: "d".repeat(64),
  }));
  await ManualPayment.create(bulk);
  await ManualFinanceLedgerState.create({ key: "global", totalCents: mongoose.Types.Decimal128.fromString("9010000000000000") });
  const service = await createPayment(createBody({ category: "service_fee", amount: "2.09" }));
  const pending = await createPayment(createBody({ category: "subscription", amount: "50.00" }));
  await request(app).patch(`/api/admin/finance/payments/${service.body.payment._id}/verify`).set(auth(admin)).send({});
  await request(app).patch(`/api/admin/finance/payments/${pending.body.payment._id}/reject`).set(auth(admin)).send({ reason: "Not a valid subscription receipt." });
  const summary = await request(app).get("/api/admin/finance/summary").set(auth(admin));
  assert.equal(summary.status, 200);
  assert.equal(summary.body.revenue.commissionCents, "9010000000000000");
  assert.equal(summary.body.revenue.serviceFeeCents, "209");
  assert.equal(summary.body.revenue.totalCents, "9010000000000209");
  assert.equal(summary.body.statuses.verified.count, "902");
  assert.equal(summary.body.statuses.rejected.count, "1");
  assert.equal(summary.body.statuses.pending.count, "0");
});

test("rejects ledger reservation beyond the exact aggregate ceiling without partial writes", async () => {
  await ManualFinanceLedgerState.create({ key: "global", totalCents: mongoose.Types.Decimal128.fromString("999999999999999999999999999999") });
  const response = await createPayment(createBody({ amount: "0.01" }));
  assert.equal(response.status, 409);
  assert.equal(response.body.code, "FINANCE_LEDGER_LIMIT_REACHED");
  assert.equal(await ManualPayment.countDocuments({}), 0);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({}), 0);
});

test("lists with filters and pagination and returns audit history only for existing payments", async () => {
  const created = await createPayment(createBody({ category: "subscription" }));
  const response = await request(app).get("/api/admin/finance/payments?category=subscription&status=pending&page=1&limit=1&search=finance").set(auth(admin));
  assert.equal(response.status, 200);
  assert.equal(response.body.payments.length, 1);
  assert.equal(response.body.pagination.total, "1");
  assert.equal(response.body.pagination.totalPages, "1");
  const audit = await request(app).get(`/api/admin/finance/payments/${created.body.payment._id}/audit`).set(auth(admin));
  assert.equal(audit.status, 200);
  assert.equal(audit.body.events.length, 1);
  const missing = await request(app).get(`/api/admin/finance/payments/${new mongoose.Types.ObjectId()}/audit`).set(auth(admin));
  assert.equal(missing.status, 404);
});

test("pagination total pages are calculated exactly above Number.MAX_SAFE_INTEGER", () => {
  assert.equal(exactTotalPages("9007199254740993", 20), "450359962737050");
});

const assertFinanceMutationBlocked = (operation) => assert.rejects(
  operation,
  (error) => error?.code === "MANUAL_FINANCE_MUTATION_BLOCKED",
);

test("audit events reject update, replacement, delete, and bulk mutation operations", async () => {
  const created = await createPayment();
  const event = await ManualPaymentAuditEvent.findOne({ paymentId: created.body.payment._id });
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.updateOne({ _id: event._id }, { $set: { reason: "changed" } }));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.updateMany({}, { $set: { reason: "changed" } }));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.findOneAndUpdate({ _id: event._id }, { $set: { reason: "changed" } }));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.replaceOne({ _id: event._id }, event.toObject()));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.findOneAndReplace({ _id: event._id }, event.toObject()));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.deleteOne({ _id: event._id }));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.deleteMany({}));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.findOneAndDelete({ _id: event._id }));
  await assertFinanceMutationBlocked(ManualPaymentAuditEvent.bulkWrite([{ deleteOne: { filter: { _id: event._id } } }]));
});

test("payment model rejects ordinary query and bulk mutations that could bypass status invariants", async () => {
  const created = await createPayment();
  const id = created.body.payment._id;
  const invalidUpdate = { $set: { status: "verified", verifiedBy: null, verifiedAt: null, rejectedBy: admin._id, rejectionReason: "invalid" } };
  await assert.rejects(ManualPayment.updateOne({ _id: id }, invalidUpdate), /validated document saves/);
  await assert.rejects(ManualPayment.updateMany({}, invalidUpdate), /validated document saves/);
  await assert.rejects(ManualPayment.findOneAndUpdate({ _id: id }, invalidUpdate), /validated document saves/);
  await assert.rejects(ManualPayment.replaceOne({ _id: id }, { ...created.body.payment, status: "verified" }), /validated document saves/);
  await assert.rejects(ManualPayment.findOneAndReplace({ _id: id }, { ...created.body.payment, status: "verified" }), /validated document saves/);
  await assert.rejects(ManualPayment.findOneAndDelete({ _id: id }), /validated document saves/);
  await assert.rejects(ManualPayment.deleteOne({ _id: id }), /validated document saves/);
  await assert.rejects(ManualPayment.deleteMany({}), /validated document saves/);
  await assertFinanceMutationBlocked(ManualPayment.bulkWrite([{ updateOne: { filter: { _id: id }, update: invalidUpdate } }]));
  const stillPending = await ManualPayment.findById(id).lean();
  assert.equal(stillPending.status, "pending");
  assert.equal(stillPending.verifiedBy, null);
  assert.equal(stillPending.rejectedBy, null);
});

test("concurrent distinct creates cannot reserve beyond the exact ledger ceiling", async () => {
  const startingTotal = (BigInt(LEDGER_CEILING) - 100n).toString();
  await ManualFinanceLedgerState.create({ key: "global", totalCents: mongoose.Types.Decimal128.fromString(startingTotal) });
  const [first, second] = await Promise.all([
    createPayment(createBody({ amount: "1.00" }), "finance-cap-race-one"),
    createPayment(createBody({ amount: "1.00" }), "finance-cap-race-two"),
  ]);
  assert.equal([first, second].filter((item) => item.status === 201).length, 1);
  assert.equal([first, second].filter((item) => item.status === 409 && item.body.code === "FINANCE_LEDGER_LIMIT_REACHED").length, 1);
  const ledger = await ManualFinanceLedgerState.findOne({ key: "global" }).lean();
  assert.equal(ledger.totalCents.toString(), LEDGER_CEILING);
  assert.equal(await ManualPayment.countDocuments({}), 1);
  assert.equal(await ManualPaymentAuditEvent.countDocuments({ action: "created" }), 1);
});

test("audit insertion failure rolls back staged payment and ledger reservation", async () => {
  const originalCreate = ManualPaymentAuditEvent.create;
  ManualPaymentAuditEvent.create = async () => { throw new Error("injected audit insert failure"); };
  try {
    const response = await createPayment(createBody({ amount: "18.25" }), "finance-audit-rollback-new");
    assert.ok(response.status >= 500);
    assert.equal(await ManualPayment.countDocuments({}), 0);
    assert.equal(await ManualPaymentAuditEvent.countDocuments({}), 0);
    assert.equal(await ManualFinanceLedgerState.countDocuments({}), 0);
  } finally {
    ManualPaymentAuditEvent.create = originalCreate;
  }
});

test("audit insertion failure preserves a previously committed ledger total", async () => {
  await ManualFinanceLedgerState.create({ key: "global", totalCents: mongoose.Types.Decimal128.fromString("5000") });
  const originalCreate = ManualPaymentAuditEvent.create;
  ManualPaymentAuditEvent.create = async () => { throw new Error("injected audit insert failure after reservation"); };
  try {
    const response = await createPayment(createBody({ amount: "18.25" }), "finance-audit-rollback-reserved");
    assert.ok(response.status >= 500);
    assert.equal(await ManualPayment.countDocuments({}), 0);
    assert.equal(await ManualPaymentAuditEvent.countDocuments({}), 0);
    const ledger = await ManualFinanceLedgerState.findOne({ key: "global" }).lean();
    assert.equal(ledger.totalCents.toString(), "5000");
  } finally {
    ManualPaymentAuditEvent.create = originalCreate;
  }
});
