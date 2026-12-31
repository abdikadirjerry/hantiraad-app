import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("Agent Dashboard removes the Agency section and keeps account switching", () => {
  const dashboard = read("../src/pages/AgentDashboard.jsx");
  const selector = read("../src/components/AccountContextSelector.jsx");
  const agencyApi = read("../src/api/agency.js");
  assert.doesNotMatch(dashboard, /AgencyWorkspace|id: "agency"|activeTab === "agency"/);
  assert.match(dashboard, /AccountContextSelector/);
  assert.match(selector, /onSelect\(event\.target\.value\)/);
  assert.match(agencyApi, /fetchAgentAccountContexts/);
  assert.match(agencyApi, /fetchAgencyMembers/);
});
