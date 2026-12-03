import { createHash } from "node:crypto";

/**
 * Sister apps that may sign in through SkillArena (single sign-on) and call the
 * ecosystem API. Pure (no Next or database imports) so it can be unit-tested.
 *
 * Each client is configured from its public URL, and its only allowed SSO
 * redirect is `<url>/api/sso/callback`. Redirect URIs are compared exactly —
 * no prefixes or wildcards — so a code can never be sent anywhere else.
 */
export function ecosystemClients(env = process.env) {
  const clients = {};
  const studyUrl = normaliseOrigin(env.STUDYARENA_URL);
  if (studyUrl) {
    clients.studyarena = {
      id: "studyarena",
      name: "StudyArena",
      url: studyUrl,
      redirectUris: [`${studyUrl}/api/sso/callback`],
    };
  }
  return clients;
}

export function getClient(id, env = process.env) {
  if (typeof id !== "string") return null;
  return Object.hasOwn(ecosystemClients(env), id) ? ecosystemClients(env)[id] : null;
}

export function isAllowedRedirect(client, redirectUri) {
  return Boolean(client && typeof redirectUri === "string" && client.redirectUris.includes(redirectUri));
}

/** "https://x.vercel.app/" → "https://x.vercel.app"; anything that isn't an http(s) origin → null. */
export function normaliseOrigin(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** PKCE S256: base64url(sha256(verifier)). */
export function pkceChallenge(verifier) {
  return createHash("sha256").update(verifier).digest("base64url");
}

export const PKCE_VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
export const PKCE_CHALLENGE = /^[A-Za-z0-9\-_]{43}$/;
export const SSO_STATE = /^[A-Za-z0-9\-_]{16,128}$/;
