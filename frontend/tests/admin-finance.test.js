import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import translations from "../src/translations/translations.js";
import { formatFinanceCount, formatUsdCents } from "../src/api/adminFinance.js";
import { formatLocalDateInput } from "../src/utils/localDate.js";
import {
  buildManualFinanceHistoryParams,
  createEmptyManualFinanceFilters,
  resetManualFinanceHistory,
} from "../src/utils/manualFinanceHistory.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file) => readFileSync(join(here, "../src", file), "utf8");

test("Admin Finance is integrated only into AdminDashboard", () => {
  const admin = read("pages/AdminDashboard.jsx");
  const agent = read("pages/AgentDashboard.jsx");
  assert.match(admin, /id: "finance"/);
  assert.match(admin, /activeTab === "finance"/);
  assert.match(admin, /import\("\.\.\/components\/AdminFinance"\)/);
  assert.doesNotMatch(agent, /AdminFinance|id: "finance"/);
});

test("finance API helper uses only Global Admin endpoints and sends idempotency keys", () => {
  const api = read("api/adminFinance.js");
  assert.match(api, /const root = "\/admin\/finance"/);
  assert.match(api, /\$\{root\}\/payments/);
  assert.match(api, /\$\{root\}\/summary/);
  assert.match(api, /Idempotency-Key/);
  assert.doesNotMatch(api, /\/agency\/finance/);
});

test("finance component covers summaries, filters, pagination, retries, and review actions", () => {
  const component = read("components/AdminFinance.jsx");
  for (const expected of ["financeText.totalRevenue", "financeText.totalSubscription", "financeText.totalCommission", "financeText.totalServiceFee", "financeText.paymentHistory", "fetchManualFinanceSummary", "fetchManualPayments", "setVerifyTarget(payment)", "rejectManualPayment", "setPage"]) {
    assert.ok(component.includes(expected), `missing ${expected}`);
  }
  assert.match(component, /IDEMPOTENCY_KEY_REUSED/);
  assert.match(component, /rejectReason\.trim\(\)\.length < 3/);
  assert.match(component, /fetchManualPaymentAudit/);
  assert.match(component, /auditEvents\.map/);
  assert.match(component, /payment\.rejectionReason/);
});

test("history reset clears search, dates, category and status, returns to page one, and requests unfiltered history", () => {
  const reset = resetManualFinanceHistory();
  assert.deepEqual(reset, { filters: createEmptyManualFinanceFilters(), page: 1 });
  assert.deepEqual(reset.filters, { search: "", category: "", status: "", from: "", to: "" });
  assert.deepEqual(buildManualFinanceHistoryParams(reset.page, reset.filters), {
    page: 1,
    limit: 20,
    search: undefined,
    category: undefined,
    status: undefined,
    from: undefined,
    to: undefined,
  });

  const component = read("components/AdminFinance.jsx");
  assert.match(component, /const resetHistory = \(\) => \{[\s\S]*?setFilters\(reset\.filters\);[\s\S]*?setPage\(reset\.page\);/);
  assert.match(component, /onClick=\{resetHistory\}/);
});

test("Start Date and End Date remain visible labels when date values are selected", () => {
  const component = read("components/AdminFinance.jsx");
  assert.match(component, /<label[^>]*>\{financeText\.startDate\}\s*<input[^>]*value=\{filters\.from\}/);
  assert.match(component, /<label[^>]*>\{financeText\.endDate\}\s*<input[^>]*value=\{filters\.to\}/);
  assert.equal(translations.en.adminFinance.startDate, "Start Date");
  assert.equal(translations.en.adminFinance.endDate, "End Date");
  assert.equal(translations.so.adminFinance.startDate, "Taariikhda Bilowga");
  assert.equal(translations.so.adminFinance.endDate, "Taariikhda Dhammaadka");
});

test("history reset leaves payment review and audit actions connected", () => {
  const component = read("components/AdminFinance.jsx");
  assert.match(component, /onClick=\{\(\) => setVerifyTarget\(payment\)\}/);
  assert.match(component, /setRejectTarget\(payment\)/);
  assert.match(component, /onClick=\{\(\) => openAudit\(payment\)\}/);
  assert.match(component, /onClick=\{resetHistory\}/);
});

test("payment date input uses local calendar components", () => {
  assert.equal(formatLocalDateInput(new Date(2026, 0, 2, 0, 30)), "2026-01-02");
  assert.doesNotMatch(read("components/AdminFinance.jsx"), /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/);
});

test("USD cents and status counts format without converting large integers to Number", () => {
  assert.match(formatUsdCents("9010000000000209", "en"), /90,100,000,000,002\.09/);
  assert.equal(formatFinanceCount("9007199254740993", "en"), "9,007,199,254,740,993");
});

test("payment pagination displays exact decimal-string count metadata", () => {
  const component = read("components/AdminFinance.jsx");
  assert.match(component, /formatFinanceCount\(pagination\.total \|\| "0", language\)/);
  assert.match(component, /BigInt\(pagination\.totalPages \|\| "0"\)/);
  assert.doesNotMatch(component, /Math\.max\(pagination\.totalPages/);
});

test("finance translation dictionaries have the same required keys", () => {
  assert.deepEqual(Object.keys(translations.so.adminFinance).sort(), Object.keys(translations.en.adminFinance).sort());
  assert.equal(translations.en.adminFinance.totalRevenue, "Total Revenue");
  assert.ok(translations.so.adminFinance.rejectionReason);
});
