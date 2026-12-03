import "server-only";
import mongoose from "mongoose";
import { ObjectId } from "mongodb";
import { connectToDatabase } from "@/lib/db/mongoose";
import { AssessmentAttempt, ContestParticipant, Problem, Profile, ProblemSubmission, XpEvent } from "@/lib/db/models";
import { STUDY_XP_REASON, amountWithinCap, isAcceptableDay, milestoneAmount } from "@/lib/ecosystem/study";
import { awardXp } from "@/services/gamification";
import { levelProgress } from "@/lib/utils/xp";

/**
 * Data SkillArena shares with sister apps (StudyArena) over the signed
 * ecosystem API. Only what a student already sees on their own dashboard;
 * never email visibility settings, resumes, applications or recruiter data.
 */
export async function getTechnicalSummary(userId) {
  if (!ObjectId.isValid(userId)) return null;
  await connectToDatabase();
  const uid = new ObjectId(userId);

  const [user, profile, solvedIds, attempts, contests] = await Promise.all([
    mongoose.connection.collection("user").findOne({ _id: uid }, { projection: { name: 1, image: 1, role: 1, banned: 1, createdAt: 1 } }),
    Profile.findOne({ userId: uid }).lean(),
    ProblemSubmission.distinct("problemId", { userId: uid, status: "accepted" }),
    AssessmentAttempt.find({ userId: uid, status: "submitted" }, { percentage: 1, passed: 1 }).lean(),
    ContestParticipant.find({ userId: uid }, { rank: 1 }).lean(),
  ]);
  if (!user || user.banned) return null;

  const xp = profile?.xp ?? 0;
  const progress = levelProgress(xp);
  const percentages = attempts.map((a) => a.percentage ?? 0);
  const ranks = contests.map((c) => c.rank).filter((r) => typeof r === "number" && r > 0);
  const skillarenaUrl = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");

  return {
    userId,
    role: user.role ?? "student",
    name: profile?.fullName || user.name,
    avatarUrl: profile?.avatarFileId ? `${skillarenaUrl}/api/files/avatar/${userId}` : user.image ?? null,
    memberSince: user.createdAt ?? null,
    onboardingComplete: Boolean(profile?.onboardingComplete),
    academic: {
      college: profile?.college ?? null,
      degree: profile?.degree ?? null,
      department: profile?.department ?? null,
      graduationYear: profile?.graduationYear ?? null,
    },
    xp: { total: xp, level: progress.level, percent: progress.percent, toNext: progress.toNext, skillLevel: profile?.skillLevel ?? "beginner" },
    streak: { current: profile?.streak?.current ?? 0, longest: profile?.streak?.longest ?? 0, lastActivityDate: profile?.streak?.lastActivityDate ?? null },
    coding: { solved: solvedIds.length },
    assessments: {
      taken: attempts.length,
      passed: attempts.filter((a) => a.passed).length,
      average: percentages.length ? Math.round(percentages.reduce((s, p) => s + p, 0) / percentages.length) : null,
      best: percentages.length ? Math.max(...percentages) : null,
    },
    contests: { joined: contests.length, bestRank: ranks.length ? Math.min(...ranks) : null },
    skills: (profile?.skills ?? []).slice(0, 20).map((s) => ({ name: s.name, proficiency: s.proficiency ?? null, verified: Boolean(s.verified) })),
    links: { dashboard: `${skillarenaUrl}/dashboard`, profile: `${skillarenaUrl}/profile` },
  };
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Published problems for the given topics, each with whether this student has
 * solved it. Only public problem facts: never samples, hints or hidden tests.
 */
export async function listProblemsForTopics(userId, topics) {
  if (!ObjectId.isValid(userId) || topics.length === 0) return null;
  await connectToDatabase();
  const uid = new ObjectId(userId);
  const exists = await mongoose.connection.collection("user").findOne({ _id: uid }, { projection: { banned: 1 } });
  if (!exists || exists.banned) return null;

  const problems = await Problem.find({ isPublished: true, topics: { $in: topics.map((t) => new RegExp(`^${escapeRegex(t)}$`, "i")) } }, { slug: 1, title: 1, difficulty: 1, topics: 1, xpReward: 1 })
    .sort({ xpReward: 1, title: 1 })
    .limit(200)
    .lean();
  const solved = new Set((await ProblemSubmission.distinct("problemId", { userId: uid, status: "accepted", problemId: { $in: problems.map((p) => p._id) } })).map(String));
  const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  return problems.map((p) => ({
    slug: p.slug,
    title: p.title,
    difficulty: p.difficulty,
    topics: p.topics ?? [],
    xp: p.xpReward ?? 0,
    solved: solved.has(String(p._id)),
    url: `${base}/algoarena/${p.slug}`,
  }));
}

/**
 * Grants XP for a study milestone reported by StudyArena. The amount comes from
 * our own table, each milestone counts once a day, and a day never earns more
 * than the cap. Returns { awarded, amount, earnedToday, cap } or null for an
 * unknown student.
 */
export async function awardStudyMilestone(userId, { milestone, day }) {
  const amount = milestoneAmount(milestone);
  if (amount === null || !isAcceptableDay(day) || !ObjectId.isValid(userId)) return { error: "invalid" };
  await connectToDatabase();
  const uid = new ObjectId(userId);
  const user = await mongoose.connection.collection("user").findOne({ _id: uid }, { projection: { banned: 1 } });
  if (!user || user.banned) return null;

  const earnedRows = await XpEvent.find({ userId: uid, reason: STUDY_XP_REASON, refId: { $regex: `^${day}:` } }, { amount: 1, refId: 1 }).lean();
  const refId = `${day}:${milestone}`;
  if (earnedRows.some((r) => r.refId === refId)) return { awarded: false, amount: 0, earnedToday: earnedRows.reduce((s, r) => s + r.amount, 0) };
  const earnedToday = earnedRows.reduce((s, r) => s + r.amount, 0);
  const grant = amountWithinCap(milestone, earnedToday);
  if (grant <= 0) return { awarded: false, amount: 0, earnedToday };
  const result = await awardXp(userId, { amount: grant, reason: STUDY_XP_REASON, refId });
  return { awarded: result.awarded, amount: result.awarded ? grant : 0, earnedToday: earnedToday + (result.awarded ? grant : 0) };
}
