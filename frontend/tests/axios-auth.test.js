import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import API, { AUTH_UNAUTHORIZED_EVENT } from "../src/api/axios.js";
import { AUTH_TOKEN_CONFIG_KEY } from "../src/utils/authSession.js";

const originalAdapter = API.defaults.adapter;
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage",
);
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "window",
);

const createStorage = () => {
  const values = new Map();

  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
};

const restoreGlobal = (key, descriptor) => {
  if (descriptor) {
    Object.defineProperty(globalThis, key, descriptor);
  } else {
    delete globalThis[key];
  }
};

let storage;
let events;

const setStoredUser = (token) => {
  storage.setItem("user", JSON.stringify({ _id: token, token }));
};

const readStoredUser = () => {
  const saved = storage.getItem("user");
  return saved ? JSON.parse(saved) : null;
};

const startPendingRequest = async (url = "/favorites") => {
  let capturedConfig;
  let resolveAdapterReady;
  let rejectAdapter;

  const adapterReady = new Promise((resolve) => {
    resolveAdapterReady = resolve;
  });

  API.defaults.adapter = (config) => {
    capturedConfig = config;
    resolveAdapterReady();

    return new Promise((_resolve, reject) => {
      rejectAdapter = reject;
    });
  };

  const settled = API.get(url).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, error }),
  );

  await adapterReady;

  return {
    config: capturedConfig,
    settled,
    rejectWith: (status, message) => {
      const error = new Error(message || `Request failed with status ${status}`);
      error.isAxiosError = true;
      error.config = capturedConfig;
      error.response = {
        status,
        data: message ? { message } : {},
        config: capturedConfig,
      };
      rejectAdapter(error);
    },
  };
};

beforeEach(() => {
  storage = createStorage();
  events = [];

  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });

  Object.defineProperty(globalThis, "window", {
    value: {
      dispatchEvent: (event) => {
        events.push(event);
        return true;
      },
    },
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  API.defaults.adapter = originalAdapter;
  restoreGlobal("localStorage", originalLocalStorageDescriptor);
  restoreGlobal("window", originalWindowDescriptor);
});

test("stale 401 from token A does not clear a newer token B session", async () => {
  setStoredUser("token-A");
  const pending = await startPendingRequest();

  assert.equal(pending.config[AUTH_TOKEN_CONFIG_KEY], "token-A");
  assert.equal(pending.config.headers.Authorization, "Bearer token-A");

  setStoredUser("token-B");
  pending.rejectWith(401, "Invalid or expired authentication token.");

  const result = await pending.settled;

  assert.equal(result.ok, false);
  assert.deepEqual(readStoredUser(), { _id: "token-B", token: "token-B" });
  assert.equal(events.length, 0);
});

test("stale deactivated-account 403 from token A does not clear token B", async () => {
  setStoredUser("token-A");
  const pending = await startPendingRequest();

  setStoredUser("token-B");
  pending.rejectWith(403, "Your account has been deactivated.");

  const result = await pending.settled;

  assert.equal(result.ok, false);
  assert.deepEqual(readStoredUser(), { _id: "token-B", token: "token-B" });
  assert.equal(events.length, 0);
});

test("current active token receives 401 and is cleared once", async () => {
  setStoredUser("token-A");
  const first = await startPendingRequest();
  const second = await startPendingRequest("/auth/me");

  first.rejectWith(401, "Invalid or expired authentication token.");
  second.rejectWith(401, "Invalid or expired authentication token.");

  await Promise.all([first.settled, second.settled]);

  assert.equal(storage.getItem("user"), null);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, AUTH_UNAUTHORIZED_EVENT);
});

test("ordinary authorization 403 does not clear the active session", async () => {
  setStoredUser("token-A");
  const pending = await startPendingRequest();

  pending.rejectWith(403, "You do not have permission to access this resource.");

  const result = await pending.settled;

  assert.equal(result.ok, false);
  assert.deepEqual(readStoredUser(), { _id: "token-A", token: "token-A" });
  assert.equal(events.length, 0);
});

test("login 401 remains excluded from session clearing", async () => {
  setStoredUser("token-A");
  const pending = await startPendingRequest("/auth/login");

  pending.rejectWith(401, "Invalid email or password.");

  const result = await pending.settled;

  assert.equal(result.ok, false);
  assert.deepEqual(readStoredUser(), { _id: "token-A", token: "token-A" });
  assert.equal(events.length, 0);
});

test("server 500 does not clear the active session", async () => {
  setStoredUser("token-A");
  const pending = await startPendingRequest();

  pending.rejectWith(500, "Internal server error.");

  const result = await pending.settled;

  assert.equal(result.ok, false);
  assert.deepEqual(readStoredUser(), { _id: "token-A", token: "token-A" });
  assert.equal(events.length, 0);
});
