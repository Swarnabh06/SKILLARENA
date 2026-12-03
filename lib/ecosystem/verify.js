import "server-only";
import { apiError } from "@/lib/auth/guards";
import { connectToDatabase } from "@/lib/db/mongoose";
import { EcosystemNonce } from "@/lib/db/models";
import { isDatabaseConfigured } from "@/lib/utils/dataMode";
import { limitOrNull } from "@/lib/utils/rateLimit";
import { ecosystemClients } from "./clients";
import { MAX_SKEW_MS, verifySignature } from "./hmac";

/**
 * Guard for ecosystem API Route Handlers (server-to-server, HMAC-signed).
 * Returns { client, body } (body is the raw text) or { response } to return as-is.
 *
 *   const { client, body, response } = await requireEcosystemCall(request);
 *   if (response) return response;
 */
export async function requireEcosystemCall(request) {
  if (!isDatabaseConfigured()) return { response: apiError(503, "Not available in demo mode.") };
  const secret = process.env.ECOSYSTEM_API_SECRET;
  if (!secret) return { response: apiError(404, "Not found.") };

  const body = request.method === "GET" || request.method === "HEAD" ? "" : await request.text();
  if (body.length > 64 * 1024) return { response: apiError(413, "Request body too large.") };

  const { pathname, search } = request.nextUrl;
  const result = verifySignature(secret, {
    headers: request.headers,
    method: request.method,
    path: `${pathname}${search}`,
    body,
    allowedClients: Object.keys(ecosystemClients()),
  });
  if (!result.ok) return { response: apiError(401, "Invalid ecosystem signature.") };

  // Each nonce is accepted once; the row outlives the clock window, then a TTL index drops it.
  await connectToDatabase();
  try {
    await EcosystemNonce.create({ _id: `${result.client}:${result.nonce}`, expiresAt: new Date(result.timestamp + MAX_SKEW_MS * 2) });
  } catch (error) {
    if (error?.code === 11000) return { response: apiError(401, "Replayed request.") };
    throw error;
  }

  const limited = await limitOrNull(`ecosystem:${result.client}`, { limit: 600, windowMs: 60_000 });
  if (limited) return { response: limited };
  return { client: result.client, body };
}
