import { test } from "node:test";
import assert from "node:assert/strict";

import { runStartupSessionSync } from "../src/utils/authSession.js";

const createDeferred = () => {
  let resolve;
  let reject;

  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

const createHarness = () => {
  const state = {
    storedToken: "token-A",
    generation: 0,
    loading: true,
    user: { _id: "user-A", token: "token-A" },
    unauthorizedCalls: 0,
    finishedCalls: 0,
  };

  const capturedToken = state.storedToken;
  const capturedGeneration = state.generation;
  const request = createDeferred();

  const run = runStartupSessionSync({
    capturedToken,
    capturedGeneration,
    isMounted: () => true,
    getCurrentToken: () => state.storedToken,
    getCurrentGeneration: () => state.generation,
    fetchProfile: () => request.promise,
    onSynced: (profile) => {
      const syncedUser = { ...profile, token: capturedToken };
      state.storedToken = syncedUser.token;
      state.user = syncedUser;
    },
    onUnauthorized: () => {
      state.generation += 1;
      state.storedToken = null;
      state.user = null;
      state.loading = false;
      state.unauthorizedCalls += 1;
    },
    onFinished: () => {
      state.loading = false;
      state.finishedCalls += 1;
    },
  });

  return {
    state,
    request,
    run,
    simulateLogin: (token, user) => {
      state.generation += 1;
      state.storedToken = token;
      state.user = { ...user, token };
      state.loading = false;
    },
    simulateLogout: () => {
      state.generation += 1;
      state.storedToken = null;
      state.user = null;
      state.loading = false;
    },
  };
};

test("startup sync does not overwrite a newer login", async () => {
  const harness = createHarness();

  harness.simulateLogin("token-B", { _id: "user-B" });
  harness.request.resolve({ _id: "user-A", name: "Old User" });
  await harness.run;

  assert.equal(harness.state.storedToken, "token-B");
  assert.equal(harness.state.user._id, "user-B");
  assert.equal(harness.state.user.token, "token-B");
  assert.equal(harness.state.loading, false);
  assert.equal(harness.state.unauthorizedCalls, 0);
  assert.equal(harness.state.finishedCalls, 0);
});

test("startup sync does not reverse a newer logout", async () => {
  const harness = createHarness();

  harness.simulateLogout();
  harness.request.resolve({ _id: "user-A", name: "Old User" });
  await harness.run;

  assert.equal(harness.state.storedToken, null);
  assert.equal(harness.state.user, null);
  assert.equal(harness.state.loading, false);
  assert.equal(harness.state.unauthorizedCalls, 0);
  assert.equal(harness.state.finishedCalls, 0);
});

test("startup sync applies a normal response to the current session", async () => {
  const harness = createHarness();

  harness.request.resolve({ _id: "user-A", name: "Fresh User" });
  await harness.run;

  assert.equal(harness.state.storedToken, "token-A");
  assert.equal(harness.state.user._id, "user-A");
  assert.equal(harness.state.user.name, "Fresh User");
  assert.equal(harness.state.loading, false);
  assert.equal(harness.state.unauthorizedCalls, 0);
  assert.equal(harness.state.finishedCalls, 1);
});

test("startup sync preserves the stored session on network failure", async () => {
  const harness = createHarness();

  harness.request.reject(new Error("Network Error"));
  await harness.run;

  assert.equal(harness.state.storedToken, "token-A");
  assert.equal(harness.state.user._id, "user-A");
  assert.equal(harness.state.loading, false);
  assert.equal(harness.state.unauthorizedCalls, 0);
  assert.equal(harness.state.finishedCalls, 1);
});

test("stale startup 401 does not clear a newer login", async () => {
  const harness = createHarness();

  harness.simulateLogin("token-B", { _id: "user-B" });
  harness.request.reject({ response: { status: 401 } });
  await harness.run;

  assert.equal(harness.state.storedToken, "token-B");
  assert.equal(harness.state.user._id, "user-B");
  assert.equal(harness.state.loading, false);
  assert.equal(harness.state.unauthorizedCalls, 0);
  assert.equal(harness.state.finishedCalls, 0);
});

test("current startup 401 clears the session", async () => {
  const harness = createHarness();

  harness.request.reject({ response: { status: 401 } });
  await harness.run;

  assert.equal(harness.state.storedToken, null);
  assert.equal(harness.state.user, null);
  assert.equal(harness.state.loading, false);
  assert.equal(harness.state.unauthorizedCalls, 1);
  assert.equal(harness.state.finishedCalls, 0);
});
