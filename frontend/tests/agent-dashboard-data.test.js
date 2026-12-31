import { test } from "node:test";
import assert from "node:assert/strict";
import { getAgentDashboardMetricCards, getCurrentAgentDashboardMetrics, normalizeAgentDashboardMetrics, parseAgentDashboardData } from "../src/utils/agentDashboardData.js";

const sampleMetrics = {
  totalProperties: 4,
  totalPropertiesPrice: 350000,
  totalSaleProperties: 2,
  totalSalePrice: 300000,
  totalRentProperties: 2,
  totalMonthlyRentPrice: 5000,
};

test("agent dashboard metrics normalize the six marketplace statistics", () => {
  const metrics = normalizeAgentDashboardMetrics({ accountId: "account-a", metrics: sampleMetrics });
  assert.deepEqual(metrics, { accountId: "account-a", ...sampleMetrics });
  assert.deepEqual(getAgentDashboardMetricCards(metrics).map(({ labelKey }) => labelKey), [
    "totalProperties", "totalPropertiesPrice", "totalSaleProperties", "totalSalePrice", "totalRentProperties", "totalMonthlyRentPrice",
  ]);
  assert.equal(normalizeAgentDashboardMetrics({ accountId: "account-a", metrics: { totalProperties: -1 } }), null);
  assert.equal(normalizeAgentDashboardMetrics({ accountId: "account-a", metrics: { ...sampleMetrics, totalSalePrice: Number.NaN } }), null);
});

test("account scoped dashboard data clears after account or revision changes", () => {
  const state = { accountId: "a", revision: 2, metrics: { accountId: "a", ...sampleMetrics } };
  assert.equal(getCurrentAgentDashboardMetrics(state, "b", 3), null);
  assert.equal(getCurrentAgentDashboardMetrics(state, "a", 3), null);
  assert.equal(getCurrentAgentDashboardMetrics(state, "a", 2), state.metrics);
});

test("property and inquiry data parsing remains available when metrics are valid", () => {
  const properties = [{ _id: "p1" }];
  const inquiries = [{ _id: "i1" }];
  assert.deepEqual(parseAgentDashboardData(properties, { inquiries }, { accountId: "a", metrics: sampleMetrics }), {
    properties, inquiries, metrics: { accountId: "a", ...sampleMetrics },
  });
  assert.equal(parseAgentDashboardData([], null), null);
});
