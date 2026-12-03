import { NextResponse } from "next/server";
import { apiError } from "@/lib/auth/guards";
import { requireEcosystemCall } from "@/lib/ecosystem/verify";
import { getTechnicalSummary } from "@/services/ecosystem";

/**
 * GET /api/ecosystem/users/:userId/summary — the student's SkillArena profile
 * basics and technical progress, for StudyArena's shared profile and combined
 * progress views. Server-to-server only (HMAC-signed).
 */
export async function GET(request, { params }) {
  const { response } = await requireEcosystemCall(request);
  if (response) return response;
  const { userId } = await params;
  const summary = await getTechnicalSummary(userId);
  if (!summary) return apiError(404, "User not found.");
  return NextResponse.json({ summary }, { headers: { "Cache-Control": "no-store" } });
}
