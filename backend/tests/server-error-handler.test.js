const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { handleError } = require("../server");
const {
  withManualFinanceLedgerDiagnosticContext,
} = require("../utils/manualFinanceDiagnosticContext");
const fs = require("node:fs");
const path = require("node:path");

const responseRecorder = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test("CastError logs only safe diagnostic metadata and keeps the generic HTTP 400 response", () => {
  const previousDiagnosticsFlag = process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
  process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = "true";
  const rawValue = "sensitive-user-id-0123456789";
  const error = new mongoose.Error.CastError("ObjectId", rawValue, "recordedBy");
  error.modelName = "ManualPayment";
  error.stack = `sensitive stack containing ${rawValue}`;

  const originalError = console.error;
  const calls = [];
  console.error = (...args) => calls.push(args);
  const response = responseRecorder();
  try {
    handleError(error, {}, response, assert.fail);
  } finally {
    console.error = originalError;
    if (previousDiagnosticsFlag === undefined) delete process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
    else process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = previousDiagnosticsFlag;
  }

  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.body, { message: "Invalid resource identifier or value." });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["MONGOOSE_CAST_ERROR", {
    code: "MONGOOSE_CAST_ERROR",
    path: "recordedBy",
    kind: "ObjectId",
    modelName: "ManualPayment",
  }]);
  assert.equal(calls[0].includes(error), false);
  assert.doesNotMatch(JSON.stringify(calls), /sensitive-user-id|sensitive stack|Authorization|Bearer|mongodb/i);
});

test("CastError diagnostics safely mark unavailable metadata as unknown", () => {
  const previousDiagnosticsFlag = process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
  process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = "true";
  const error = new mongoose.Error.CastError("ObjectId", "sensitive-value", "_id");
  const originalError = console.error;
  let logged;
  console.error = (...args) => { logged = args; };
  try {
    handleError(error, {}, responseRecorder(), assert.fail);
  } finally {
    console.error = originalError;
    if (previousDiagnosticsFlag === undefined) delete process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
    else process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = previousDiagnosticsFlag;
  }

  assert.deepEqual(logged[1], {
    code: "MONGOOSE_CAST_ERROR",
    path: "_id",
    kind: "ObjectId",
    modelName: "unknown",
  });
});

test("disabled CastError diagnostics preserve the generic HTTP 400 response and emit no diagnostic", () => {
  const previousDiagnosticsFlag = process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
  delete process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
  const originalError = console.error;
  const calls = [];
  console.error = (...args) => calls.push(args);
  const response = responseRecorder();
  try {
    handleError(new mongoose.Error.CastError("Decimal128", "sensitive-value", "totalCents"), {}, response, assert.fail);
  } finally {
    console.error = originalError;
    if (previousDiagnosticsFlag === undefined) delete process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
    else process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = previousDiagnosticsFlag;
  }

  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.body, { message: "Invalid resource identifier or value." });
  assert.deepEqual(calls, []);
});

test("ledger CastErrors include fixed operation context without logging sensitive values", async (t) => {
  const routeSource = fs.readFileSync(path.join(__dirname, "../routes/manualFinanceRoutes.js"), "utf8");
  assert.match(routeSource, /withManualFinanceLedgerDiagnosticContext\("ledger-upsert",\s*\(\)\s*=>\s*ManualFinanceLedgerState\.findOneAndUpdate/);
  assert.match(routeSource, /withManualFinanceLedgerDiagnosticContext\("ledger-reservation",\s*\(\)\s*=>\s*\{[\s\S]*?ManualFinanceLedgerState\.updateOne/);
  assert.match(routeSource, /const instrumentedQuery = instrumentReservationQuery\(reservationTrace, query\)/);

  for (const operation of ["ledger-upsert", "ledger-reservation"]) {
    await t.test(operation, async () => {
      const previousDiagnosticsFlag = process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
      process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = "true";
      const rawValue = "sensitive-decimal-123456789";
      const error = new mongoose.Error.CastError("Decimal128", rawValue, "totalCents");
      const originalError = console.error;
      const calls = [];
      console.error = (...args) => calls.push(args);
      const response = responseRecorder();
      try {
        await assert.rejects(
          withManualFinanceLedgerDiagnosticContext(operation, async () => { throw error; }),
          (caught) => caught === error,
        );
        handleError(error, {}, response, assert.fail);
      } finally {
        console.error = originalError;
        if (previousDiagnosticsFlag === undefined) delete process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS;
        else process.env.MANUAL_FINANCE_CAST_DIAGNOSTICS = previousDiagnosticsFlag;
      }

      assert.equal(response.statusCode, 400);
      assert.deepEqual(response.body, { message: "Invalid resource identifier or value." });
      assert.deepEqual(calls, [["MONGOOSE_CAST_ERROR", {
        code: "MONGOOSE_CAST_ERROR",
        path: "totalCents",
        kind: "Decimal128",
        modelName: "ManualFinanceLedgerState",
        operation,
      }]]);
      assert.doesNotMatch(JSON.stringify(calls), /sensitive-decimal|Authorization|Bearer|mongodb|stack/i);
    });
  }
});

test("non-CastError responses retain their existing status and body handling", () => {
  const duplicateResponse = responseRecorder();
  handleError({ name: "MongoServerError", code: 11000 }, {}, duplicateResponse, assert.fail);
  assert.equal(duplicateResponse.statusCode, 409);
  assert.deepEqual(duplicateResponse.body, { message: "A record with this value already exists." });

  const validationResponse = responseRecorder();
  handleError({ name: "Error", status: 422, message: "Existing validation response." }, {}, validationResponse, assert.fail);
  assert.equal(validationResponse.statusCode, 422);
  assert.deepEqual(validationResponse.body, { code: "VALIDATION_ERROR", message: "Existing validation response." });
});
