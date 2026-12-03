import { ObjectId } from "mongodb";
import { NextResponse, connection } from "next/server";
import { getAuth } from "@/lib/auth/auth";
import { apiError } from "@/lib/auth/guards";
import { connectToDatabase } from "@/lib/db/mongoose";
import { Profile } from "@/lib/db/models";
import { PKCE_CHALLENGE, SSO_STATE, getClient, isAllowedRedirect } from "@/lib/ecosystem/clients";
import { isDatabaseConfigured } from "@/lib/utils/dataMode";
import { limitOrNull } from "@/lib/utils/rateLimit";
import { issueCode } from "@/services/sso";

/**
 * GET /api/sso/authorize — single sign-on into a sister app (StudyArena).
 *   ?client_id=studyarena&redirect_uri=<exact registered callback>&state=…&code_challenge=…&code_challenge_method=S256
 *
 * Signed out → /login, then back here. Setup step not done → /onboarding, then
 * back here. Otherwise a one-time code (60 s) is sent to the registered
 * callback, which exchanges it server-to-server at /api/sso/token.
 * An unknown client or redirect URI never redirects (no open redirect).
 */
function back(redirectUri, params) {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request) {
  await connection();
  if (!isDatabaseConfigured()) return apiError(503, "Sign-in needs a connected database. The site is in demo mode.");

  const params = request.nextUrl.searchParams;
  const client = getClient(params.get("client_id"));
  const redirectUri = params.get("redirect_uri");
  if (!client || !isAllowedRedirect(client, redirectUri)) return apiError(400, "Unknown app or redirect address.");

  const state = params.get("state") ?? "";
  const challenge = params.get("code_challenge") ?? "";
  if (!SSO_STATE.test(state)) return apiError(400, "Missing or invalid state.");
  if (params.get("code_challenge_method") !== "S256" || !PKCE_CHALLENGE.test(challenge)) {
    return back(redirectUri, { error: "invalid_request", state });
  }

  const here = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session?.user) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", here);
    return NextResponse.redirect(login);
  }
  if (session.user.banned) return back(redirectUri, { error: "access_denied", state });

  await connectToDatabase();
  const profile = await Profile.findOne({ userId: new ObjectId(session.user.id) }, { onboardingComplete: 1 }).lean();
  if (!profile?.onboardingComplete) {
    const onboarding = new URL("/onboarding", request.url);
    onboarding.searchParams.set("next", here);
    return NextResponse.redirect(onboarding);
  }

  const limited = await limitOrNull(`sso-authorize:${session.user.id}`, { limit: 30, windowMs: 60_000 });
  if (limited) return limited;

  const code = await issueCode({ userId: session.user.id, clientId: client.id, redirectUri, codeChallenge: challenge });
  return back(redirectUri, { code, state });
}
