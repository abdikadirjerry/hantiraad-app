import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = (file) => readFileSync(join(here, "../src", file), "utf8");

test("Agent Statistics uses six distinct semantic icons with matching colored top borders", () => {
  const dashboard = source("pages/AgentDashboard.jsx");
  const metricStyles = dashboard.slice(dashboard.indexOf("const METRIC_VISUALS"), dashboard.indexOf("function SummaryCard"));
  const entries = [...metricStyles.matchAll(/(\w+): \{ icon: (\w+), accent: "bg-(\w+)-600", surface: "bg-(\w+)-50", foreground: "text-(\w+)-(\d+)" \}/g)];
  const iconNames = entries.map((match) => match[2]);
  const accentColors = entries.map((match) => match[3]);
  assert.equal(entries.length, 6);
  assert.equal(new Set(iconNames).size, 6);
  assert.equal(new Set(accentColors).size, 6);
  for (const match of entries) {
    assert.equal(match[3], match[4], `${match[1]} icon surface should match its accent color`);
    assert.equal(match[3], match[5], `${match[1]} icon foreground should match its accent color`);
    assert.ok(Number(match[6]) >= 700, `${match[1]} icon foreground should have readable contrast`);
  }
  assert.match(dashboard, /absolute inset-x-0 top-0 h-1 \$\{visual\.accent\}/);
  assert.match(dashboard, /shrink-0 rounded-xl p-3 \$\{visual\.surface\} \$\{visual\.foreground\}/);
  assert.match(dashboard, /icon=\{METRIC_VISUALS\[card\.labelKey\]\?\.icon/);
});

test("Agent Statistics has a bilingual section header above the cards", () => {
  const dashboard = source("pages/AgentDashboard.jsx");
  assert.match(dashboard, /aria-labelledby="agent-statistics-title"/);
  assert.match(dashboard, /id="agent-statistics-title"/);
  assert.match(dashboard, /t\("agentDashboardMetrics\.title"\)/);
  assert.match(dashboard, /Kaadhadhani waxay soo koobayaan waxqabadka hantidaada iyo macaamiisha\./);
  assert.match(dashboard, /These cards summarize your property and customer activity\./);
});

test("Agent navigation and property, statistics, and inquiry actions remain connected", () => {
  const dashboard = source("pages/AgentDashboard.jsx");
  for (const tab of ['id: "add"', 'id: "list"', 'id: "statistics"', 'id: "inquiries"']) {
    assert.ok(dashboard.includes(tab), `missing ${tab}`);
  }
  assert.match(dashboard, /activeTab === "add"/);
  assert.match(dashboard, /activeTab === "list"/);
  assert.match(dashboard, /activeTab === "statistics" && dashboardRole === "agent"/);
  assert.match(dashboard, /activeTab === "inquiries"/);
  assert.match(dashboard, /onSubmit=\{handleSubmit\}/);
  assert.match(dashboard, /updateAgentAvailability|updateAgentPropertyAvailability/);
  assert.match(dashboard, /handleInquiryStatus\(inquiry\._id/);
  assert.match(dashboard, /fetchAgentDashboardData/);
});

test("Customer Center keeps inquiry API, status badges, property links, and loading/error/empty states", () => {
  const inquiries = source("pages/MyInquiries.jsx");
  assert.match(inquiries, /API\.get\("\/inquiries\/my-inquiries"\)/);
  assert.match(inquiries, /STATUS_DETAILS/);
  assert.match(inquiries, /status\.className/);
  assert.match(inquiries, /to=\{`\/property\/\$\{inquiry\.property\._id\}`\}/);
  assert.match(inquiries, /Loading your inquiries/);
  assert.match(inquiries, /Unable to Load Inquiries/);
  assert.match(inquiries, /You Haven't Sent Any Inquiries Yet/);
  assert.match(inquiries, /inquiries\.map/);
  assert.match(inquiries, /sm:p-5 lg:flex-row/);
});

test("Home property type and transaction labels use distinct compact badge treatments", () => {
  const card = source("components/PropertyCard.jsx");
  assert.match(card, /property\.listingType === "rent"[\s\S]*?border-sky-100 bg-sky-50\/95 text-sky-800/);
  assert.match(card, /border-emerald-100 bg-emerald-50\/95 text-emerald-800/);
  assert.match(card, /property\.propertyCategory === "land"[\s\S]*?border-amber-100 bg-amber-50\/95 text-amber-900/);
  assert.match(card, /property\.propertyCategory === "apartment"[\s\S]*?border-violet-100 bg-violet-50\/95 text-violet-900/);
  assert.match(card, /t\("propertyCard\.rent"\)/);
  assert.match(card, /t\("propertyCard\.sale"\)/);
  assert.match(card, /t\("propertyCard\.house"\)/);
  assert.match(card, /t\("propertyCard\.apartment"\)/);
  assert.match(card, /t\("propertyCard\.land"\)/);
});
