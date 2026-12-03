/**
 * Unit tests for StudyArena single sign-on helpers and the signed ecosystem API.
 *   node scripts/test-ecosystem.mjs
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { checkEnv } from "../lib/env.js";
import { PKCE_CHALLENGE, PKCE_VERIFIER, ecosystemClients, getClient, isAllowedRedirect, normaliseOrigin, pkceChallenge } from "../lib/ecosystem/clients.js";
import { STUDY_MILESTONES, STUDY_XP_DAILY_CAP, amountWithinCap, isAcceptableDay, milestoneAmount, parseTopics } from "../lib/ecosystem/study.js";
import { HEADER, MAX_SKEW_MS, signedHeaders, verifySignature } from "../lib/ecosystem/hmac.js";

let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`  ✔ ${name}`);
  } catch (error) {
    console.error(`  ✖ ${name}\n    ${error.message}`);
    process.exitCode = 1;
  }
};

const SECRET = "x".repeat(40);
const NOW = 1_800_000_000_000;
const call = { client: "studyarena", method: "POST", path: "/api/sso/token", body: '{"a":1}', now: NOW, nonce: "0123456789abcdef0123456789abcdef" };
const verifyWith = (headers, overrides = {}) =>
  verifySignature(SECRET, { headers: new Headers(headers), method: "POST", path: "/api/sso/token", body: '{"a":1}', allowedClients: ["studyarena"], now: NOW, ...overrides });

test("hmac: a correctly signed request verifies", () => {
  const r = verifyWith(signedHeaders(SECRET, call));
  assert.equal(r.ok, true);
  assert.equal(r.client, "studyarena");
});

test("hmac: tampered body, path, method or client is rejected", () => {
  const h = signedHeaders(SECRET, call);
  assert.equal(verifyWith(h, { body: '{"a":2}' }).reason, "bad_signature");
  assert.equal(verifyWith(h, { path: "/api/sso/token?x=1" }).reason, "bad_signature");
  assert.equal(verifyWith(h, { method: "PUT" }).reason, "bad_signature");
  assert.equal(verifyWith({ ...h, [HEADER.client]: "other" }, { allowedClients: ["studyarena", "other"] }).reason, "bad_signature");
});

test("hmac: wrong secret, unknown client, stale timestamp and missing headers are rejected", () => {
  assert.equal(verifyWith(signedHeaders("y".repeat(40), call)).reason, "bad_signature");
  assert.equal(verifyWith(signedHeaders(SECRET, { ...call, client: "evil" })).reason, "unknown_client");
  assert.equal(verifyWith(signedHeaders(SECRET, { ...call, now: NOW - MAX_SKEW_MS - 1 })).reason, "expired");
  assert.equal(verifyWith(signedHeaders(SECRET, { ...call, now: NOW + MAX_SKEW_MS + 1 })).reason, "expired");
  assert.equal(verifyWith({}).reason, "missing_headers");
  assert.equal(verifyWith({ ...signedHeaders(SECRET, call), [HEADER.nonce]: "short" }).reason, "bad_nonce");
});

test("hmac: refuses to verify with a missing or short secret", () => {
  const h = signedHeaders("", call);
  assert.equal(verifySignature("", { headers: new Headers(h), method: "POST", path: call.path, body: call.body, now: NOW }).reason, "not_configured");
  assert.equal(verifySignature("short", { headers: new Headers(h), method: "POST", path: call.path, body: call.body, now: NOW }).reason, "not_configured");
});

test("clients: StudyArena registered only when its URL is set; redirect matched exactly", () => {
  assert.deepEqual(ecosystemClients({}), {});
  const env = { STUDYARENA_URL: "https://studyarena.example.com/" };
  const client = getClient("studyarena", env);
  assert.equal(client.url, "https://studyarena.example.com");
  assert.equal(isAllowedRedirect(client, "https://studyarena.example.com/api/sso/callback"), true);
  assert.equal(isAllowedRedirect(client, "https://studyarena.example.com/api/sso/callback/"), false);
  assert.equal(isAllowedRedirect(client, "https://studyarena.example.com.evil.example/api/sso/callback"), false);
  assert.equal(isAllowedRedirect(client, "https://evil.example/?https://studyarena.example.com/api/sso/callback"), false);
  assert.equal(getClient("__proto__", env), null);
  assert.equal(getClient("toString", env), null);
  assert.equal(normaliseOrigin("javascript:alert(1)"), null);
});

test("pkce: S256 challenge matches RFC 7636 appendix B", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  assert.equal(pkceChallenge(verifier), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  assert.equal(pkceChallenge(verifier), createHash("sha256").update(verifier).digest("base64url"));
  assert.ok(PKCE_VERIFIER.test(verifier));
  assert.ok(PKCE_CHALLENGE.test(pkceChallenge(verifier)));
  assert.ok(!PKCE_VERIFIER.test("too-short"));
});

test("checkEnv: StudyArena settings come in pairs and need a strong secret", () => {
  const base = { NODE_ENV: "production", MONGODB_URI: "mongodb://x", BETTER_AUTH_SECRET: "q8V1n3xR0pZ7wK2mT9bL4sY6dH5cJ0aF", BETTER_AUTH_URL: "https://skillarena.example.com", CODE_RUNNER: "paiza" };
  assert.ok(checkEnv({ ...base, STUDYARENA_URL: "https://s.example.com" }).errors.some((e) => e.includes("ECOSYSTEM_API_SECRET")));
  assert.ok(checkEnv({ ...base, STUDYARENA_URL: "https://s.example.com", ECOSYSTEM_API_SECRET: "short" }).errors.some((e) => e.includes("32")));
  assert.ok(checkEnv({ ...base, STUDYARENA_URL: "http://s.example.com", ECOSYSTEM_API_SECRET: SECRET }).errors.some((e) => e.includes("https")));
  assert.deepEqual(checkEnv({ ...base, STUDYARENA_URL: "https://s.example.com", ECOSYSTEM_API_SECRET: SECRET }).errors, []);
});

test("study xp: amounts come from our table and unknown milestones are refused", () => {
  assert.equal(milestoneAmount("focus_session"), STUDY_MILESTONES.focus_session);
  assert.equal(milestoneAmount("toString"), null);
  assert.equal(milestoneAmount("__proto__"), null);
  assert.equal(milestoneAmount(5), null);
});

test("study xp: a day never earns more than the cap", () => {
  assert.equal(amountWithinCap("revision_set", 0), 10);
  assert.equal(amountWithinCap("revision_set", STUDY_XP_DAILY_CAP - 4), 4);
  assert.equal(amountWithinCap("revision_set", STUDY_XP_DAILY_CAP), 0);
  assert.equal(amountWithinCap("nope", 0), 0);
  const all = Object.values(STUDY_MILESTONES).reduce((a, b) => a + b, 0);
  assert.ok(all <= STUDY_XP_DAILY_CAP, "every milestone together fits in the cap");
});

test("study xp: days must be real and close to today", () => {
  const now = Date.parse("2026-12-03T10:00:00Z");
  assert.equal(isAcceptableDay("2026-12-03", now), true);
  assert.equal(isAcceptableDay("2026-12-02", now), true);
  assert.equal(isAcceptableDay("2026-11-20", now), false);
  assert.equal(isAcceptableDay("2027-01-01", now), false);
  assert.equal(isAcceptableDay("2026-02-30", now), false);
  assert.equal(isAcceptableDay("today", now), false);
  assert.equal(isAcceptableDay(undefined, now), false);
});

test("problems: topics are cleaned, deduplicated and limited", () => {
  assert.deepEqual(parseTopics("Graphs, dp,graphs"), ["graphs", "dp"]);
  assert.deepEqual(parseTopics("$ne,a.*,{x}"), []);
  assert.equal(parseTopics(Array.from({ length: 30 }, (_, i) => `t${i}`).join(",")).length, 12);
  assert.deepEqual(parseTopics(undefined), []);
});

console.log(`\n${passed} ecosystem tests passed${process.exitCode ? ", some failed" : ""}.`);
