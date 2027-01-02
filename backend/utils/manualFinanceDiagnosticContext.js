const mongoose = require("mongoose");

const CONTEXTS = new WeakMap();
const LEDGER_OPERATIONS = new Set(["ledger-upsert", "ledger-reservation"]);
const ACTIVE_RESERVATIONS = new Set();
const MONITORED_CLIENTS = new WeakSet();
const DIAGNOSTIC_ENV = "MANUAL_FINANCE_CAST_DIAGNOSTICS";
const LEDGER_MODEL_NAME = "ManualFinanceLedgerState";
let reservationDiagnosticClaimed = false;

const diagnosticsEnabled = () => process.env[DIAGNOSTIC_ENV] === "true";

function emit(stage, outcome, detail = {}) {
  try {
    console.info("MANUAL_FINANCE_CAST_DIAGNOSTIC", {
      ...detail,
      operation: "ledger-reservation",
      stage,
      outcome,
    });
  } catch {
    // Diagnostics must never affect a finance transaction.
  }
}

function typeMetadata(value, prefix) {
  const constructorName =
    value != null && typeof value === "object"
      ? value.constructor?.name || "unknown"
      : "none";
  const bsonType =
    value != null &&
    typeof value === "object" &&
    typeof value._bsontype === "string"
      ? value._bsontype
      : "none";
  return {
    [`${prefix}JsType`]: typeof value,
    [`${prefix}Constructor`]: constructorName,
    [`${prefix}BsonType`]: bsonType,
  };
}

function createReservationTrace({ model, session, logger = emit }) {
  const safeLogger = (...args) => {
    try {
      logger(...args);
    } catch {
      /* Diagnostics must not affect the query. */
    }
  };
  const trace = {
    modelName: LEDGER_MODEL_NAME,
    collectionName: model.collection.collectionName || model.collection.name,
    sessionId: session?.id,
    requestIds: new Set(),
    dispatchOccurred: false,
    active: true,
    logger: safeLogger,
  };
  ACTIVE_RESERVATIONS.add(trace);
  safeLogger("runtime-metadata", "available", {
    nodeVersion: process.version,
    mongooseVersion: mongoose.version,
    schemaPathInstance: model.schema.path("totalCents")?.instance || "unknown",
  });
  return trace;
}

function beginManualFinanceReservationTrace(details) {
  if (!diagnosticsEnabled() || reservationDiagnosticClaimed) return null;
  reservationDiagnosticClaimed = true;
  return createReservationTrace(details);
}

function reportQueryConstruction(trace, outcome) {
  if (trace) trace.logger("reservation-query-construction", outcome);
}

function reportReservationOperandTypes(trace, filterOperand, updateOperand) {
  if (!trace) return;
  trace.logger("reservation-operand-types", "available", {
    ...typeMetadata(filterOperand, "filterOperand"),
    ...typeMetadata(updateOperand, "updateOperand"),
  });
}

function instrumentReservationQuery(trace, query) {
  if (!trace) return query;

  for (const [methodName, stage] of [
    ["cast", "reservation-filter-casting"],
    ["_castUpdate", "reservation-update-casting"],
  ]) {
    const original = query[methodName];
    if (typeof original !== "function") continue;
    query[methodName] = function instrumentedManualFinanceCast(...args) {
      trace.logger(stage, "started");
      try {
        const result = Reflect.apply(original, this, args);
        trace.logger(stage, "passed");
        return result;
      } catch (error) {
        trace.logger(stage, "failed");
        throw error;
      }
    };
  }

  return query;
}

function reportQueryExecution(trace, outcome) {
  if (!trace) return;
  trace.logger("reservation-query-middleware-execution", outcome, {
    driverDispatchOccurred: trace.dispatchOccurred,
  });
}

function binaryBytes(binary) {
  if (!binary || !Buffer.isBuffer(binary.buffer)) return null;
  const length = Number.isInteger(binary.position)
    ? binary.position
    : binary.buffer.length;
  return binary.buffer.subarray(0, length);
}

function sameSessionId(expected, actual) {
  if (expected === actual) return expected != null;
  const expectedBytes = binaryBytes(expected?.id);
  const actualBytes = binaryBytes(actual?.id);
  return Boolean(
    expectedBytes && actualBytes && expectedBytes.equals(actualBytes),
  );
}

function matchingReservationTrace(event) {
  const command = event?.command;
  if (event?.commandName !== "update" || typeof command?.update !== "string")
    return null;

  for (const trace of ACTIVE_RESERVATIONS) {
    if (
      trace.active &&
      command.update === trace.collectionName &&
      sameSessionId(trace.sessionId, command.lsid)
    ) {
      return trace;
    }
  }
  return null;
}

function handleManualFinanceCommandEvent(event) {
  if (event?.name === "commandStarted") {
    const trace = matchingReservationTrace(event);
    if (!trace) return;
    trace.dispatchOccurred = true;
    trace.requestIds.add(event.requestId);
    trace.logger("mongodb-driver-dispatch", "occurred", {
      driverDispatchOccurred: true,
    });
    return;
  }

  if (event?.name !== "commandSucceeded" && event?.name !== "commandFailed")
    return;
  if (event.commandName !== "update") return;

  for (const trace of ACTIVE_RESERVATIONS) {
    if (!trace.active || !trace.requestIds.has(event.requestId)) continue;
    trace.requestIds.delete(event.requestId);
    trace.logger(
      "mongodb-driver-server-response",
      event.name === "commandSucceeded" ? "succeeded" : "failed",
      {
        driverDispatchOccurred: true,
      },
    );
    return;
  }
}

function installManualFinanceCommandMonitoring(client) {
  if (!diagnosticsEnabled() || !client || MONITORED_CLIENTS.has(client))
    return false;
  MONITORED_CLIENTS.add(client);
  client.on("commandStarted", handleManualFinanceCommandEvent);
  client.on("commandSucceeded", handleManualFinanceCommandEvent);
  client.on("commandFailed", handleManualFinanceCommandEvent);
  return true;
}

function finishReservationTrace(trace) {
  if (!trace) return;
  trace.active = false;
  ACTIVE_RESERVATIONS.delete(trace);
}

async function withManualFinanceLedgerDiagnosticContext(operation, run) {
  if (!LEDGER_OPERATIONS.has(operation)) {
    throw new TypeError("Unknown Manual Finance ledger diagnostic operation.");
  }

  try {
    return await run();
  } catch (error) {
    if (error && (typeof error === "object" || typeof error === "function")) {
      CONTEXTS.set(error, { modelName: LEDGER_MODEL_NAME, operation });
    }
    throw error;
  }
}

const getManualFinanceDiagnosticContext = (error) =>
  CONTEXTS.get(error) || null;

module.exports = {
  beginManualFinanceReservationTrace,
  createReservationTrace,
  finishReservationTrace,
  getManualFinanceDiagnosticContext,
  handleManualFinanceCommandEvent,
  installManualFinanceCommandMonitoring,
  instrumentReservationQuery,
  reportQueryConstruction,
  reportQueryExecution,
  reportReservationOperandTypes,
  withManualFinanceLedgerDiagnosticContext,
};
