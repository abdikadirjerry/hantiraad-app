const mongoose = require("mongoose");

const MODEL_NAMES = new Set();
const QUERY_MUTATIONS = new Set([
  "update",
  "updateOne",
  "updateMany",
  "replaceOne",
  "findOneAndUpdate",
  "findOneAndReplace",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
  "findOneAndRemove",
  "remove",
]);
const GUARDED_EXEC = Symbol.for("hantiraad.manualFinance.guardedQueryExec");
const GUARDED_AGGREGATE_EXEC = Symbol.for(
  "hantiraad.manualFinance.guardedAggregateExec",
);
const blockedError = () =>
  Object.assign(
    new Error(
      "Manual finance records must use validated document saves and transactional finance routes.",
    ),
    { code: "MANUAL_FINANCE_MUTATION_BLOCKED" },
  );

function installQueryExecutionGuard() {
  const queryPrototype = mongoose.Query.prototype;
  if (queryPrototype[GUARDED_EXEC]) return;

  const originalExec = queryPrototype.exec;
  Object.defineProperty(queryPrototype, GUARDED_EXEC, { value: true });
  queryPrototype.exec = function guardedFinanceQueryExec(...args) {
    if (
      MODEL_NAMES.has(this.model?.modelName) &&
      QUERY_MUTATIONS.has(this.op)
    ) {
      throw blockedError();
    }
    return originalExec.apply(this, args);
  };

  const aggregatePrototype = mongoose.Aggregate.prototype;
  if (!aggregatePrototype[GUARDED_AGGREGATE_EXEC]) {
    const originalAggregateExec = aggregatePrototype.exec;
    Object.defineProperty(aggregatePrototype, GUARDED_AGGREGATE_EXEC, {
      value: true,
    });
    aggregatePrototype.exec = function guardedFinanceAggregateExec(...args) {
      const modelName = this._model?.modelName;
      const hasWriteStage = this._pipeline?.some(
        (stage) => stage && ("$out" in stage || "$merge" in stage),
      );
      if (MODEL_NAMES.has(modelName) && hasWriteStage) throw blockedError();
      return originalAggregateExec.apply(this, args);
    };
  }
}

function rejectBulkMethod(model, methodName) {
  model[methodName] = function rejectManualFinanceBulkMutation() {
    return Promise.reject(blockedError());
  };
}

function protectManualFinanceMutations(model) {
  MODEL_NAMES.add(model.modelName);
  installQueryExecutionGuard();

  for (const methodName of ["bulkWrite", "bulkSave", "insertMany"]) {
    rejectBulkMethod(model, methodName);
  }

  const originalSave = model.prototype.save;
  const guardedSave = function saveManualFinanceDocument(options, ...args) {
    if (
      options?.validateBeforeSave === false ||
      options?.middleware === false ||
      options?.middleware?.pre === false
    ) {
      return Promise.reject(blockedError());
    }
    return originalSave.call(this, options, ...args);
  };
  model.prototype.save = guardedSave;
  // Model.create() calls the Mongoose $save alias directly, so guard that alias too.
  model.prototype.$save = guardedSave;

  return model;
}

module.exports = protectManualFinanceMutations;
