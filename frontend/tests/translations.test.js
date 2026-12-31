import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import translations from "../src/translations/translations.js";

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = join(here, "..", "src");

function flatten(obj, prefix = "", out = new Set()) {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object") flatten(value, path, out);
    else out.add(path);
  }
  return out;
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(js|jsx)$/.test(entry.name)) yield full;
  }
}

const read = (rel) => readFileSync(join(srcDir, rel), "utf8");

test("admin dashboard requests server-paginated filtered collections and renders bilingual controls", () => {
  const dashboard = read("pages/AdminDashboard.jsx");
  assert.match(dashboard, /API\.get\("\/properties\/admin\/all", \{ params:/);
  assert.match(dashboard, /API\.get\("\/auth\/users", \{ params:/);
  assert.match(dashboard, /API\.get\("\/inquiries\/agent", \{ params:/);
  assert.match(dashboard, /renderPagination\("properties"\)/);
  assert.match(dashboard, /renderPagination\("users"\)/);
  assert.match(dashboard, /renderPagination\("inquiries"\)/);
  assert.match(dashboard, /changeCollectionPage\("properties", 1\)/);
  assert.match(dashboard, /changeCollectionPage\("users", 1\)/);
  assert.match(dashboard, /changeCollectionPage\("inquiries", 1\)/);
  assert.match(dashboard, /tr\("Hore", "Previous"\)/);
  assert.match(dashboard, /tr\("Xiga", "Next"\)/);
  assert.match(dashboard, /\/properties\/\$\{id\}\/status/);
  assert.match(dashboard, /\/auth\/users\/\$\{userId\}\/status/);
  assert.match(dashboard, /\/inquiries\/\$\{id\}\/status/);
});

test("Somali and English dictionaries have identical key sets", () => {
  const so = flatten(translations.so);
  const en = flatten(translations.en);
  assert.deepEqual([...so].sort(), [...en].sort());
  for (const key of so) {
    assert.equal(typeof translations.so, "object");
    const soVal = key.split(".").reduce((c, p) => c?.[p], translations.so);
    const enVal = key.split(".").reduce((c, p) => c?.[p], translations.en);
    assert.equal(typeof soVal, "string", `so.${key} should be a string`);
    assert.equal(typeof enVal, "string", `en.${key} should be a string`);
    assert.ok(soVal.length > 0 && enVal.length > 0, `${key} must not be empty`);
  }
});

test("every static t(\"...\") key used in src exists in both languages", () => {
  const so = flatten(translations.so);
  const en = flatten(translations.en);
  const missing = [];
  for (const file of walk(srcDir)) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/\bt\("([a-zA-Z][a-zA-Z0-9_.]*)"\)/g)) {
      const key = match[1];
      if (!so.has(key) || !en.has(key)) missing.push(`${key} in ${file}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("dashboard routes include the language switcher", () => {
  assert.match(read("components/DashboardLayout.jsx"), /LanguageSwitcher/);
  assert.match(read("pages/AgentApproval.jsx"), /LanguageSwitcher/);
  assert.match(read("components/Navbar.jsx"), /LanguageSwitcher/);
});

test("language switching does not refetch Home or wipe PropertyDetails drafts", () => {
  const home = read("pages/Home.jsx");
  assert.doesNotMatch(home, /\[isEnglish\]/);
  const details = read("pages/PropertyDetails.jsx");
  assert.match(details, /\}, \[id\]\);/);
  assert.match(details, /from "\.\.\/utils\/whatsapp\.js"|formatWhatsAppNumber/);
  assert.doesNotMatch(details, /252\$\{cleaned\}/);
});

test("PropertyDetails exposes a tel link and bathroom specification", () => {
  const details = read("pages/PropertyDetails.jsx");
  assert.match(details, /href=\{`tel:/);
  assert.match(details, /details\.bathrooms/);
});

test("Home keeps an all-sale quick tab so sale apartments stay discoverable", () => {
  const home = read("pages/Home.jsx");
  assert.match(home, /handleQuickTab\("sale"\)/);
  assert.match(home, /home\.saleAllProperties/);
});

test("password-change success message flows from Profile to Login by key", () => {
  assert.match(read("pages/Profile.jsx"), /messageKey: "login\.passwordChanged"/);
  const login = read("pages/Login.jsx");
  assert.match(login, /location\.state\?\.messageKey/);
  assert.match(login, /t\(successMessage\)/);
});

test("no raw backend message passthrough or window.confirm remains in src", () => {
  const offenders = [];
  for (const file of walk(srcDir)) {
    const rel = file.replace(`${srcDir}/`, "");
    if (rel === "utils/localizedError.js" || rel === "api/axios.js") continue;
    const text = readFileSync(file, "utf8");
    if (/\.response\?\.data\?\.message/.test(text)) offenders.push(`raw message: ${rel}`);
    if (/window\.confirm/.test(text)) offenders.push(`window.confirm: ${rel}`);
  }
  assert.deepEqual(offenders, []);
});
