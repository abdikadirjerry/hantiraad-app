import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = (file) => readFileSync(join(here, "../src", file), "utf8");

test("only the Global Admin dashboard exposes manual finance navigation", () => {
  const agent = src("pages/AgentDashboard.jsx");
  const admin = src("pages/AdminDashboard.jsx");
  assert.doesNotMatch(agent, /PropertyFinanceAndTransfers|AgentSubscriptionPanel|id: "subscription"|id: "property-finance"/);
  assert.match(admin, /id: "finance"/);
  assert.match(admin, /activeTab === "finance"/);
  assert.doesNotMatch(admin, /FinancialDashboard|AdminSubscriptionPanel|id: "subscriptions"/);
  assert.doesNotMatch(agent, /AdminFinance|id: "finance"/);
});

test("property archive and ownership transfer are absent from active UI and API", () => {
  const agent = src("pages/AgentDashboard.jsx");
  const server = readFileSync(join(here, "../../backend/server.js"), "utf8");
  assert.doesNotMatch(agent, /property-operations|PropertyOperations|PropertyFinanceAndTransfers/);
  assert.doesNotMatch(server, /propertyTransferRoutes|propertyTransactionRoutes|subscriptionRoutes|financialRoutes/);
  assert.match(server, /manualFinanceRoutes/);
  assert.doesNotMatch(server, /agency\/finance/);
});

test("Agent Statistics has a dedicated section and Admin Overview statistics remain active", () => {
  const agent = src("pages/AgentDashboard.jsx");
  const admin = src("pages/AdminDashboard.jsx");
  assert.match(agent, /id: "statistics"/);
  assert.match(agent, /activeTab === "statistics" && dashboardRole === "agent"/);
  assert.doesNotMatch(agent, /AgencyWorkspace|id: "agency"|activeTab === "agency"/);
  assert.doesNotMatch(admin, /AdminVerificationPanel|id: "verification"|activeTab === "verification"/);
  assert.match(admin, /totalPropertiesPrice/);
  assert.match(admin, /totalSalePrice/);
  assert.match(admin, /totalMonthlyRentPrice/);
});

test("verification backend routes and agent request helper remain available", () => {
  const server = readFileSync(join(here, "../../backend/server.js"), "utf8");
  const routes = readFileSync(join(here, "../../backend/routes/verificationRoutes.js"), "utf8");
  const api = src("api/verification.js");
  assert.match(server, /app\.use\("\/api", verificationRoutes\)/);
  assert.match(routes, /\/admin\/verification-requests/);
  assert.match(routes, /\/verification-requests/);
  assert.match(api, /requestVerificationBadge/);
  assert.doesNotMatch(api, /fetchAdminVerificationRequests|reviewUserVerification/);
});
