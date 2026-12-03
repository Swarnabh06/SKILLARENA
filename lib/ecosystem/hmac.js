import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Signed server-to-server requests between SkillArena and its sister apps
 * (StudyArena). Pure and import-free apart from node:crypto, so it can be
 * unit-tested with plain Node. StudyArena has a TypeScript copy of this exact
 * scheme in lib/ecosystem/hmac.ts — keep the two in step.
 *
 * Headers sent with every call:
 *   x-eco-client     caller id, e.g. "studyarena"
 *   x-eco-timestamp  Unix time in milliseconds
 *   x-eco-nonce      32 hex chars, never reused (replays are refused)
 *   x-eco-signature  "v1=" + hex HMAC-SHA256 of the canonical string below
 *
 * Canonical string (newline separated):
 *   v1 · client · METHOD · path+query · timestamp · nonce · sha256(body) hex
 *
 * Browsers never hold the secret, so these endpoints can't be reached with a
 * visitor's cookies; the signature, the 5-minute clock window and the nonce
 * together stop forgery, tampering and replay.
 */
export const SIGNATURE_VERSION = "v1";
export const MAX_SKEW_MS = 5 * 60 * 1000;
export const HEADER = {
  client: "x-eco-client",
  timestamp: "x-eco-timestamp",
  nonce: "x-eco-nonce",
  signature: "x-eco-signature",
};

export function sha256Hex(value) {
  return createHash("sha256").update(value ?? "").digest("hex");
}

export function canonicalString({ client, method, path, timestamp, nonce, body }) {
  return [SIGNATURE_VERSION, client, method.toUpperCase(), path, String(timestamp), nonce, sha256Hex(body ?? "")].join("\n");
}

export function sign(secret, parts) {
  return `${SIGNATURE_VERSION}=${createHmac("sha256", secret).update(canonicalString(parts)).digest("hex")}`;
}

/** Headers for an outgoing signed request. `path` includes the query string. */
export function signedHeaders(secret, { client, method, path, body = "", now = Date.now(), nonce = randomBytes(16).toString("hex") }) {
  return {
    [HEADER.client]: client,
    [HEADER.timestamp]: String(now),
    [HEADER.nonce]: nonce,
    [HEADER.signature]: sign(secret, { client, method, path, timestamp: now, nonce, body }),
  };
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Checks a signed request. `headers` is a Headers-like object (has get()).
 * Returns { ok: true, client, nonce, timestamp } or { ok: false, reason }.
 * The caller must still record the nonce (see lib/ecosystem/verify.js) so it
 * can't be replayed inside the clock window.
 */
export function verifySignature(secret, { headers, method, path, body = "", allowedClients, now = Date.now() }) {
  if (!secret || secret.length < 32) return { ok: false, reason: "not_configured" };
  const client = headers.get(HEADER.client) ?? "";
  const timestamp = headers.get(HEADER.timestamp) ?? "";
  const nonce = headers.get(HEADER.nonce) ?? "";
  const signature = headers.get(HEADER.signature) ?? "";
  if (!client || !timestamp || !nonce || !signature) return { ok: false, reason: "missing_headers" };
  if (allowedClients && !allowedClients.includes(client)) return { ok: false, reason: "unknown_client" };
  if (!/^\d{10,16}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };
  if (!/^[a-f0-9]{32}$/.test(nonce)) return { ok: false, reason: "bad_nonce" };
  if (Math.abs(now - Number(timestamp)) > MAX_SKEW_MS) return { ok: false, reason: "expired" };
  const expected = sign(secret, { client, method, path, timestamp, nonce, body });
  if (!safeEqual(signature, expected)) return { ok: false, reason: "bad_signature" };
  return { ok: true, client, nonce, timestamp: Number(timestamp) };
}
