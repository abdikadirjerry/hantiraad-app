import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import API from "../src/api/axios.js";
import { fetchAgentDashboardData } from "../src/api/agentDashboard.js";
import { fetchAgentAccountContexts } from "../src/api/agency.js";
import { shouldLoadAgentAccountContexts } from "../src/hooks/useAgentAccountContext.js";

const originalAdapter = API.defaults.adapter;
const originalAccountHeader = API.defaults.headers.common["x-agent-account-id"];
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
    requests.push(config);
    const data = config.url === "/inquiries/agent"
      ? { inquiries: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }, summary: {} }
      : config.url === "/properties/agent/dashboard/metrics"
        ? { accountId: "personal-1", metrics: { totalProperties: 0, totalPropertiesPrice: 0, totalSaleProperties: 0, totalSalePrice: 0, totalRentProperties: 0, totalMonthlyRentPrice: 0 } }
        : [];
    return { data, status: 200, statusText: "OK", headers: {}, config };
  };
});

afterEach(() => {
  API.defaults.adapter = originalAdapter;
  if (originalAccountHeader === undefined) {
    delete API.defaults.headers.common["x-agent-account-id"];
  } else {
    API.defaults.headers.common["x-agent-account-id"] = originalAccountHeader;
  }
  if (originalLocalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
  } else {
    delete globalThis.localStorage;
  }
});

test("global Admin loads existing Agent dashboard properties and inquiries without Agent account contexts", async () => {
  assert.equal(shouldLoadAgentAccountContexts("admin"), false);
  const source = readFileSync(
    fileURLToPath(new URL("../src/pages/AgentDashboard.jsx", import.meta.url)),
    "utf8",
  );
  assert.match(source, /useAgentAccountContext\(\{\s*enabled: shouldLoadAgentAccountContexts\(dashboardRole\)/);

  const result = await fetchAgentDashboardData({
    role: "admin",
    accountId: "stale-agent-account",
  });

  assert.deepEqual(result, {
    properties: [],
    inquiries: {
      inquiries: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      summary: {},
    },
    metrics: null,
  });
  assert.deepEqual(requests.map(({ url }) => url), [
    "/properties/agent/my-properties",
    "/inquiries/agent",
  ]);
  assert.equal(requests.some(({ url }) => url === "/agent/accounts"), false);
  assert.equal(requests[0].headers.toJSON()["x-agent-account-id"], undefined);
  assert.equal(requests[1].headers.toJSON()["x-agent-account-id"], undefined);
});

test("approved Agent initializes account contexts and scopes dashboard properties to the selected account", async () => {
  assert.equal(shouldLoadAgentAccountContexts("agent"), true);
  await fetchAgentAccountContexts();
  await fetchAgentDashboardData({ role: "agent", accountId: "personal-1" });

  assert.deepEqual(requests.map(({ url }) => url), [
    "/agent/accounts",
    "/properties/agent/my-properties",
    "/inquiries/agent",
    "/properties/agent/dashboard/metrics",
  ]);
  assert.equal(requests[1].headers.toJSON()["x-agent-account-id"], "personal-1");
  assert.equal(requests[2].headers.toJSON()["x-agent-account-id"], undefined);
  assert.equal(requests[3].headers.toJSON()["x-agent-account-id"], "personal-1");
});

test("Agency Admin remains an Agent global role and must use its selected Agency context", async () => {
  const userRole = "agent";
  const agencyMembershipRole = "admin";
  assert.equal(shouldLoadAgentAccountContexts(userRole), true);
  assert.equal(agencyMembershipRole, "admin");

  await fetchAgentDashboardData({ role: userRole, accountId: "agency-1" });

  assert.equal(requests[0].url, "/properties/agent/my-properties");
  assert.equal(requests[0].headers["x-agent-account-id"], "agency-1");
  assert.equal(requests[2].url, "/properties/agent/dashboard/metrics");
  assert.equal(requests[2].headers["x-agent-account-id"], "agency-1");
  assert.equal(requests.some(({ url }) => url === "/agent/accounts"), false);
});

test("Agent dashboard data keeps property and inquiry data when metrics are unavailable", async () => {
  API.defaults.adapter = async (config) => {
    requests.push(config);
    if (config.url === "/properties/agent/dashboard/metrics") {
      throw new Error("Metrics unavailable");
    }
    const data = config.url === "/inquiries/agent" ? { inquiries: [] } : [];
    return { data, status: 200, statusText: "OK", headers: {}, config };
  };
  const result = await fetchAgentDashboardData({ role: "agent", accountId: "personal-1" });
  assert.deepEqual(result.properties, []);
  assert.deepEqual(result.inquiries, { inquiries: [] });
  assert.equal(result.metrics, null);
});
