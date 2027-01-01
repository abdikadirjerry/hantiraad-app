const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (relative) => fs.readFileSync(path.join(__dirname, "..", relative), "utf8");

test("server mounts only the Global Admin manual finance API and no retired payment APIs", () => {
  const server = read("server.js");
  for (const retired of ["propertyTransactionRoutes", "subscriptionRoutes", "adminSubscriptionRoutes", "startSubscriptionExpiryWorker"]) {
    assert.doesNotMatch(server, new RegExp(retired));
  }
  assert.doesNotMatch(server, /propertyTransferRoutes|property-transfers/);
  assert.match(server, /app\.use\("\/api", verificationRoutes\)/);
  assert.match(server, /app\.use\("\/api\/admin\/finance", manualFinanceRoutes\)/);
  assert.doesNotMatch(server, /app\.use\("\/api\/agency\/finance"/);
});

test("property archive and ownership transfer are outside active release scope", () => {
  const routes = read("routes/propertyRoutes.js");
  const server = read("server.js");
  assert.doesNotMatch(routes, /archived-properties|archivedAt|archiveReason|archivedBy/);
  assert.doesNotMatch(server, /propertyTransferRoutes|property-transfers/);
});

test("agent accounts no longer read or create subscriptions, while role permissions remain", () => {
  const accounts = read("services/agentAccountService.js");
  assert.doesNotMatch(accounts, /AgentSubscription|subscriptionBilling|AGENCY_PLAN_REQUIRED/);
  assert.match(accounts, /read: \["owner", "admin", "member"\]/);
  assert.match(accounts, /property: \["owner", "admin", "member"\]/);
  assert.doesNotMatch(accounts, /financial:|billing:/);
});

test("manual finance routes require global admin authorization and do not add agency finance APIs", () => {
  const routes = read("routes/manualFinanceRoutes.js");
  const server = read("server.js");
  assert.match(routes, /router\.use\(protect, authorize\("admin"\)\)/);
  assert.match(routes, /router\.post\("\/payments"/);
  assert.match(routes, /router\.get\("\/payments"/);
  assert.match(routes, /router\.get\("\/summary"/);
  assert.match(routes, /router\.patch\("\/payments\/\:id\/verify"/);
  assert.match(routes, /router\.patch\("\/payments\/\:id\/reject"/);
  assert.doesNotMatch(server, /agency\/finance/);
});

test("manual finance index provisioning is explicit and never runs during server startup", () => {
  const server = read("server.js");
  const packageJson = JSON.parse(read("package.json"));
  const provisioner = read("scripts/provision-manual-finance-indexes.js");
  assert.equal(packageJson.scripts["provision:manual-finance-indexes"], "node scripts/provision-manual-finance-indexes.js");
  assert.doesNotMatch(server, /provision-manual-finance-indexes|createIndexes\(/);
  assert.match(provisioner, /createIndexes\(\)/);
  assert.match(provisioner, /verifyModelIndexes/);
});

test("Agency membership and contact management have no paid-plan gate", () => {
  const agency = read("routes/agencyRoutes.js");
  assert.doesNotMatch(agency, /AgentSubscription|subscriptionBilling|AGENCY_PLAN_REQUIRED|requireAgencyPlan|AGENCY_SEAT_LIMIT/);
  assert.match(agency, /const isOwner =/);
});
