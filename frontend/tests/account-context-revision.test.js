import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { runAccountScopedMutation } from "../src/utils/accountContextRevision.js";

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const makeContextRef = () => ({
  current: { selectedAccountId: "personal-1", revision: 4 },
});

test("successful availability response after account switch is discarded", async () => {
  const contextRef = makeContextRef();
  const request = deferred();
  let successCalls = 0;

  const operation = runAccountScopedMutation({
    contextRef,
    task: () => request.promise,
    onSuccess: () => { successCalls += 1; },
  });
  contextRef.current = { selectedAccountId: "agency-1", revision: 5 };
  request.resolve({ data: { property: { availability: "sold" } } });

  assert.equal((await operation).status, "stale");
  assert.equal(successCalls, 0);
});

test("failed availability response after account switch does not set an old-account error", async () => {
  const contextRef = makeContextRef();
  const request = deferred();
  let errorCalls = 0;

  const operation = runAccountScopedMutation({
    contextRef,
    task: () => request.promise,
    onError: () => { errorCalls += 1; },
  });
  contextRef.current = { selectedAccountId: "agency-1", revision: 5 };
  request.reject(new Error("Previous account request failed"));

  assert.equal((await operation).status, "stale");
  assert.equal(errorCalls, 0);
});

test("successful availability response updates the current account", async () => {
  const contextRef = makeContextRef();
  let updatedValue;
  let settledCurrent = false;

  const result = await runAccountScopedMutation({
    contextRef,
    task: async (snapshot) => ({
      accountId: snapshot.accountId,
      availability: "rented",
    }),
    onSuccess: (response) => { updatedValue = response.availability; },
    onFinally: ({ current }) => { settledCurrent = current; },
  });

  assert.equal(result.status, "success");
  assert.equal(updatedValue, "rented");
  assert.equal(settledCurrent, true);
});

test("account switch clears availability feedback before selecting the new context", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/pages/AgentDashboard.jsx", import.meta.url)),
    "utf8",
  );
  const switchStart = source.indexOf("const handleAccountSelect = useCallback");
  const switchEnd = source.indexOf("// FORM VALIDATION", switchStart);
  const switchHandler = source.slice(switchStart, switchEnd);

  assert.match(switchHandler, /setAvailabilityMessage\(\{ type: "", so: "", en: "" \}\)/);
  assert.match(switchHandler, /accountContextRef\.current = \{/);
  assert.match(switchHandler, /selectAccount\(accountId\)/);
  assert.match(source, /await runRevisionGuardedMutation\(\{/);
});
