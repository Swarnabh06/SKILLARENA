/**
 * Study milestones StudyArena may report for XP. Pure (no database), so the
 * rules are unit-tested and the amounts live here, never in the request:
 * a caller names a milestone and a day and SkillArena decides the XP.
 *
 * Each milestone counts once per user per day (the xp_events unique index on
 * reason + refId enforces it), and one day's study XP never passes the cap.
 */
export const STUDY_MILESTONES = Object.freeze({
  focus_session: 5,
  revision_set: 10,
  roadmap_topic: 10,
  topic_note: 5,
});

export const STUDY_XP_DAILY_CAP = 40;
export const STUDY_XP_REASON = "study_milestone";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day within one day of `now` (the student's clock can differ from ours by a timezone). */
export function isAcceptableDay(day, now = Date.now()) {
  if (typeof day !== "string" || !DAY.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== day) return false;
  return Math.abs(t - now) <= 2 * 24 * 60 * 60 * 1000;
}

export function milestoneAmount(milestone) {
  return typeof milestone === "string" && Object.hasOwn(STUDY_MILESTONES, milestone) ? STUDY_MILESTONES[milestone] : null;
}

/** XP to grant for a milestone given what that day already earned (0 when the cap is reached). */
export function amountWithinCap(milestone, earnedToday) {
  const amount = milestoneAmount(milestone);
  if (amount === null) return 0;
  return Math.max(0, Math.min(amount, STUDY_XP_DAILY_CAP - earnedToday));
}

/** Topics from a query string: lowercase slugs, deduplicated, at most 12. */
export function parseTopics(value) {
  if (typeof value !== "string") return [];
  const seen = new Set();
  for (const raw of value.split(",")) {
    const t = raw.trim().toLowerCase();
    if (/^[a-z0-9][a-z0-9 +#._-]{0,39}$/.test(t)) seen.add(t);
    if (seen.size >= 12) break;
  }
  return [...seen];
}
