import { NextResponse } from "next/server";
import { apiError } from "@/lib/auth/guards";
import { requireEcosystemCall } from "@/lib/ecosystem/verify";
import { awardStudyMilestone } from "@/services/ecosystem";

/**
 * POST /api/ecosystem/users/:userId/xp { milestone, day } — XP for a study
 * milestone done in StudyArena. SkillArena decides the amount, counts each
 * milestone once per day and stops at the daily cap. Server-to-server only.
 */
export async function POST(request, { params }) {
  const { response, body } = await requireEcosystemCall(request);
  if (response) return response;
  let input;
  try {
    input = JSON.parse(body);
  } catch {
    return apiError(400, "Invalid JSON.");
  }
  const { userId } = await params;
  const result = await awardStudyMilestone(userId, { milestone: input?.milestone, day: input?.day });
  if (result === null) return apiError(404, "User not found.");
  if (result.error) return apiError(400, "Unknown milestone or day.");
  return NextResponse.json({ result }, { headers: { "Cache-Control": "no-store" } });
}
