import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { formatUsdAmount } from "../src/utils/formatUsdAmount.js";

const source = (relative) => readFileSync(fileURLToPath(new URL(`../src/${relative}`, import.meta.url)), "utf8");

test("USD statistics formatting handles valid, zero, and malformed values", () => {
  assert.equal(formatUsdAmount(0, "en"), "$0.00");
  assert.equal(formatUsdAmount(1250.5, "en"), "$1,250.50");
  assert.equal(formatUsdAmount(Number.NaN, "en"), "—");
  assert.equal(formatUsdAmount(Number.POSITIVE_INFINITY, "en"), "—");
  assert.equal(formatUsdAmount(-1, "en"), "—");
});

test("Admin overview uses server aggregated property values and USD formatting", () => {
  const dashboard = source("pages/AdminDashboard.jsx");
  const route = source("../../backend/routes/propertyRoutes.js");
  assert.match(dashboard, /totalPropertiesPrice/);
  assert.match(dashboard, /totalSalePrice/);
  assert.match(dashboard, /totalMonthlyRentPrice/);
  assert.match(dashboard, /formatUsdAmount\(item\.value, language\)/);
  assert.match(route, /router\.get\(\s*"\/admin\/all"/);
  assert.match(route, /authorize\("admin"\)/);
  assert.match(route, /Property\.aggregate\(\[/);
});

test("Agent Statistics is dedicated to its navigation section and absent from other tabs", () => {
  const dashboard = source("pages/AgentDashboard.jsx");
  const metrics = source("utils/agentDashboardData.js");
  const inquirySection = dashboard.split('{activeTab === "inquiries" && (')[1];
  const statsSection = dashboard.split('{activeTab === "statistics" && dashboardRole === "agent" && currentDashboardMetrics ? (')[1];
  assert.ok(inquirySection);
  assert.ok(statsSection);
  assert.match(dashboard, /id: "statistics"/);
  for (const key of ["totalProperties", "totalPropertiesPrice", "totalSaleProperties", "totalSalePrice", "totalRentProperties", "totalMonthlyRentPrice"]) {
    assert.match(metrics, new RegExp(key));
  }
  assert.match(statsSection, /dashboardMetricCards\.map/);
  assert.match(statsSection, /formatUsdAmount\(card\.value, language\)/);
  assert.equal([...dashboard.matchAll(/dashboardMetricCards\.map/g)].length, 1);
  assert.doesNotMatch(dashboard, /Welcome to Your Agent Portal|Manage your properties, track customer inquiries/);
  assert.doesNotMatch(dashboard, /availableProperties|rejectedProperties/);
  assert.match(inquirySection, /Overview/);
  assert.match(inquirySection, /pendingInquiries/);
  assert.match(inquirySection, /contactedInquiries/);
  assert.match(inquirySection, /closedInquiries/);
  assert.doesNotMatch(inquirySection, /dashboardMetricCards\.map|totalMonthlyRentPrice/);
});

test("account switching stays available without the Account context panel", () => {
  const selector = source("components/AccountContextSelector.jsx");
  assert.match(selector, /selectAccount/);
  assert.match(selector, /onSelect\(event\.target\.value\)/);
  assert.doesNotMatch(selector, /accountContext\.label|<section/);
});
