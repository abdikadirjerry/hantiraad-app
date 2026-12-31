import { test } from "node:test";
import assert from "node:assert/strict";

import { runRevisionGuardedMutation } from "../src/utils/accountContextRevision.js";

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const contextRef = () => ({
  current: { selectedAccountId: "personal-1", revision: 7 },
});

function completionCallbacks(state, kind) {
  return {
    onSuccess: () => {
      state.notifications.push(`${kind}:success`);
      if (kind === "submission") state.formReset = true;
      if (kind === "deletion") state.propertiesRemoved = true;
      state.activeTab = "list";
    },
    onError: () => state.notifications.push(`${kind}:error`),
    onFinally: ({ current }) => {
      if (current) state.loading = false;
    },
  };
}

for (const kind of ["submission", "deletion"]) {
  test(`${kind} success after account switch does not update the new account UI`, async () => {
    const ref = contextRef();
    const request = deferred();
    const state = {
      notifications: [],
      formReset: false,
      propertiesRemoved: false,
      activeTab: "add",
      loading: true,
    };
    const operation = runRevisionGuardedMutation({
      contextRef: ref,
      task: () => request.promise,
      ...completionCallbacks(state, kind),
    });

    ref.current = { selectedAccountId: "agency-1", revision: 8 };
    state.notifications = [];
    state.formReset = false;
    state.propertiesRemoved = false;
    state.activeTab = "add";
    state.loading = true;
    request.resolve({ ok: true });

    assert.equal((await operation).status, "stale");
    assert.deepEqual(state, {
      notifications: [],
      formReset: false,
      propertiesRemoved: false,
      activeTab: "add",
      loading: true,
    });
  });

  test(`${kind} failure after account switch does not publish stale errors or loading changes`, async () => {
    const ref = contextRef();
    const request = deferred();
    const state = {
      notifications: [],
      formReset: false,
      propertiesRemoved: false,
      activeTab: "add",
      loading: true,
    };
    const operation = runRevisionGuardedMutation({
      contextRef: ref,
      task: () => request.promise,
      ...completionCallbacks(state, kind),
    });

    ref.current = { selectedAccountId: "agency-1", revision: 8 };
    request.reject(new Error("Previous account failed"));

    assert.equal((await operation).status, "stale");
    assert.deepEqual(state.notifications, []);
    assert.equal(state.formReset, false);
    assert.equal(state.propertiesRemoved, false);
    assert.equal(state.activeTab, "add");
    assert.equal(state.loading, true);
  });

  test(`${kind} success and failure update the current account normally`, async () => {
    const ref = contextRef();
    const successState = {
      notifications: [],
      formReset: false,
      propertiesRemoved: false,
      activeTab: "add",
      loading: true,
    };
    const success = await runRevisionGuardedMutation({
      contextRef: ref,
      task: async (snapshot) => ({ accountId: snapshot.accountId }),
      ...completionCallbacks(successState, kind),
    });
    assert.equal(success.status, "success");
    assert.deepEqual(successState.notifications, [`${kind}:success`]);
    assert.equal(successState.activeTab, "list");
    assert.equal(successState.loading, false);

    const errorState = {
      notifications: [],
      formReset: false,
      propertiesRemoved: false,
      activeTab: "add",
      loading: true,
    };
    const failure = await runRevisionGuardedMutation({
      contextRef: ref,
      task: async () => { throw new Error("Current account failed"); },
      ...completionCallbacks(errorState, kind),
    });
    assert.equal(failure.status, "error");
    assert.deepEqual(errorState.notifications, [`${kind}:error`]);
    assert.equal(errorState.loading, false);
  });
}
