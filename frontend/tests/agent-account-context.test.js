import { test } from "node:test";
import assert from "node:assert/strict";

import {
  agentAccountReducer,
  createAgentAccountState,
  getInitialAccountId,
  parseAgentAccountContexts,
} from "../src/utils/agentAccountContext.js";

const personal = {
  _id: "personal-1",
  type: "personal",
  name: "Personal",
  role: "owner",
  status: "active",
};
const agency = {
  _id: "agency-1",
  type: "agency",
  name: "North Agency",
  role: "admin",
  status: "active",
};

test("account context parser keeps valid personal and Agency contexts and chooses personal by default", () => {
  const accounts = parseAgentAccountContexts({ accounts: [personal, agency] });
  assert.deepEqual(accounts, [personal, agency]);
  assert.equal(getInitialAccountId(accounts), "personal-1");
  assert.equal(getInitialAccountId([agency]), "agency-1");
  assert.equal(getInitialAccountId([{ ...personal, status: "inactive" }]), null);
  assert.equal(parseAgentAccountContexts({ accounts: "invalid" }), null);
  assert.equal(parseAgentAccountContexts({ accounts: [personal, {}] }), null);
});

test("switching account clears old scoped data and rejects late results from the previous selection", () => {
  let state = agentAccountReducer(createAgentAccountState(), {
    type: "load-success",
    payload: { accounts: [personal, agency] },
  });
  const oldRevision = state.revision;
  state = agentAccountReducer(state, {
    type: "set-scoped-data",
    key: "properties",
    value: [{ _id: "old-property" }],
    revision: oldRevision,
  });
  state = agentAccountReducer(state, {
    type: "set-scoped-data",
    key: "inquiries",
    value: [{ _id: "old-payment" }],
    revision: oldRevision,
  });
  assert.equal(state.scopedData.properties[0]._id, "old-property");

  state = agentAccountReducer(state, { type: "select", accountId: "agency-1" });
  assert.equal(state.selectedAccountId, "agency-1");
  assert.deepEqual(state.scopedData, {});
  assert.ok(state.revision > oldRevision);
  const afterSwitch = state;
  state = agentAccountReducer(state, {
    type: "set-scoped-data",
    key: "properties",
    value: { plan: "stale-personal-data" },
    revision: oldRevision,
  });
  assert.equal(state, afterSwitch);
});

test("missing and inactive selections produce localized account errors without changing context", () => {
  let state = agentAccountReducer(createAgentAccountState(), {
    type: "load-success",
    payload: { accounts: [personal, { ...agency, status: "inactive" }] },
  });
  const selected = state.selectedAccountId;
  state = agentAccountReducer(state, { type: "select", accountId: "unknown" });
  assert.equal(state.selectedAccountId, selected);
  assert.equal(state.errorKey, "errors.invalidAccountId");
  state = agentAccountReducer(state, { type: "select", accountId: "agency-1" });
  assert.equal(state.selectedAccountId, selected);
  assert.equal(state.errorKey, "errors.accountInactive");
});
