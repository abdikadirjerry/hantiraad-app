import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

import API from "../src/api/axios.js";
import {
  createAgentProperty,
  deleteAgentProperty,
  fetchAgentPropertyVideo,
  updateAgentProperty,
  updateAgentPropertyAvailability,
} from "../src/api/agentProperties.js";

const originalAdapter = API.defaults.adapter;
const originalCommonHeaders = { ...API.defaults.headers.common };
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let requests;

beforeEach(() => {
  requests = [];
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null },
  });
  API.defaults.headers.common["x-agent-account-id"] = "stale-agent-account";
  API.defaults.adapter = async (config) => {
    requests.push({
      method: config.method,
      url: config.url,
      headers: config.headers.toJSON(),
    });
    return { data: {}, status: 200, statusText: "OK", headers: {}, config };
  };
});

afterEach(() => {
  API.defaults.adapter = originalAdapter;
  API.defaults.headers.common = { ...originalCommonHeaders };
  if (originalLocalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
  } else {
    delete globalThis.localStorage;
  }
});

test("global Admin property CRUD, availability, and video requests omit stale account context", async () => {
  await fetchAgentPropertyVideo("admin", null, "property-1");
  await createAgentProperty("admin", null, { title: "Admin property" });
  await updateAgentProperty("admin", null, "property-1", { title: "Updated" });
  await deleteAgentProperty("admin", null, "property-1");
  await updateAgentPropertyAvailability("admin", null, "property-1", "sold");

  assert.deepEqual(
    requests.map(({ method, url }) => [method, url]),
    [
      ["get", "/properties/videos/property-1"],
      ["post", "/properties"],
      ["put", "/properties/property-1"],
      ["delete", "/properties/property-1"],
      ["patch", "/properties/property-1/availability"],
    ],
  );
  for (const request of requests) {
    assert.equal(request.headers["x-agent-account-id"], undefined);
  }
});

test("Agents, including Agency Admin members, send the selected account on each property request", async () => {
  const globalRole = "agent";
  const membershipRole = "admin";
  assert.equal(membershipRole, "admin");

  await fetchAgentPropertyVideo(globalRole, "agency-1", "property-1");
  await createAgentProperty(globalRole, "agency-1", { title: "Agency property" });
  await updateAgentProperty(globalRole, "agency-1", "property-1", { title: "Updated" });
  await deleteAgentProperty(globalRole, "agency-1", "property-1");
  await updateAgentPropertyAvailability(globalRole, "agency-1", "property-1", "sold");

  assert.equal(requests.length, 5);
  for (const request of requests) {
    assert.equal(request.headers["x-agent-account-id"], "agency-1");
  }
});

test("ordinary Agent property requests reject missing account context before sending", async () => {
  await assert.rejects(
    createAgentProperty("agent", null, { title: "Property" }),
    /selected account ID is required/i,
  );
  await assert.rejects(
    deleteAgentProperty("agent", undefined, "property-1"),
    /selected account ID is required/i,
  );
  assert.equal(requests.length, 0);
});
