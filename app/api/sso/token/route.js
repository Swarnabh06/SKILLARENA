import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/auth/guards";
import { PKCE_VERIFIER, getClient, isAllowedRedirect } from "@/lib/ecosystem/clients";
import { requireEcosystemCall } from "@/lib/ecosystem/verify";
import { SsoError, exchangeCode } from "@/services/sso";

const schema = z
  .object({
    code: z.string().min(20).max(200),
    code_verifier: z.string().regex(PKCE_VERIFIER),
    client_id: z.string().min(1).max(40),
    redirect_uri: z.string().url().max(500),
  })
  .strict();

/**
 * POST /api/sso/token — a sister app exchanges a one-time SSO code for the
 * user it was issued to. Server-to-server only: HMAC-signed, and the signing
 * client must be the client the code was issued to.
 */
export async function POST(request) {
  const { client, body, response } = await requireEcosystemCall(request);
  if (response) return response;

  let json;
  try {
    json = JSON.parse(body);
  } catch {
    return apiError(400, "Send a valid JSON body.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return apiError(422, "invalid_request");
  const data = parsed.data;
  const registered = getClient(data.client_id);
  if (data.client_id !== client || !isAllowedRedirect(registered, data.redirect_uri)) return apiError(400, "invalid_client");

  try {
    const user = await exchangeCode({ code: data.code, codeVerifier: data.code_verifier, clientId: data.client_id, redirectUri: data.redirect_uri });
    return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SsoError) return apiError(400, error.code);
    console.error("sso token exchange failed", error);
    return apiError(500, "server_error");
  }
}
