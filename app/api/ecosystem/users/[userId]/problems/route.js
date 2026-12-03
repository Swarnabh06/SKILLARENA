import { NextResponse } from "next/server";
import { apiError } from "@/lib/auth/guards";
import { parseTopics } from "@/lib/ecosystem/study";
import { requireEcosystemCall } from "@/lib/ecosystem/verify";
import { listProblemsForTopics } from "@/services/ecosystem";

/**
 * GET /api/ecosystem/users/:userId/problems?topics=graphs,dp — published
 * problems for those topics with this student's solved flags, for StudyArena's
 * roadmap and coding practice. Server-to-server only (HMAC-signed).
 */
export async function GET(request, { params }) {
  const { response } = await requireEcosystemCall(request);
  if (response) return response;
  const topics = parseTopics(request.nextUrl.searchParams.get("topics") ?? "");
  if (topics.length === 0) return apiError(400, "Give at least one topic.");
  const { userId } = await params;
  const problems = await listProblemsForTopics(userId, topics);
  if (!problems) return apiError(404, "User not found.");
  return NextResponse.json({ problems }, { headers: { "Cache-Control": "no-store" } });
}
