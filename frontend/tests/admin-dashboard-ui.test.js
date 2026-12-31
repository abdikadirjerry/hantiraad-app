import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file) => readFileSync(join(here, "../src", file), "utf8");

test("the five scoped Admin sections have section headings and descriptions", () => {
  const dashboard = read("pages/AdminDashboard.jsx");
  for (const section of ["overview", "properties", "agent-applications", "users", "inquiries"]) {
    const headingKey = section === "agent-applications" ? `"${section}": [` : `${section}: [`;
    assert.ok(dashboard.includes(headingKey), `missing copy for ${section}`);
    assert.ok(dashboard.includes(`activeTab === "${section}"`), `missing section ${section}`);
  }
  assert.match(dashboard, /sectionHeadings && \(/);
  assert.match(dashboard, /sectionHeadings\[0\]/);
  assert.match(dashboard, /sectionHeadings\[1\]/);
});

test("existing moderation, agent, user, and inquiry actions remain wired", () => {
  const dashboard = read("pages/AdminDashboard.jsx");
  for (const action of [
    "updateStatus(property._id, \"approved\")",
    "updateStatus(\n                                      property._id,\n                                      \"rejected\"",
    "deleteProperty(property._id)",
    "updateAgentApproval(agent, \"approved\")",
    "updateAgentApproval(agent, \"rejected\")",
    "toggleUserStatus(item)",
    "updateInquiryStatus(inquiry._id, \"contacted\")",
    "updateInquiryStatus(inquiry._id, \"closed\")",
  ]) assert.ok(dashboard.includes(action), `missing action ${action}`);
  assert.match(dashboard, /isProcessing \|\| isCurrentUser/);
});

test("existing Admin section API requests, search, filtering, and pagination remain in place", () => {
  const dashboard = read("pages/AdminDashboard.jsx");
  for (const endpoint of [
    "API.get(\"/properties/admin/all\"",
    "API.get(\"/auth/users\"",
    "API.get(\"/inquiries/agent\"",
    "API.patch(`/properties/${id}/status`",
    "API.patch(`/auth/users/${userId}/status`",
    "API.patch(`/inquiries/${id}/status`",
  ]) assert.ok(dashboard.includes(endpoint), `missing existing request ${endpoint}`);
  assert.match(dashboard, /renderPagination\("properties"\)/);
  assert.match(dashboard, /renderPagination\("users"\)/);
  assert.match(dashboard, /renderPagination\("inquiries"\)/);
  assert.match(dashboard, /filteredProperties\.length === 0/);
  assert.match(dashboard, /filteredUsers\.length === 0/);
  assert.match(dashboard, /filteredInquiries\.length === 0/);
});

test("Admin sections use responsive surfaces, readable tables and visible status treatments", () => {
  const dashboard = read("pages/AdminDashboard.jsx");
  assert.match(dashboard, /sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(dashboard, /w-full min-w-\[980px\]/);
  assert.match(dashboard, /w-full min-w-\[850px\]/);
  assert.match(dashboard, /border-amber-200 bg-amber-50 text-amber-800/);
  assert.match(dashboard, /border-emerald-200 bg-emerald-50 text-emerald-800/);
  assert.match(dashboard, /rounded-2xl border border-slate-200 bg-white/);
});

test("Admin Overview cards keep their statistics and match four icon colors to top borders", () => {
  const dashboard = read("pages/AdminDashboard.jsx");
  const overview = dashboard.slice(dashboard.indexOf("{/* OVERVIEW & CHARTS */}"), dashboard.indexOf("{activeTab === \"finance\""));
  for (const label of ["Total Properties", "Awaiting Approval", "Total Users", "Approved Properties"]) {
    assert.ok(overview.includes(label), `missing ${label}`);
  }
  for (const tone of ["sky", "amber", "violet", "emerald"]) {
    assert.match(overview, new RegExp(`border-t-${tone}-500`));
    assert.match(overview, new RegExp(`bg-${tone}-50`));
    assert.match(overview, new RegExp(`text-${tone}-(600|700)`));
  }
  for (const stat of ["stats.totalProperties", "stats.pendingCount", "users.length", "stats.approvedCount"]) {
    assert.ok(overview.includes(stat), `missing existing statistic ${stat}`);
  }
});
