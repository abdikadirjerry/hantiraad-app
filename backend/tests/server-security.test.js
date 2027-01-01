const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const hasOriginalNodeEnv = Object.prototype.hasOwnProperty.call(
  process.env,
  "NODE_ENV",
);
const originalNodeEnv = process.env.NODE_ENV;

const hasOriginalJwtSecret = Object.prototype.hasOwnProperty.call(
  process.env,
  "JWT_SECRET",
);
const originalJwtSecret = process.env.JWT_SECRET;

const hasOriginalTrustProxy = Object.prototype.hasOwnProperty.call(
  process.env,
  "TRUST_PROXY",
);
const originalTrustProxy = process.env.TRUST_PROXY;

// Pre-define env vars before requiring server.js so dotenv.config() cannot
// inject developer-local .env values (e.g. TRUST_PROXY=1 or true).
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "hantiraad-isolated-automated-test-secret-2026";
process.env.TRUST_PROXY = "";

const { app, parseTrustProxy } = require("../server");

after(() => {
  if (hasOriginalNodeEnv) {
    process.env.NODE_ENV = originalNodeEnv;
  } else {
    delete process.env.NODE_ENV;
  }

  if (hasOriginalJwtSecret) {
    process.env.JWT_SECRET = originalJwtSecret;
  } else {
    delete process.env.JWT_SECRET;
  }

  if (hasOriginalTrustProxy) {
    process.env.TRUST_PROXY = originalTrustProxy;
  } else {
    delete process.env.TRUST_PROXY;
  }
});

test("parseTrustProxy defaults safely to false when unset, empty, or zero", () => {
  assert.equal(parseTrustProxy(undefined), false);
  assert.equal(parseTrustProxy(null), false);
  assert.equal(parseTrustProxy(""), false);
  assert.equal(parseTrustProxy("   "), false);
  assert.equal(parseTrustProxy("false"), false);
  assert.equal(parseTrustProxy("FALSE"), false);
  assert.equal(parseTrustProxy("0"), false);
});

test("parseTrustProxy accepts bounded hop counts", () => {
  assert.equal(parseTrustProxy("1"), 1);
  assert.equal(parseTrustProxy("2"), 2);
  assert.equal(parseTrustProxy("10"), 10);
});

test("parseTrustProxy accepts and normalizes subnet keywords case-insensitively", () => {
  assert.equal(parseTrustProxy("loopback"), "loopback");
  assert.equal(parseTrustProxy("LOOPBACK"), "loopback");
  assert.equal(parseTrustProxy("LinkLocal"), "linklocal");
  assert.equal(parseTrustProxy("UNIQUELOCAL"), "uniquelocal");
});

test("parseTrustProxy accepts valid IPv4, IPv6, IPv4-mapped IPv6, and CIDR ranges", () => {
  assert.equal(parseTrustProxy("127.0.0.1"), "127.0.0.1");
  assert.equal(parseTrustProxy("10.0.0.0/8"), "10.0.0.0/8");
  assert.equal(parseTrustProxy("192.168.1.0/24"), "192.168.1.0/24");
  assert.equal(parseTrustProxy("0.0.0.0/0"), "0.0.0.0/0");
  assert.equal(parseTrustProxy("127.0.0.1/32"), "127.0.0.1/32");
  assert.equal(parseTrustProxy("::1"), "::1");
  assert.equal(parseTrustProxy("::1/128"), "::1/128");
  assert.equal(parseTrustProxy("fc00::/7"), "fc00::/7");
  assert.equal(parseTrustProxy("::ffff:127.0.0.1"), "::ffff:127.0.0.1");
  assert.equal(
    parseTrustProxy("::ffff:127.0.0.1/128"),
    "::ffff:127.0.0.1/128",
  );
  assert.deepEqual(
    parseTrustProxy("LOOPBACK, 10.0.0.0/8, ::ffff:127.0.0.1"),
    ["loopback", "10.0.0.0/8", "::ffff:127.0.0.1"],
  );
});

test("parseTrustProxy rejects permissive true and out-of-range hop counts", () => {
  assert.throws(() => parseTrustProxy("true"), /unsafe for rate limiting/i);
  assert.throws(() => parseTrustProxy("TRUE"), /unsafe for rate limiting/i);
  assert.throws(() => parseTrustProxy("11"), /between 1 and 10/i);
  assert.throws(() => parseTrustProxy("-1"), /Invalid TRUST_PROXY/i);
});

test("parseTrustProxy rejects invalid IPs, invalid CIDR prefixes, and malformed tokens", () => {
  const invalidValues = [
    "999.999.999.999",
    "999.999.999.999/99",
    "127.0.0.1/33",
    "127.0.0.1/-1",
    "127.0.0.1/abc",
    "127.0.0.1/8/16",
    "127.0.0.1/",
    "::1/129",
    "::ffff:127.0.0.1/129",
    "cafe",
    ":::::",
    "1, 2",
    "loopback,",
    ",loopback",
    "loopback, , 10.0.0.1",
    "loopback, 999.0.0.1",
    "invalid-proxy",
  ];

  for (const value of invalidValues) {
    assert.throws(
      () => parseTrustProxy(value),
      /Invalid TRUST_PROXY/i,
      `Expected ${JSON.stringify(value)} to be rejected`,
    );
  }
});

test("Express app defaults trust proxy to false in isolated env", () => {
  assert.equal(app.get("trust proxy"), false);
});

test("GET /api/health is mounted before global API rate limiter", async () => {
  const response = await request(app).get("/api/health");

  // Database is not connected in this isolated unit test, so 503 is expected.
  assert.equal(response.status, 503);
  assert.equal(response.body.database, "disconnected");
  assert.equal(response.headers.ratelimit, undefined);
  assert.equal(response.headers["ratelimit-policy"], undefined);
});
