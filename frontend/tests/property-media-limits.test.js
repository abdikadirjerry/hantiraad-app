import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MAX_PROPERTY_IMAGES } from "../src/utils/propertyMediaLimits.js";
import { agentAccountReducer, createAgentAccountState } from "../src/utils/agentAccountContext.js";

const sourceRoot = fileURLToPath(new URL("../src/", import.meta.url));

test("property image uploads use the marketplace limit", () => {
  assert.equal(MAX_PROPERTY_IMAGES, 10);
  const dashboard = readFileSync(`${sourceRoot}/pages/AgentDashboard.jsx`, "utf8");
  assert.match(dashboard, /const maxImages = MAX_PROPERTY_IMAGES/);
});

test("account switching keeps active account data isolated", () => {
  const account = { _id: "personal", type: "personal", role: "owner", status: "active" };
  const agency = { _id: "agency", type: "agency", role: "admin", status: "active" };
  let state = agentAccountReducer(createAgentAccountState(), { type: "load-success", payload: { accounts: [account, agency] } });
  state = agentAccountReducer(state, { type: "set-scoped-data", key: "properties", value: [{ _id: "property" }], revision: state.revision });
  assert.equal(state.scopedData.properties[0]._id, "property");
  state = agentAccountReducer(state, { type: "select", accountId: "agency" });
  assert.deepEqual(state.scopedData, {});
});

test("Agent dashboard has no removed-feature panels or paywall", () => {
  const source = readFileSync(`${sourceRoot}/pages/AgentDashboard.jsx`, "utf8");
  assert.doesNotMatch(source, /subscription|PropertyFinanceAndTransfers|PropertyOperations/i);
});
