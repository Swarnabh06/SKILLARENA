# SkillArena — Project Guide

**Learn. Code. Compete. Get Hired.** A single platform for college students that combines
**AlgoArena** (coding practice, daily challenges, contests, leaderboards), an **Assessment Center**
(timed skill tests that verify skills), **SkillBridge** (internships and jobs with match scores),
a **Recruiter portal** and an **Admin console** — all sharing one account and profile.

This guide explains how the project is built and what every part of the code does.

---

## 1. How we built it

### Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | **Next.js 16** (App Router, JavaScript, Cache Components) | Pages and API in one codebase; server components fetch data directly |
| UI | **React 19**, **Tailwind CSS 4**, Motion (animations), Lucide icons, Recharts (charts), Monaco (code editor) | Modern, fast UI with a VS Code–style editor |
| Database | **MongoDB Atlas** + **Mongoose** | Flexible documents for profiles, problems, submissions |
| Auth | **Better Auth** (email/password + Google), sessions stored in MongoDB | Secure sessions without a separate auth service |
| Files | **MongoDB GridFS** | Resumes, avatars, company logos stored in the same database |
| Validation | **Zod** | Every API body is validated before it reaches business logic |
| Code execution | **Paiza.io** or **Judge0** (optional) | Runs student code against sample and hidden tests |
| External data | GitHub, Codeforces, LeetCode, CodeChef, Remotive, Arbeitnow, Himalayas, Jobicy, Adzuna | Real coding stats, contest calendars and job listings |

### Development phases (git history)

| Step | What was added |
| --- | --- |
| Phases 1–10 (initial commit) | Project setup, auth & onboarding, profiles, AlgoArena problems + workspace, contests & leaderboards & gamification (XP, levels, streaks, badges), assessments, SkillBridge jobs, recruiter portal, admin console, external integrations |
| Phase 11 (PR #1) | Security hardening (CSRF origin check, rate limits, headers), test suites, deployment prep |
| PR #2 | Privacy policy page (needed to publish Google sign-in), safe linking of Google to password accounts |
| PR #3 | Real code runner, more job boards, recurring auto-scheduled contests, external contest calendars |

### Folder structure — the 4 layers

```
proxy.js        → 1. GATE: runs before every request (login redirect, CSRF check)
app/            → 2. ROUTES: pages (what you see) + app/api (JSON endpoints)
services/       → 3. BUSINESS LOGIC: everything the app "does" (submit code, apply to job…)
lib/            → 4. FOUNDATION: database models, auth, validation, scoring math, API clients
components/     → UI building blocks used by the pages
data/           → bundled sample data (used in demo mode and for seeding)
scripts/        → seed, admin, test and verification scripts
```

### How a request flows

1. **`proxy.js`** — blocks cross-site POST/PUT/PATCH/DELETE to `/api/*` (CSRF) and redirects signed-out users away from protected pages.
2. **Page or API route** (`app/`) — finds the user with `getCurrentUser()` / `requireApiUser()`, checks the role (student / recruiter / admin), applies a rate limit and validates the body with Zod.
3. **Service** (`services/`) — does the work: checks ownership, reads/writes MongoDB, awards XP, sends notifications. Throws typed errors (`ContestError`, `RecruiterError`…) that the route turns into HTTP status codes.
4. **Response** — pages render React on the server; APIs return JSON. Slow background jobs (job-board imports, Codeforces sync, contest scheduling) run in `after()` once the response is sent.

### Demo mode

If `MONGODB_URI` is not set, the site still runs: read-only pages use the sample data in `data/`,
sign-in is disabled and write APIs return 503. If no code runner is set, code is saved but not judged.

### Key flows

- **Solving a problem:** Workspace → `POST /api/algoarena/submit` → `submissions.submitSolution` → runner judges sample + hidden tests → `applyRewards` → XP (`gamification.awardXp`, the only XP writer, idempotent), streak (`streaks`), daily-challenge bonus (`daily`), badges (`achievements`).
- **Contests:** register → submit while live → `contests.contestSubmit` reuses the same judge → standings recomputed (ICPC-style) → finalised once after the end (ranks, badges, notifications). `contestScheduler` auto-creates recurring contests.
- **Assessments:** start → autosave answers → server-side scoring → XP + verified skills on the profile.
- **Jobs:** `jobSync` imports listings from job boards (daily cron or on page visit) → `recommendations.scoreOpportunity` gives each student a match score → students apply (resume snapshot in GridFS) → recruiters move candidates through a pipeline → admins moderate listings and verify companies.
- **Security:** roles are enforced on the server in both page guards and API guards; `role` can't be set at sign-up; admin is granted only via `npm run make-admin`.

---

## 2. Pages (`app/`)

Access: **public** = anyone; **signed-in** = any logged-in user; **student / recruiter / admin** = that role only.
Every page renders per request and shows a `<Suspense>` skeleton while loading.

### Public & student pages

| URL | Access | Purpose |
| --- | --- | --- |
| `/` | public | Landing page (hero, features, sample companies, how it works, recruiter pitch) |
| `/login`, `/register` | public | Sign in / sign up (email or Google) |
| `/privacy` | public | Privacy policy |
| `/continue` | signed-in | After login, sends you to your role's home page (or onboarding) |
| `/onboarding` | signed-in | One-time role choice (student/recruiter) and basic details |
| `/dashboard` | student | Personal dashboard: XP, streak, heatmap, recommendations, GitHub/Codeforces stats |
| `/achievements` | student | Goals, milestones and badges |
| `/applications` | student | Your job applications and their status |
| `/profile` | signed-in | Edit profile (basics, skills, education, experience, projects, avatar, resume) |
| `/settings` | signed-in | Privacy (public/private, what's visible) and account (email, linked Google) |
| `/leaderboard` | public | XP, problems solved, contest points, weekly and monthly boards |
| `/u/[userId]` | public | Public profile (respects privacy settings) |
| `/algoarena` | public | Problem library with progress ring and daily challenge |
| `/algoarena/[slug]` | public (submit = student) | Coding workspace: statement, Monaco editor, Run / Submit, submissions |
| `/algoarena/codeforces` | public | Browse the Codeforces problem set by rating/tag |
| `/algoarena/daily` | public | Last 14 daily challenges and your completions |
| `/assessments` | public | Skill tests and your performance |
| `/assessments/attempt/[id]` | student | Timed quiz, then results review |
| `/contests` | public | Live / upcoming / past contests + Codeforces/LeetCode/CodeChef calendar |
| `/contests/[slug]` | public | Contest page: timer, rules, register, problems, live standings |
| `/contests/[slug]/[problem]` | registered student | Workspace in contest mode |
| `/skillbridge` | public | Job & internship board with filters and match tabs |
| `/skillbridge/[id]` | public (save/apply = student) | Listing detail, match score, matched/missing skills, apply |

### Recruiter pages (`/recruiter/...`, recruiter role)

| URL | Purpose |
| --- | --- |
| `/recruiter` | Overview: stats, applicant funnel, recent applicants, upcoming interviews |
| `/recruiter/company` | Edit company profile and logo |
| `/recruiter/listings`, `/new`, `/[id]`, `/[id]/edit` | Manage listings; `[id]` is the applicant pipeline board |
| `/recruiter/students`, `/[userId]` | Search students (also open to admins) and view a candidate |

### Admin pages (`/admin/...`, admin role)

| URL | Purpose |
| --- | --- |
| `/admin` | Overview: counts, sign-ups chart, review queue, audit log |
| `/admin/users` | Search users, change role, suspend |
| `/admin/companies` | Verify / decline companies |
| `/admin/opportunities` | Approve / send back / take down listings |
| `/admin/problems` (+ `new`, `[id]`) | Create and edit coding problems and hidden tests |
| `/admin/questions` | Assessment question bank |
| `/admin/contests` (+ `new`, `[id]`) | Create and edit contests |
| `/admin/integrations` | Job-board and code-runner status, manual sync |
| `/admin/reports` | User reports: dismiss or take down |

Special files: `app/layout.js` (root HTML, fonts, animation provider), `app/(app)/layout.js` (top bar, notification bell, user menu, role-based dock), `app/error.js` / `global-error.js` (error screens with "Try again"), `app/not-found.js` (404).

---

## 3. API routes (`app/api/`)

Every write goes through these routes (there are no server actions). Shared helpers:
`requireApiUser` (401/403/503), `parseJson` (Zod → 400/422), `limitOrNull` (rate limit → 429),
`adminRoute` / `recruiterRoute` (role + rate limit + schema + error mapping in one wrapper).

| Endpoint | Methods | Who | Purpose → service |
| --- | --- | --- | --- |
| `/api/auth/[...all]` | GET, POST | — | Better Auth (sign-in/up, Google, session, sign-out) |
| `/api/health` | GET | anyone | Uptime + database ping |
| `/api/cron/sync-jobs` | GET | `CRON_SECRET` | Daily: import jobs, schedule contests, refresh calendars, sync Codeforces |
| `/api/onboarding` | POST | signed-in | Choose role → `completeOnboarding` |
| `/api/notifications` | GET, POST | signed-in | List / mark read |
| `/api/reports` | POST | signed-in | Report a listing, profile, problem or question |
| `/api/files/[kind]/[userId]` | GET | depends | Stream logo/avatar (public) or resume (owner, admin, permitted recruiter) |
| `/api/profile/[section]` | PATCH | signed-in | Update one profile section |
| `/api/profile/avatar`, `/resume` | POST, DELETE | signed-in / student | Upload or remove photo / resume |
| `/api/profile/external` | POST | signed-in | Refresh GitHub + Codeforces stats |
| `/api/algoarena/run` | POST | signed-in | Run code on samples / custom input → `runCode` |
| `/api/algoarena/submit` | POST | student | Judge + record + rewards → `submitSolution` |
| `/api/algoarena/submissions` | GET | signed-in | Your submissions for a problem |
| `/api/assessments/[slug]/start` | POST | student | Start/resume an attempt |
| `/api/assessments/attempts/[id]` | PATCH | student | Autosave answers |
| `/api/assessments/attempts/[id]/submit` | POST | student | Score the attempt |
| `/api/contests/[slug]/registration` | POST, DELETE | student | Register / unregister |
| `/api/contests/[slug]/run`, `/submit` | POST | signed-in / student | Run / judged contest submission |
| `/api/contests/[slug]/standings` | GET | anyone | Live standings |
| `/api/opportunities/[id]/save` | POST, DELETE | student | Save / unsave a listing |
| `/api/opportunities/[id]/apply` | POST | student | Apply with resume + cover letter |
| `/api/applications/[id]/withdraw` | POST | student | Withdraw an application |
| `/api/applications/[id]/resume` | GET | student / recruiter / admin | Download the resume attached to an application |
| `/api/recruiter/company` (+ `/logo`) | PATCH / POST, DELETE | recruiter | Company profile and logo |
| `/api/recruiter/listings` (+ `/[id]`, `/[id]/state`) | POST / PATCH, DELETE / POST | recruiter | Create, edit, delete, publish/close listings |
| `/api/recruiter/applications/[id]` (+ `/status`, `/message`) | GET / POST | recruiter | View applicant, move in pipeline, message |
| `/api/admin/users/[id]/role`, `/suspend` | POST | admin | Change role (student↔recruiter), suspend |
| `/api/admin/companies/[id]`, `/listings/[id]`, `/reports/[id]` | POST | admin | Moderation decisions |
| `/api/admin/problems`, `/questions`, `/contests` (+ `/[id]`) | POST / GET, PATCH, POST, DELETE | admin | Content CRUD |
| `/api/admin/integrations/[key]/sync` | POST | admin | Import one job board now |

---

## 4. Services (`services/`) — function reference

Every file imports `"server-only"`. Most use `connectToDatabase()` from `@/lib/db/mongoose` and models from `@/lib/db/models`. Better Auth users are read straight from the raw `user` collection through `mongoose.connection.collection("user")`. Sessions are in the `session` collection.

**Two separate "demo" modes:**
- **Data demo:** `isDatabaseConfigured()` from `@/lib/utils/dataMode` is false when MONGODB_URI is unset. The service then reads bundled data from `data/`.
- **Execution demo:** `isExecutionConfigured()` from `@/lib/execution/engine` is false when no code runner is set. Code is stored with status `not_executed` and never judged.

Several services define their own error class with a `.status` field: `AdminError`, `ApplicationError`, `AssessmentError`, `ContestError`, `OpportunityError`, `ProfileError`, `RecruiterError`, `SubmissionError`, `SyncError`, `UploadError`, `ExternalProfileError`. Route helpers in `lib/*/route*.js` turn these into HTTP responses.

---

**`services/achievements.js`** — Owns badges. It reads badge rules from `Achievement` (`criteria: {type, threshold}`), computes the student's stats from Profile, the `user` collection, ProblemSubmission, Problem, Contest, ContestParticipant, AssessmentAttempt and Application, and writes `UserAchievement`. No external APIs and no demo fallback.
- `achievementStats(userId)` (exported) — Returns the current value for each criteria type: problems_solved (distinct accepted), hard_solved, streak_days (longest streak), contests_joined (entries with submissions or solves), contest_best_rank (lowest rank in finalized contests only, else null), assessments_completed, assessment_best_percentage, profile_completion %, applications_submitted.
- `meets(type, value, threshold)` (exported) — Threshold test. `contest_best_rank` means "value ≤ threshold"; every other type means "value ≥ threshold". Null or undefined never meets.
- `evaluateAchievements(userId)` (exported) — Creates a `UserAchievement` for each badge newly met; a duplicate-key error (badge earned concurrently) is skipped. Awards the badge's `xpBonus` through `awardXp` (reason `achievement`, refId = badge code) and sends an `achievement` notification. Returns `[{code, name, icon, xpBonus}]`. The comment says "Students only", but the code does not check the role.
- `badgeProgress(userId)` (exported) — Every badge, sorted by category then threshold, with earned/earnedAt and a progress object `{value, threshold, percent, kind: "rank"|"count"}`. Unearned badges cap at 99%. Rank badges use threshold/value.

**`services/activity.js`** — Fire-and-forget audit trail and in-app notifications. Writes `ActivityLog` and `Notification`.
- `toId(id)` (internal) — Converts to an ObjectId, or null when the id is falsy.
- `logActivity(userId, action, {entityType, entityId, metadata})` (exported) — Inserts an ActivityLog row (entityId stored as a string). Errors are caught and logged, never thrown.
- `notify(userId, {type, title, body, link})` (exported) — Inserts a Notification. Also never throws.

**`services/admin.js`** — Admin console: overview stats, users (role change and suspension), company verification, listing moderation, and content reports. Touches the raw `user` and `session` collections, Profile, Company, Opportunity, Application, ProblemSubmission, AssessmentAttempt, ContestParticipant, ContentReport, Problem, Question and ActivityLog. Every mutation is audited as `admin.*` through `logActivity`. No external APIs and no demo fallback.
- `AdminError` (exported class) — Error carrying an HTTP status (default 400).
- `oid`, `plain`, `users`, `escapeRegex` (internal) — Small helpers: ObjectId cast, JSON round-trip, the raw `user` collection, regex escaping.
- `validId(id, what)` (internal) — Throws a 404 AdminError when the id is not a valid ObjectId; otherwise returns the ObjectId.
- `audit(admin, action, entityType, entityId, metadata)` (internal) — Writes `admin.<action>` to the activity log.
- `adminOverview()` (exported) — Returns:
  - counts: students, recruiters, new students in the last 7 days, companies awaiting review, live and draft problems, live and pending listings, open reports;
  - 30-day activity totals;
  - weekly sign-ups for 8 calendar weeks, by role;
  - a review queue: the 5 oldest pending listings, unreviewed owned companies and open reports;
  - the last 8 admin audit entries with human-readable labels from `AUDIT_LABEL`.
- `parseUserFilters(params)` (exported) — Normalises `q`/`role`/`status`/`page` query params.
- `listUsers({q, role, status, page})` (exported) — Paginated search of the `user` collection (25 per page, name/email regex, `banned` flag), joined with Profile (name, college, level, XP, avatar, onboarded) and Company (name, verified).
- `targetUser(admin, userId)` (internal) — Loads the target account. Refuses (409) the admin's own account and any admin account; admins are managed with `npm run make-admin`.
- `setUserRole(admin, userId, {role, companyName})` (exported) — Switches an account between student and recruiter. A new recruiter keeps the company it already owns or gets a new unverified one (unique slug from `uniqueCompanySlug`). Upserts the Profile with `onboardingComplete`, sets `user.role`, writes an audit entry, and notifies the user.
- `setUserSuspended(admin, userId, {suspended, reason})` (exported) — Sets or clears `banned`/`banReason` and toggles `Profile.isActive`.
  - On suspend: deletes all of the user's sessions; for a recruiter, also closes their published and pending listings. No notification is sent.
  - On restore: sends a notification.
  - Audited in both cases.
- `listCompanies({filter, q})` (exported) — Companies filtered by awaiting/verified/unverified plus a name search (max 100), with owner info and listing counts (total, live, pending) per company.
- `decideCompany(admin, companyId, {action, note})` (exported) — verify / reject / unverify. Sets `isVerified`, `reviewedAt` and `verificationNote`, writes an audit entry, and notifies the owner.
- `listListingsForModeration({status, q})` (exported) — Opportunities by status or search (max 100), with company-verified flag, applicant count and open-report count.
- `LISTING_RULES` (internal constant) — Allowed listing transitions: approve (pending/rejected → published), reject (pending → rejected), take_down (published/closed → rejected).
- `decideListing(admin, listingId, {action, note})` (exported) — Applies the transition atomically and returns 409 if the status changed meanwhile. Approve also resets `postedAt`. Writes an audit entry, notifies the poster, and on approve calls `notifyMatchingStudents`.
- `REASON_LABEL` (exported constant) — Display labels for report reasons.
- `describeReports(reports)` (internal) — Bulk-resolves each reported item (opportunity, profile, problem, question) to `{title, link, live, state}`, plus the reporter's name. Missing items show as "Removed item".
- `listReports({status})` (exported) — Reports with status open/dismissed/actioned, described. Open ones come oldest first.
- `createReport(user, {entityType, entityId, reason, details})` (exported) — Validates that the target exists:
  - a listing must be published;
  - a profile must be public, and users cannot report their own;
  - a question must have appeared in one of the reporter's submitted attempts.
  
  A unique index allows one report per user per item; a duplicate returns 409. Logs `report.created`.
- `decideReport(admin, reportId, {action, note})` (exported) — "action" takes the item down in the way that fits it:
  - listing → rejected, and the poster is notified;
  - profile → private, and the owner is notified;
  - problem → unpublished;
  - question → deactivated.
  
  Then resolves every open report on that item (a dismissal resolves only this one), notifies each reporter, and writes an audit entry.

**`services/adminContent.js`** — Admin CRUD for problems, the assessment question bank and native contests. Touches Problem (including hidden tests), ProblemSubmission, Question, AssessmentAttempt, Contest, ContestParticipant and ContentReport. Uses `ASSESSMENT_CATEGORIES` from `data/assessments` and `contestState` from contests. Audits through `logActivity`.
- `oid`, `plain`, `escapeRegex` (internal) — Helpers.
- `validId(id, what)` (internal) — Throws a 404 AdminError for an invalid ObjectId.
- `withNulls(data)` (internal) — Turns undefined fields into null so `$set` actually clears them.
- `audit(admin, action, entityType, entityId, title)` (internal) — Writes `admin.<action>` with a title.
- `duplicateSlug(error, what)` (internal) — Converts a duplicate-key error into a 409 "slug in use"; rethrows anything else.
- `listProblemsAdmin({q, status})` (exported) — Problems with submission count, acceptance %, number of contests using them, and open reports.
- `getProblemAdmin(id)` (exported) — Full problem including `+hiddenTests`.
- `createProblem(admin, data)` (exported) — Creates the problem with `createdBy`. Returns 409 on a duplicate slug. Audited.
- `updateProblem(admin, id, data)` (exported) — `$set` with nulls, validators on. Audited.
- `setProblemPublished(admin, id, isPublished)` (exported) — Toggles publish. Audited as `problem_update`.
- `deleteProblem(admin, id)` (exported) — Hard-deletes only if the problem has no submissions and is in no contest; otherwise 409 ("Unpublish it instead"). Audited.
- `parseQuestionFilters(params)` (exported) — Normalises category, difficulty, status, q and page.
- `listQuestionsAdmin({category, difficulty, status, q, page, id})` (exported) — Paginated questions (30 per page) with answer and explanation, coverage counts per category × difficulty for active questions, and open-report counts.
- `createQuestion(admin, data)` / `updateQuestion(admin, id, data)` (exported) — Create or update a question. Audited.
- `deleteQuestion(admin, id)` (exported) — Hard-deletes only if no attempt used the question; otherwise 409 ("Deactivate it instead"). Audited.
- `listContestsAdmin()` (exported) — All contests with state, published/finalized flags, problem count and participant count.
- `getContestAdmin(id)` (exported) — Editable contest fields with problems ordered by position, plus state and participant count.
- `contestProblemOptions()` (exported) — Every problem, drafts included, for the contest problem picker.
- `checkProblems(problems)` (internal) — Checks every `problemId` exists (422 otherwise) and maps them to `{problemId, points, position}`.
- `createContest(admin, data)` (exported) — Requires a future start time and validates the problems. Returns 409 on a duplicate slug. Audited.
- `updateContest(admin, id, data)` (exported) — Upcoming contests are fully editable (start must be in the future). Once a contest is live or ended:
  - problems, points, start time (compared to the minute), penalty and slug are locked;
  - it cannot be unpublished;
  - only title and description can change;
  - a live contest's end time can only be extended.
- `deleteContest(admin, id)` (exported) — Only upcoming contests with no registrations; otherwise 409. Audited.

**`services/applications.js`** — Student job applications on the platform. Touches Opportunity, Profile, Application and Company. Stores resume snapshots in GridFS through `files.js` and checks badges.
- `ApplicationError` (exported class) — Error with a status.
- `WITHDRAWABLE` (exported constant) — applied, under_review, shortlisted, interview_scheduled.
- `applyToOpportunity(user, opportunityId, {coverLetter, resumeChoice, file})` (exported) — Checks:
  - the listing is published, the deadline has not passed, and `applyMethod` is `platform`;
  - the student is onboarded;
  - the graduation year is present and eligible when the listing has batch requirements (`isEligibleYear`);
  - there is no earlier application, withdrawn ones included.
  
  The resume is either a new upload (`storeUpload`) or a GridFS copy of the profile resume (`copyUpload`). Creates the Application with history, and deletes the resume copy if the insert fails. Logs the activity, notifies the student and the recruiters (`recruitersFor`), and runs `evaluateAchievements`. Returns `{id, status, badges}`.
- `recruitersFor(opp)` (internal) — Unique ids of the listing's `postedBy` and its company owner.
- `withdrawApplication(user, applicationId)` (exported) — Atomic status → withdrawn with a history push, only from WITHDRAWABLE states (404 or 409 otherwise). Logs the activity and notifies the recruiters.
- `listMyApplications(userId)` (exported) — The student's applications, newest first, populated with listing details, history, messages and a withdrawable flag.
- `resumeAccess(user, applicationId)` (exported) — Access check for the resume download:
  - returns the application document for the student, an admin, or the listing's poster or company owner;
  - returns `false` for anyone else;
  - returns `null` if the id is invalid or there is no resume.

**`services/assessments.js`** — Timed multiple-choice assessments: listing, attempts, autosave, server-side scoring, XP and skill verification. Touches Assessment, Question (`answer`/`explanation` are `select:false`), AssessmentAttempt, Profile and Skill. Uses `@/lib/assessments/scoring` (shuffle, scoreAttempt, proficiency helpers, CATEGORY_SKILLS, VERIFY_THRESHOLD). **Demo fallback:** `listAssessments` builds its list from the `data/assessments` sample questions; every other function needs the database.
- `AssessmentError` (exported class); `DIFFICULTIES` (exported) — mixed, easy, medium, hard.
- `plan(assessment, available)` (internal) — Question count = min(configured, available). Duration is scaled to that count, minimum 2 minutes.
- `difficultyOptions(assessment, counts)` (internal) — For each difficulty: available count, questions, minutes and an enabled flag. A single difficulty needs at least 3 questions; mixed needs at least 1.
- `listAssessments(viewerId)` (exported) — Published assessments with difficulty options, plus the viewer's best score, attempt count and resumable in-progress attempt id (within the 5-second grace window). Demo mode returns sample data with no results.
- `startAttempt(user, slug, difficulty)` (exported) — Resumes a live in-progress attempt. An expired one is auto-submitted first. Otherwise draws random question ids from the active pool, creates the attempt with `expiresAt`, and logs `assessment.started`.
- `ownAttempt(user, attemptId)` (internal) — Loads an attempt owned by the user, or 404.
- `getAttemptForTaking(user, attemptId)` (exported) — Auto-submits if time ran out. Returns `{finished:true}`, or the questions without answers plus saved answers, flags, `expiresAt` and `serverNow`.
- `saveAnswers(user, attemptId, {answers, flagged})` (exported) — Autosave. Rejects after expiry plus grace, a wrong answer-array length, or out-of-range option indexes. Deduplicates and bounds the flags.
- `verifySkills(userId, category, percentage)` (internal) — If the score is at least VERIFY_THRESHOLD, marks the category's mapped skills on the Profile as verified (`source: "assessment"`, proficiency raised to the score-derived level). Missing skills are upserted into the Skill catalogue and added, capped at 40 profile skills.
- `submitAttempt(user, attemptId)` (exported) — Idempotent: it claims the attempt atomically (`submitted`, or `expired` if late). Then it:
  - scores against the hidden answers;
  - awards pass XP (the assessment's `xpReward`, or `XP_RULES.assessmentPassed`) once per assessment, plus a 90% milestone XP once per assessment;
  - stores score and per-topic scores;
  - verifies skills, logs the activity, sends an `assessment_result` notification, and runs `evaluateAchievements`.
- `getAttemptReview(user, attemptId)` (exported) — After submission only: full review with correct answers, explanations, the student's choices, per-topic %, duration, previous best, proficiency and verifiable skills.
- `getPerformance(userId)` (exported) — Across all finished attempts: taken/passed/average, a trend line, best % and proficiency level per category, the top 3 strengths and 3 focus-area topics, and the last 20 attempts.

**`services/candidates.js`** — Recruiter-facing candidate summaries and student search. Bulk-reads Profile, the `user` collection (image), ProblemSubmission, AssessmentAttempt (populated category), ContestParticipant, UserAchievement and Problem. Honours each student's `visibility` settings when privacy is on.
- `candidateSummaries(studentIds, {respectPrivacy})` (exported) — Map of userId → summary: identity and education, skills with the verified flag, level/XP/streak, experience/education/projects/GitHub/LinkedIn, coding stats (solved by difficulty, submissions, accuracy, contests, best rank), best assessment score per category, and badge count. When `respectPrivacy` is on, sections the student hid come back as null or empty. Uses one query per data type, not per student.
- `candidateSummary(studentId, {forRecruiter})` (exported) — Single summary. Privacy is enforced unless `forRecruiter` is set (applicants share their full profile).
- `SEARCH_SORTS` (exported) — xp, solved, assessment, recent.
- `parseStudentFilters(params)` (exported) — Normalises q, skills (max 8), verified, minLevel, minSolved, category, minScore, gradYear, sort and page (1–20).
- `escapeRegex` (internal) — Helper.
- `searchStudents(filters)` (exported) — Searches public, active, onboarded students:
  - in Mongo: text regex, all-skills `$elemMatch` (optionally verified only), level, graduation year;
  - fetches the top 300 by XP and builds privacy-respecting summaries;
  - then filters in memory by min solved and assessment category/score, sorts, and returns `page × 24` items.

**`services/codeforcesProblems.js`** — Mirrors the Codeforces problem set into `CfProblem`, with sync metadata in `ExternalCache` (key `cf:problemset`). Calls the Codeforces API through `fetchCodeforcesProblemset` (`lib/api/providers`). **Demo fallback:** with no database, the sync is skipped and the list is empty.
- `cfProblemsDue()` (exported) — True when there has never been a sync, or the last one is more than 24 hours old. False while a first sync is in progress (within 10 minutes) or in demo mode.
- `syncCodeforcesProblems()` (exported) — Claims a 10-minute lock on the cache row, downloads the whole problem set, bulk-upserts it by `key` in chunks of 1,000, and records `fetchedAt` and the count. On failure it stores the error and returns `{ok:false}`.
- `escapeRegex` (internal) — Helper.
- `parseCfFilters(params)` (exported) — Normalises q, min/max rating (3–4 digits), tag, sort (solved/newest/easiest/hardest) and page (0–200).
- `listCfProblems({q, min, max, tag, sort, page})` (exported) — Paginated (30 per page) query by rating range, tag, and name regex or contest+index code (e.g. "1700A"). Returns items, total, hasMore, all tags, `syncedAt` and the last error.

**`services/contestScheduler.js`** — Auto-creates recurring native contests from the series definitions in `@/lib/contests/schedule`. Touches Problem and Contest. **Demo fallback:** no-op in demo mode.
- `SERIES` (re-exported) — Series definitions.
- `ensureScheduledContests({now})` (exported) — For each upcoming number in each series without a contest yet:
  - picks problems from the published pool with `pickProblems`, avoiding recently used problems and seeded by `n×7919`;
  - skips the slot if some difficulty has too few problems;
  - creates a published Contest (a duplicate key from a parallel run is ignored).
  
  Returns the slugs it created.
- `scheduleDue({now})` (exported) — Quick check: are any wanted upcoming series slugs missing?

**`services/contests.js`** — Native contests: listing, registration, problem access, judged contest submissions, ICPC-style standings, finalisation, reminders. Touches Contest, ContestParticipant, ContestSubmission, Problem and Notification. Reuses `submissions.js` (judge and rewards), `problems.js`, `people.js` and `achievements.js`. Standings math is in `@/lib/contests/scoring`. Contest submissions return a "demo" response when no code runner is configured.
- `ContestError` (exported class).
- `contestState(contest, now)` (exported) — "upcoming", "live" or "ended", from `startsAt`/`endsAt`.
- `basics(c, now)` (internal) — Common card shape: duration, problem count, total points, penalty, state.
- `listContests(viewerId)` (exported) — Published contests split into live, upcoming and past (last 20, newest first), with participant counts and the viewer's registration and result.
- `findContest(slug)` (internal) — Published contest by slug, or 404.
- `getContest(slug, viewer)` (exported) — Finalises the contest if it has ended. Problems (labelled A, B, …) are hidden until start, then shown with the viewer's solved state and attempt counts (compile and internal errors not counted). Also returns `serverNow` and the viewer's score, rank, solved count and penalty.
- `register(user, slug)` (exported) — Upserts a ContestParticipant; refused once the contest has ended. On first registration it logs the activity and sends a "Registered for…" notification with the start time in the app time zone.
- `unregister(user, slug)` (exported) — Upcoming contests only. Deletes the participant row only if it has 0 submissions, but logs `contest.unregistered` either way.
- `recomputeStandings(contest)` (exported) — Rebuilds score, solved count, penalty, submission count and rank for every participant from ContestSubmission using `computeStandings`, and bulk-upserts ContestParticipant. Returns null (stored results kept) when the contest has no submissions, e.g. sample data.
- `finalizeIfEnded(contest)` (exported) — Runs once per contest, claimed atomically through `finalizedAt`: recomputes standings, then for each active participant runs `evaluateAchievements` (contest rank badges) and sends a results notification.
- `getStandings(slug, viewerId, {limit})` (exported) — Finalises if ended. Returns the top N of those who competed, sorted by score then penalty, plus the viewer's own row, with privacy-aware names from `publicIdentities`.
- `getContestProblemRef(slug, problemSlug)` (exported) — Refuses (403) before the start time and 404s problems that are not in the contest. Returns `{contest, state, points}`.
- `contestSubmit(user, slug, {problemSlug, language, code})` (exported) — Live window and registered students only. It:
  - judges through `judgeAndRecord` (unpublished problems allowed);
  - records a ContestSubmission with the minute offset, awarding points only on the first accepted solve;
  - recomputes standings;
  - awards contest-participation XP once per contest;
  - runs `applyRewards` (solve XP, streak, badges; no daily bonus);
  - logs the activity.
  
  Returns the verdict, rewards, streak and the student's live standing.
- `ensureContestReminders(userId)` (exported) — For registered contests starting within 24 hours, creates one "starts soon" notification each (deduplicated by link and title regex).

**`services/daily.js`** — Daily coding challenge, one problem per calendar day. Touches DailyChallenge, DailyChallengeCompletion and Problem. **Demo fallback:** picks deterministically from `data/problems` and reports no completions.
- `dayNumber(key)` (internal) — Days since the epoch for a `YYYY-MM-DD` key.
- `shape(problem, date, bonusXp)` (internal) — Challenge shape `{date, bonusXp, problem:{…}}`.
- `getChallengeFor(date)` (exported) — Uses an admin-set DailyChallenge if one exists. Otherwise picks `catalogue[dayNumber % n]` from published problems sorted by `_id` and upserts it so everyone sees the same problem. Returns null if there are no problems.
- `getTodayForViewer(viewerId)` (exported) — Today's challenge plus a `completed` flag.
- `getHistory(viewerId, days)` (exported) — The last N days' challenges, newest first. It calls `getChallengeFor` sequentially, so it can create missing days. Includes completion, completedAt and xpAwarded per day.

**`services/dashboard.js`** — Builds the student dashboard. Read-only, many parallel queries over ProblemSubmission, XpEvent, Problem, AssessmentAttempt, UserAchievement, Achievement, Application, SavedOpportunity, Contest, ContestParticipant and Opportunity. Uses the recommender. No demo fallback.
- `getStudentDashboard(user, profile)` (exported) — Returns:
  - profile completion;
  - XP total, level progress and a cumulative 30-day XP series;
  - streak;
  - coding stats: solved by difficulty, attempted, accuracy, per-topic coverage, an 18-week submission heatmap in the app time zone, active days, 6 recent submissions;
  - assessment taken/passed/average and best per category;
  - the next 3 contests with registration flags, contests joined, best rank;
  - earned badges;
  - recent applications and counts by status;
  - saved listings with a closed flag;
  - top 4 rule-based job recommendations, excluding listings already applied to;
  - a merged recent-activity timeline (solves, assessments, applications, badges).

**`services/externalContests.js`** — Upcoming contests on Codeforces, LeetCode and CodeChef, cached per platform in `ExternalCache` (`contests:<platform>`). Calls `fetchCodeforcesUpcoming`, `fetchLeetcodeUpcoming` and `fetchCodechefUpcoming` from `lib/api/providers`, and uses Next's `after()` for background refresh. **Demo fallback:** empty result.
- `PLATFORMS` (exported) — Platform → `{label, fetch}`.
- `key(platform)` (internal) — Cache key.
- `refresh(platform, {timeoutMs})` (internal) — Claims the row with a 60-second lock, fetches with an optional timeout race, and stores data and `fetchedAt`. On error it records the message and keeps the old data.
- `refreshExternalContests()` (exported) — Refreshes every platform in sequence (used by cron). Returns per-platform ok/count or error.
- `getExternalContests({limit})` (exported) — Reads the cache. A platform never fetched is fetched inline with a 6-second timeout; stale ones (over 3 hours) refresh in `after()`. Returns future contests merged and sorted, plus the oldest `updatedAt` and per-platform availability.

**`services/externalProfiles.js`** — GitHub and Codeforces profile summaries for a student, cached in `ExternalProfile`. Calls `fetchGithubSummary` and `fetchCodeforcesSummary` (handles validated with `GITHUB_USERNAME`/`CODEFORCES_HANDLE` regexes). Uses `after()` for background refresh. **Demo fallback:** `getExternalStats` returns `{}`.
- `PROVIDERS` (internal) — Profile field, validator, fetch function and max age (GitHub 12 hours, Codeforces 6 hours).
- `ExternalProfileError` (exported class).
- `refresh(userId, provider, handle, {timeoutMs})` (internal) — Claims the row with a 30-second lock, or on a handle change. Fetches and stores the summary with status `ok`. "Not found" clears the data; other errors keep the last good copy with status `error`. Never throws.
- `view(doc, provider, handle)` (internal) — Public shape `{status, data, fetchedAt, stale, error}`, blanked if the stored handle differs.
- `getExternalStats(userId, profile, {providers, inline})` (exported) — For valid handles:
  - fetches inline (6-second timeout) when there is no copy for this handle;
  - queues a background refresh when stale, skipping not-found handles, errors in the last 15 minutes, and attempts in the last 30 seconds;
  - returns the views.
- `refreshMine(user)` (exported) — The owner's manual "Refresh": allowed every 5 minutes (429 otherwise). Clears the claim and refreshes both providers now.
- `forgetStaleHandles(userId, profile)` (exported) — Deletes cached rows whose handle no longer matches the profile (or all rows if the handle was removed).

**`services/files.js`** — GridFS storage for resumes, avatars and logos in the same MongoDB database. Rules come from `UPLOAD_RULES` in `lib/utils/files` (bucket, max size, allowed types, magic-byte detection).
- `bucket(name)` (internal) — Creates a GridFSBucket.
- `UploadError` (exported class) — Default status 422.
- `storeUpload(kind, file, ownerId)` (exported) — Validates presence, emptiness, size (413) and type detected from bytes (415). Streams the file to GridFS with a safe filename and owner/kind/type metadata. Returns the file id.
- `copyUpload(kind, fileId, ownerId, metadata)` (exported) — Stream-copies an existing GridFS file to a new one with merged metadata and `copiedFrom`. Used to snapshot resumes onto applications. Returns null if the source is missing.
- `deleteUpload(kind, fileId)` (exported) — Deletes the file; "not found" errors are ignored.
- `openUpload(kind, fileId)` (exported) — `{stream, contentType, length, filename}`, or null.

**`services/gamification.js`** — The single XP ledger. Writes `XpEvent` (unique on userId+reason+refId) and updates Profile `xp`/`level`/`skillLevel`.
- `awardXp(userId, {amount, reason, refId})` (exported) — Throws unless `amount` is a positive integer.
  - Inserts an XpEvent; a duplicate means it was already awarded and returns `{awarded:false, …}`.
  - Otherwise `$inc`s the profile XP and recomputes level and skill level (`levelForXp`/`skillLevelFor`).
  - Logs `xp.awarded`; sends a `level_up` notification if the level went up.
  - Returns `{awarded, xp, level, leveledUp}`.

**`services/integrations.js`** — Status data for the admin integrations page. Reads Integration, Opportunity and ExternalProfile, and checks the code runner live with `checkRunner()` from `lib/execution/engine`.
- `integrationsStatus()` (exported) — Returns:
  - per job board: configured, intervals, running lock, last run/success/error/stats, trigger, next allowed time, and live/closed/taken-down listing counts;
  - GitHub (token configured) and Codeforces profile-fetch health counts;
  - runner status;
  - whether `CRON_SECRET` is set.

**`services/jobSync.js`** — Imports external job listings from Remotive, Arbeitnow, Himalayas, Jobicy and Adzuna India (Adzuna only when `ADZUNA_APP_ID`/`KEY` are set) into Opportunity, with run state in Integration. Passes the Skill catalogue names to the provider fetchers for skill tagging. **Demo fallback:** `syncSource` throws 503 without a database; the other functions return empty or false.
- `SOURCES` (exported) — Per board: label, fetch function, manual minimum interval, auto interval, site and optional `enabled()`. Remotive is 6 hours/6 hours; Arbeitnow is 30 minutes manual/3 hours auto; the others are 1 hour/6 hours.
- `SyncError` (exported class).
- `isEnabled(key)` (exported) — Uses the source's `enabled()` when defined; otherwise true if the source exists.
- `nextAllowedAt(key, integration, {auto})` (exported) — `lastRunAt` + interval if that is still in the future, else null.
- `claim(key, trigger, auto)` (internal) — Skips if the interval has not passed or a lock is held. Otherwise upserts the Integration row with a 5-minute lock, `lastRunAt` and trigger (a duplicate key means another run holds it).
- `syncSource(key, {trigger, auto})` (exported) — Claims the board, fetches `{fetched, items}`, then:
  - bulk-upserts by source+externalId; new rows are published with `notifiedAt` preset so they never trigger match notifications;
  - re-opens listings closed only for being missing;
  - closes published listings not seen this run (only if the board returned anything);
  - closes listings over 60 days old.
  
  Records stats or the error and releases the lock.
- `syncDueSources({trigger})` (exported) — Runs `syncSource` with `auto:true` for every enabled board, in sequence.
- `anySourceDue()` (exported) — Quick check whether any enabled board is past its auto interval.

**`services/landing.js`** — Public landing page data. **Demo fallback:** builds from `data/assessments`, `data/demo/companies`, `data/demo/contests`, `data/opportunities` and `data/problems`. Database mode uses `"use cache"` + `cacheLife("minutes")`.
- `getLandingData()` (exported) — Calls the database or demo builder.
- `shapeOpportunity(o)` (internal) — Featured-listing shape.
- `getFromDemo()` (internal) — Counts, the next contest as `startsInHours`, featured problem "two-sum" (total = samples + hidden tests), the first opportunity, category labels and company names.
- `getFromDatabase()` (internal, cached) — Counts of published problems, open roles, assessments and companies; the next contest (`startsAt` ISO); the easiest/oldest published problem (total = samples only); the newest listing; categories; up to 16 company names.

**`services/leaderboard.js`** — Five student leaderboards: all-time XP, problems solved, contest points, this week's XP, this month's XP. Reads the `user` collection, Profile, ProblemSubmission, ContestParticipant and XpEvent. Ties are ranked with `rankBy` from `lib/contests/scoring`. **Demo fallback:** builds boards from `buildDemoActivity()` and `demoStudents`.
- `BOARDS` (exported) — Labels and units.
- `finish(sorted, identities, viewerId, extra)` (internal) — Ranks the rows, decorates them with identities, and returns `{total, rows: top 50, me}`.
- `getLeaderboards(viewerId)` (exported) — Active, onboarded students only. Aggregates distinct solves, contest score sums (contests count, best rank), and XpEvent sums since the start of the week and month. Private profiles appear anonymised through `publicIdentities`.
- `xpRankOf(userId)` (exported) — `{rank, total}` on the XP board (count of active students with more XP, plus 1).
- `demoLeaderboards(weekStart, monthStart)` (internal) — The same boards from sample activity (weekly/monthly XP summed from submission and attempt `xpAwarded`).

**`services/notifications.js`** — Reads and marks the in-app inbox (`Notification`).
- `uidOf` (internal) — ObjectId cast.
- `unreadCount(userId)` (exported) — Unread count, shown in the app layout badge.
- `listNotifications(userId, limit)` (exported) — The newest N plus the unread count. Links are kept only if same-site (start with `/`, not `//`).
- `markRead(userId, ids)` (exported) — Marks the given ids, or all, as read for that user only. Returns the modified count.

**`services/opportunities.js`** — The SkillBridge job board: listing, detail, save/unsave, with per-student match scores. Touches Opportunity, Application, SavedOpportunity and Company. **Demo fallback:** `data/opportunities` with dates computed relative to now, and `data/demo/companies`.
- `OpportunityError` (exported class); `SORTS` (exported: match/latest/deadline); `TABS` (exported: all/foryou/saved/applied).
- `parseFilters(params)` (exported) — Normalises q, type[], mode[], experience, location, source (validated against `SOURCE_LABEL`), sort, tab and page (1–50).
- `demoListings()` (internal) — Sample listings with `postedAt`/`applicationDeadline` computed from day offsets.
- `shapeCard(o, {match, saved, application})` (internal) — Card shape.
- `matchesFilters(o, f)` (internal) — In-memory filter by text, type, mode, experience, location and source. Applied in both modes.
- `listOpportunities(filters, student)` (exported) — Database mode:
  - queries published, open listings (max 300);
  - the Saved and Applied tabs query by id and include closed listings;
  - signed-in students get `scoreOpportunity` on each listing plus saved/applied state;
  - "For you" means eligible, with some overlap, and score ≥ 30.
  
  Sorts by match, latest or deadline, and returns `page × 24` items plus tab counts.
- `getOpportunity(id, student)` (exported) — Detail with company info. A non-published listing is visible if it is closed or the student already applied. Includes the student's match, saved state and full application history.
- `setSaved(user, opportunityId, saved)` (exported) — Upserts or deletes a SavedOpportunity; saving logs `opportunity.saved`.

**`services/people.js`** — Privacy-aware public identities for ranked lists. Reads Profile and the `user` collection.
- `publicIdentities(userIds, viewerId)` (exported) — Map of userId → `{name, isPublic, hasAvatar, image, level, profileHref, isYou}`. Private or inactive students show as "Private student" with no link or photo, unless the viewer is that student.

**`services/problems.js`** — The coding problem catalogue for the AlgoArena library and workspace. Touches Problem and ProblemSubmission. **Demo fallback:** `data/problems` (`problems`, `problemBySlug`) and acceptance stats from `buildDemoActivity()`.
- `summary(p)` (internal) — List-item shape.
- `listLibrary(viewerId)` (exported) — Published problems sorted by difficulty then title, with acceptance % (excluding `not_executed`), submission count and the viewer's status (solved/attempted/todo). In demo mode every status is "todo".
- `getProblemForWorkspace(slug, {allowUnpublished})` (exported) — Public fields only; hidden tests are stripped even from demo objects. Adds starter code for every language in `LANGUAGE_KEYS`.
- `getProblemWithTests(slug, {allowUnpublished})` (exported) — Problem including `+hiddenTests`, for judging on the server. Demo mode returns the bundled object with `_id` = `id`.

**`services/profiles.js`** — Onboarding, profile editing, profile files and public profile views. Touches Profile, Company, Skill and the `user` collection (role). Awards profile-completion XP and badges.
- `ProfileError` (exported class).
- `slugify(name)` (internal) — URL slug, max 60 characters, fallback "company".
- `uniqueCompanySlug(name)` (exported) — Tries `base`, `base-2`, … up to 50, then falls back to a timestamp suffix.
- `completeOnboarding(user, data)` (exported) — Upserts the Profile, then claims `onboardingComplete` atomically (409 if already set up). Students get college and graduation year; recruiters get a job title and a new unverified Company they own. An existing admin keeps the admin role. Writes `user.role`, logs the activity and sends a welcome notification.
- `resolveSkills(items)` (internal) — Deduplicates skill names case-insensitively and upserts them into the Skill catalogue (case-insensitive collation). Returns profile skill entries (`source: "self"`, unverified).
- `updateProfileSection(user, section, data)` (exported) — Updates one section: basics (blank optional fields are `$unset`; `jobTitle` is recruiter only), skills, education, experience, projects, privacy, or goals (students only). Requires an onboarded profile. A basics change calls `forgetStaleHandles`. Logs the activity, runs `maybeAwardCompletion`, and returns the profile, completion and XP.
- `maybeAwardCompletion(user, profile)` (exported) — Students only: at 100% completion, awards the one-time profile_complete XP and runs `evaluateAchievements`.
- `setProfileFile(user, field, fileId)` (exported) — Sets or clears `resumeFileId`/`avatarFileId`, logs the activity, re-checks completion XP, and returns the previous file id (so the caller can delete it).
- `getPublicProfile(userId, viewer)` (exported) — Null if the profile is not onboarded or active, or is private and the viewer is not the owner or an admin. Otherwise returns the profile with sections gated by `visibility` (email only if explicitly visible) and company info.

**`services/progress.js`** — The progress/achievements page. Reads XpEvent and ProblemSubmission, uses `badgeProgress` and `xpRankOf`.
- `DEFAULT_GOALS` (internal) — 5 problems a week, 4 active days a week, 500 XP a month.
- `windowStats(uid, start, end)` (internal) — XP gained, distinct problems solved, and active days (excluding demo-mode submissions) within a date window.
- `getProgress(user, profile)` (exported) — Returns:
  - level progress and next-level XP;
  - global XP rank;
  - streak;
  - goals (defaults merged with the profile's);
  - this week's stats with days left;
  - this month against last month;
  - milestones: next level, next streak milestone with its XP, and the top 3 partially-progressed count badges;
  - all badges with progress.

**`services/recommendations.js`** — Pure matching logic for students and jobs; no database access.
- `norm`, `words` (internal) — Lowercasing and title tokenising. Drops generic job words (developer, engineer, intern, …) and words of 2 characters or fewer.
- `isEligibleYear(opportunity, graduationYear)` (exported) — True if the listing has no year list, the student has no year, or the year is listed.
- `scoreOpportunity(student, opp)` (exported) — Scores 0–100:
  - up to 60 for required-skill coverage, weighted by self-rated proficiency (0.5 base if no required skills);
  - up to 10 for preferred skills;
  - +15 for a graduation-year match, or +10 if the listing has no year restriction;
  - +10 if a preferred-role keyword is in the title;
  - +5 for fresher or 0–1 roles, or −15 for a senior role when the student has no experience.
  
  Returns `{score, eligible, overlap, matchedSkills, missingSkills, reasons}`.
- `isOpen(opp, now)` (internal) — Published (or no status) and deadline not passed.
- `ruleBasedRecommender` (exported object) — `recommend(student, opps, {now, excludeIds, limit})`: open, non-excluded listings that are eligible, overlap and score ≥ 30, sorted by score.
- `getRecommender()` (exported) — Returns the rule-based recommender (the hook for a future AI recommender).

**`services/recruiter.js`** — Recruiter portal: company, listings (create/edit/publish/close/delete), applicant pipeline, status changes, messaging, overview, and new-listing match notifications. Touches Profile, Company, Opportunity, Application and the `user` collection. Uses `candidates.js` and `scoreOpportunity`.
- `RecruiterError` (exported class); `STATUS_LABEL` (internal); `CONTACTABLE` (exported: shortlisted/interview_scheduled/selected).
- `recruiterContext(user)` (exported) — Loads the recruiter's Profile and the Company they own (409 if no company is set up, 403 if they do not own it).
- `owns(company, user, opp)` (internal) — The listing belongs to the company or was posted by the user.
- `ownListing(user, id)` / `ownApplication(user, applicationId)` (internal) — Ownership-checked loaders. They return 404, not 403, for others' ids.
- `getCompany(user)` (exported) — The company with a `hasLogo` flag.
- `updateCompany(user, data)` (exported) — Updates the company (blank optional fields unset), syncs the denormalised `companyName`/`companyDescription` onto the company's manual listings, and logs the activity.
- `setCompanyLogo(user, fileId)` (exported) — Sets or clears `logoFileId` and returns the previous id.
- `listingFields(data, company)` (internal) — Builds listing fields: deduplicated skills, sorted years, INR salary object, company name and description.
- `publishedStatus(company)` (internal) — "published" for verified companies, else "pending_review".
- `listOwnListings(user)` (exported) — Manual listings with applicant counts (withdrawn excluded) and counts by status.
- `getOwnListing(user, id)` (exported) — The listing plus a `companyVerified` flag.
- `createListing(user, data)` (exported) — Creates a manual, on-platform listing as draft or published/pending. Logs the activity; if it went live, calls `notifyMatchingStudents`.
- `updateListing(user, id, data)` (exported) — Updates the fields and clears `moderationNote`. The status follows the draft/publish request with the verification rule. Logs the activity and notifies matches if it went live.
- `setListingState(user, id, action)` (exported) — publish / reopen / close / draft transitions. Returns 409 for an invalid transition, or when reopening past the deadline. Logs the activity and notifies matches when the listing goes live.
- `deleteListing(user, id)` (exported) — Hard-deletes only if there are no applications (409 otherwise). Logs the activity.
- `notifyMatchingStudents(opp)` (exported) — Runs once per listing (claims `notifiedAt` atomically) and only when published. Scores all active students and sends `new_opportunity` notifications to the top 50 that are eligible, overlap and score ≥ 60.
- `getPipeline(user, listingId)` (exported) — The listing's applications (oldest first) with candidate summaries (full, not privacy-filtered) and match scores.
- `getApplicant(user, applicationId)` (exported) — Full application, candidate summary (`forRecruiter`), match details. Includes the candidate's email only once they are contactable.
- `changeApplicationStatus(user, applicationId, {status, note, interviewAt})` (exported) — Refuses withdrawn applications and same-status changes (except rescheduling an interview). Updates the status atomically with a history push and an optional `interviewAt`. Notifies the student (with the interview time in IST or the configured time zone) and logs the activity.
- `messageCandidate(user, applicationId, body)` (exported) — Only for CONTACTABLE statuses. Pushes the message onto `Application.messages`, notifies the student with a snippet truncated to 140 characters, and logs the activity.
- `recruiterOverview(user)` (exported) — Listing totals (live/pending/drafts), applicant totals by status, new applicants this week, 6 recent applicants, and the next 5 interviews with names.

**`services/streaks.js`** — Daily coding streak on `Profile.streak`, with milestone XP.
- `recordCodingDay(userId, now)` (exported) — A second call on the same day is a no-op. Yesterday → today extends the streak; any gap resets it to 1. The update is a compare-and-set on `lastActivityDate`, retried up to 3 times; it returns null if all retries lose. At a `XP_RULES.streakMilestones` day count it awards milestone XP once and sends a `streak_milestone` notification. Returns `{current, longest, extended, milestoneXp}`.

**`services/submissions.js`** — AlgoArena Run/Submit: runs code, judges it, records it and applies rewards. Uses `@/lib/execution/runner` (`runTests`, `runCustom`) and `@/lib/execution/engine` (`isExecutionConfigured`, `executionMode`: paiza/Judge0). Touches ProblemSubmission and DailyChallengeCompletion. **Execution-demo fallback:** with no runner configured, Run returns the expected sample outputs and Submit stores a `not_executed` submission that earns no XP.
- `SubmissionError` (exported class).
- `sampleTests(problem)` (internal) — Converts problem samples into visible test cases.
- `runCode({slug, language, code, customInput}, {allowUnpublished})` (exported) — "Run": runs custom input (`runCustom`) or the sample tests (`runTests`). Demo mode returns `{executed:false, samples}`. Nothing is stored.
- `judgeAndRecord(user, problem, {language, code, contestId, isDailyChallenge})` (exported) — Runs the sample and hidden tests and creates a ProblemSubmission with status, pass counts, runtime, memory, failed-test index and hidden flag, compile output and mode. Demo mode stores `not_executed` without running. Returns `{executed, submission, verdict, failed}`.
- `applyRewards(user, problem, submission, {accepted, daily})` (exported) — If accepted:
  - first-solve XP (`problem.xpReward`, refId = problemId);
  - if this is today's daily challenge, creates a DailyChallengeCompletion and awards the daily bonus XP once;
  - stores `xpAwarded` on the submission.
  
  For every judged submission it also calls `recordCodingDay` (streak plus milestone XP) and `evaluateAchievements`. Returns `{rewards, streak}`.
- `verdictPayload(judged)` (exported) — Client-safe verdict shape: status, passed/total, time, memory, compile output, failed `{index, hidden}`.
- `submitSolution(user, {slug, language, code})` (exported) — Library "Submit": loads the problem with tests, checks whether it is today's daily challenge, judges and records it, applies rewards and logs `submission.<status>`. Demo mode logs `submission.saved_demo` and returns a message telling you to set `CODE_RUNNER`.
- `listMySubmissions(userId, problemId, {contestId, limit})` (exported) — The caller's own submissions for a problem, newest first, including code (optionally scoped to one contest).

---

#### How the services fit together

- **Coding:** `app/api/algoarena/run` and `/submit` call `runCode` and `submitSolution` in `submissions.js`. Problem data comes from `problems.js`, the runner from `lib/execution`. Each judged submission goes `judgeAndRecord` → `applyRewards`, which awards XP through `gamification.awardXp` (the only XP writer, idempotent through the `xp_events` unique index), counts the streak day (`streaks.recordCodingDay`), adds the daily bonus (`daily.js`) and checks badges (`achievements.evaluateAchievements`, which itself awards XP and notifies).
- **Contests:** `/api/contests/[slug]/submit` reuses that pipeline through `contestSubmit`, then writes a ContestSubmission and rebuilds standings from those rows (`recomputeStandings`). `getContest`/`getStandings` finalise ended contests once (rank badges, result notifications). `contestScheduler.ensureScheduledContests` auto-creates series contests, triggered from the contests page or the cron route.
- **Assessments:** start → autosave → `submitAttempt` follows the same pattern: XP ledger, skill verification on the Profile, notification, badges.
- **Jobs:**
  - **Import:** `jobSync.syncSource` pulls Remotive, Arbeitnow, Himalayas, Jobicy and Adzuna into Opportunity, under Integration locks and intervals. It runs from `/api/cron/sync-jobs`, from the SkillBridge page through `after()` when `anySourceDue()`, or from the admin "sync" route. `refreshExternalContests` and the Codeforces problem-set sync run on the same cron.
  - **Matching:** `opportunities.js` and `dashboard.js` score listings with `recommendations.scoreOpportunity`.
  - **Applying:** students apply or withdraw through `applications.js`, which uses GridFS from `files.js`. Recruiters work the pipeline in `recruiter.js`, built on `candidates.js`.
  - **Notifications:** new manual listings, or ones an admin approves, fan out once through `notifyMatchingStudents`.
- **Admin:** `admin.js` and `adminContent.js` back `/admin/*` pages and `/api/admin/*` routes; every change is audited as `admin.*` in the activity log.
- **Calling pattern:** Server Component pages in `app/(app)/…` call read services directly (dashboard, leaderboard, progress, listLibrary, listContests, …). Route handlers in `app/api/…` call mutation services and convert the per-service error classes (via `lib/*/route*.js` helpers) into HTTP status codes. `activity.notify` and `logActivity` are called from nearly every mutation and never throw.
- **Demo mode** (no MONGODB_URI) is handled in landing, problems, daily, assessments (list only), leaderboard and opportunities; the sync and external services become no-ops.


---

## 5. Foundation (`lib/`, `proxy.js`, `hooks/`) — function reference


#### (root)
**`proxy.js`** — The Next.js 16 request proxy (the old "middleware"). It does two things: blocks cross-site writes to `/api/*` (a CSRF check) and does a quick, cookie-only login gate on protected pages.
- `proxy(request)` (exported) — For `/api/*`: if the method is POST/PUT/PATCH/DELETE, the path is not under `/api/auth/`, and `isSameOrigin` fails, it returns a 403 JSON response; otherwise it passes the request through. For paths matching `PROTECTED_PREFIXES` with no Better Auth session cookie, it redirects to `/login?next=<path+search>`. Everything else passes through. It only checks whether the cookie exists, not whether the session is valid.
- `config` (exported const) — `matcher` covering `/api/:path*` plus `/dashboard`, `/achievements`, `/applications`, `/assessments/attempt`, `/recruiter`, `/admin`, `/profile`, `/settings`, `/onboarding`, `/continue` (each with `/:path*`).
- `UNSAFE` (internal const) — The set of methods that change state.

#### hooks/
**`hooks/useSectionSave.js`** — Client hook that saves one profile section. Used by `components/profile/BasicsSection.js`, `ListSection.js`, `SkillsSection.js`, `components/progress/GoalsCard.js` and `components/settings/PrivacySettings.js`.
- `useSectionSave(section, onSaved)` (exported) — Sends `PATCH /api/profile/${section}` with a JSON body. Returns `{ save, status, error, clearError }`, where status is `idle | saving | saved | error`. `saved` drops back to `idle` after 2.2 s. On a failed response, `error` holds the server's `error` message; on a network failure it says "You appear to be offline". `save` returns the response data, or `null` on failure.
- `save(body)` (returned) — Runs the PATCH and calls `onSaved(data)` on success.
- `clearError()` (returned) — Clears `error` and resets status from `error` to `idle`.

#### lib/ (top level)
**`lib/env.js`** — Pure startup check of environment variables. Called by `instrumentation.js` and `scripts/test-security.mjs`.
- `checkEnv(env = process.env)` (exported) — Returns `{ errors, warnings, mode }`.
  - With no `MONGODB_URI`, it returns at once with `mode: "demo"` and one warning.
  - Otherwise it checks: the Mongo URI scheme; `BETTER_AUTH_SECRET` is present and at least 32 characters (and not placeholder-like in production); `BETTER_AUTH_URL` is a valid URL and https in production unless localhost; the Google ID and secret are both set or both unset; `JUDGE0_URL` is valid (warns if not https in production, errors if localhost in production); `JUDGE0_API_HOST` is not set without a key; `CODE_RUNNER` is only `paiza` or `demo`; `CRON_SECRET` is at least 16 characters.
  - It warns about a missing `GITHUB_TOKEN` or `CRON_SECRET`, no code runner, and `DEMO_USER_PASSWORD` set in production.
- `isLocal(url)` (internal arrow) — Tests whether a URL is localhost, 127.0.0.1 or [::1].

**`lib/navigation.js`** — The floating dock's items for each role. Used by the `app/(app)` layout; icon keys map to `components/app/AppDock.js`.
- `dockItemsFor(role)` (exported) — Returns up to 8 `{ href, label, icon }` items:
  - **student:** Dashboard, AlgoArena, Contests, Assessments, SkillBridge, Leaderboard, Achievements, Edit profile.
  - **recruiter:** Overview, Listings, Find students, Company, SkillBridge, Leaderboard, Edit profile, Settings.
  - **admin:** Overview, Users, Companies, Problems, Question bank, Contests, Listings, Reports.
  - **any other value:** Home, the public sections, profile and settings.

#### lib/admin/
**`lib/admin/route.js`** — Wrapper for admin-only Route Handlers. Used by 12 `app/api/admin/**` routes. It imports `AdminError` from `@/services/admin`, so here `lib` depends on `services`.
- `adminRoute(handler, { schema, limit = 120, bucket = "default" })` (exported) — Returns `async (request, { params })`. Steps:
  1. `requireApiUser` with `roles: ["admin"]`.
  2. Rate limit with key `admin:${bucket}:${userId}`, `limit` per 60 s.
  3. Optional zod `parseJson`.
  4. Calls `handler({ user, data, params: await params, request })`; a plain return value is wrapped in `NextResponse.json`.
  5. Errors: `AdminError` → its status; Mongoose `ValidationError` → 422 with the first message; anything else → logged, 500.

#### lib/api/
**`lib/api/http.js`** — Server-only JSON fetch helper for third-party APIs. Used by `lib/api/providers.js` and, for `ExternalApiError`, by `services/jobSync`, `externalProfiles`, `externalContests` and `codeforcesProblems`.
- `ExternalApiError` (exported class) — An `Error` with `source`, `code` (`not_found | rate_limited | unavailable | bad_response`) and `status`.
- `fetchJson(url, { source, headers, timeoutMs = 8000, retries = 2 })` (exported) — GET with a SkillArena User-Agent, `AbortSignal.timeout` and `cache: "no-store"`.
  - Network errors and a body that drops mid-download are retried with backoff (400 ms × 2^attempt).
  - A body that isn't JSON throws `bad_response`; 404 throws `not_found`.
  - 429 (or 403 with `x-ratelimit-remaining: 0`) is `rate_limited`; other failures are `unavailable`.
  - Only 5xx, or 429 with `Retry-After` ≤ 5 s, is retried. It throws the last error.
- `sleep(ms)` (internal arrow) — A promise delay.

**`lib/api/providers.js`** — Server-only clients for every outside source: GitHub, Codeforces, the job boards, contest lists and the Judge0 health check. Used by `services/jobSync`, `externalProfiles`, `externalContests`, `codeforcesProblems`, and by `lib/execution/engine` (dynamic import).
- `GITHUB_USERNAME` (exported regex) — Valid GitHub login: 1–39 characters, alphanumerics and single hyphens.
- `CODEFORCES_HANDLE` (exported regex) — `[A-Za-z0-9_.-]{3,24}`.
- `githubHeaders()` (internal) — API-version and Accept headers, plus a Bearer `GITHUB_TOKEN` when set.
- `fetchGithubSummary(username)` (exported) — Validates the name and fetches `/users/:name`. It rejects accounts that aren't `type: "User"`, fetches up to 50 owned repos sorted by last push, and returns `mapGithub(user, repos)`.
- `codeforces(method, params)` (internal) — Calls the Codeforces API (1 retry) and returns `data.result`. A non-OK status throws `not_found` if the comment says "not found", otherwise `bad_response`.
- `fetchCodeforcesSummary(handle)` (exported) — Validates the handle, calls `user.info` (turning an HTTP 400 into `not_found`), then `user.rating`, and returns `mapCodeforces`.
- `fetchRemotiveJobs(catalogue)` (exported) — Remotive `software-dev` feed (15 s timeout). Returns `{ fetched, items }` of mapped non-null jobs.
- `fetchArbeitnowJobs(catalogue)` (exported) — Arbeitnow job-board API (25 s timeout, 1 retry). Returns `{ fetched, items }`.
- `fetchHimalayasJobs(catalogue)` (exported) — Two searches ("software engineer", "software intern"), de-duplicated by guid or applicationLink, then mapped.
- `fetchJobicyJobs(catalogue)` (exported) — Jobicy's 50 newest remote dev jobs, mapped.
- `adzunaConfigured()` (exported) — True when `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` are both set.
- `fetchAdzunaJobs(catalogue)` (exported) — Throws `unavailable` if not configured. Otherwise runs two Adzuna India IT searches ("intern", "software developer"; 50 results each; last 30 days), de-duplicates by id and maps.
- `fetchCodeforcesUpcoming()` (exported) — `contest.list?gym=false` → `mapCodeforcesContests`.
- `fetchLeetcodeUpcoming()` (exported) — POSTs the unofficial `leetcode.com/graphql` `upcomingContests` query with raw `fetch` (10 s timeout) → `mapLeetcodeContests`. Throws `unavailable` or `bad_response`.
- `fetchCodechefUpcoming()` (exported) — CodeChef contests list → `mapCodechefContests(future_contests)`.
- `fetchCodeforcesProblemset()` (exported) — Full `problemset.problems` (30 s timeout) → `mapCodeforcesProblems`.
- `checkJudge0()` (exported) — Calls `GET ${JUDGE0_URL}/about` with RapidAPI or X-Auth-Token headers and no retries. Returns `{ configured, ok, version | error, latencyMs }`, or `{ configured: false }` when no URL is set.

#### lib/api/contests/
**`lib/api/contests/map.js`** — Pure mappers for other platforms' contest lists and the Codeforces problem set. Used by `providers.js` and `scripts/test-external.mjs`.
- `validDate(d)` (internal arrow) — Returns the Date if it is valid, else null.
- `mapCodeforcesContests(result, now)` (exported) — Keeps `phase === "BEFORE"` contests that start in the future. Returns `{ platform: "codeforces", id: "cf-<id>", title (≤160), startsAt ISO, durationMinutes, url }`.
- `mapLeetcodeContests(list, now)` (exported) — Keeps future contests whose slug matches `[a-z0-9-]+`. Returns the same shape with an `lc-` id and a leetcode.com URL.
- `mapCodechefContests(list, now)` (exported) — Parses `contest_start_date_iso` and keeps future contests with an alphanumeric `contest_code`. Uses a `cc-` id; duration comes from `contest_duration`.
- `mapCodeforcesProblems(result)` (exported) — Keeps only `PROGRAMMING` problems whose index matches `[A-Z][0-9]?`. Joins `solvedCount` from `problemStatistics`, drops the `*special` tag, and returns `{ key, contestId, index, name, rating|null, tags (≤12), solvedCount, url }`.

#### lib/api/jobs/
**`lib/api/jobs/map.js`** — Pure mappers that turn job-board listings into SkillArena `Opportunity` fields. Used by `providers.js` and `scripts/test-external.mjs`.
- `ENTITIES` (internal const) — Table of named HTML entities.
- `decodeEntities(s)` (internal arrow) — Decodes decimal, hex and named entities.
- `htmlToText(html, max = 10000)` (exported) — Converts HTML to plain text:
  - Unescapes entity-escaped HTML once first.
  - Removes script, style, iframe and noscript blocks.
  - Turns `<br>` into a newline and `<li>` into "• ", adds newlines after block tags, and strips the remaining tags.
  - Decodes entities, strips tags a second time (they can appear only after decoding), collapses whitespace and blank lines, and truncates with "…".
- `SKILL_ALIASES` (exported const) — Lower-case alias → catalogue name (js/es6 → JavaScript, golang → Go, mysql → SQL, and so on).
- `TAG_ONLY` (internal const) — Ordinary words (go, c, git, node, …) that count only when they appear as tags.
- `escape(s)` (internal arrow) — Escapes regex special characters.
- `extractSkills({ tags, title, text }, catalogue)` (exported) — Matches tags (also split on `/` and `,`) against the catalogue and aliases. Then scans the title plus the first 6,000 characters of text with word-boundary regexes that handle C++ and Node.js, skipping `TAG_ONLY` terms. Returns up to 12 catalogue names, de-duplicated. Order follows tags first, then catalogue order; the doc comment says "most specific first", but nothing sorts by specificity.
- `parseSalary(raw)` (exported) — Detects EUR, USD or INR (returns null if none). Takes the first one or two numbers (`k` = ×1000) as min and max, and detects the period (hour, month, otherwise year). Returns `{ min, max, currency, period }`, or null when a yearly max is under 1000.
- `has(list, re)` (internal arrow) — True if any item matches `re`.
- `safeUrl(raw)` (exported) — Returns the normalized URL if it is http or https, else null.
- `arbeitnowType(types)` (internal) — Maps English and German job-type labels to internship, part_time, freelance or full_time.
- `arbeitnowLevel(types, title)` (internal) — Returns "fresher", "3+" or "1-3" using English and German seniority keywords.
- `REMOTIVE_TYPE` (internal const) — Remotive `job_type` → our type; contract maps to freelance.
- `remotiveLevel(title)` (internal) — Experience level from title keywords.
- `TECH_TITLE` (internal regex) — Matches tech-role words in a title.
- `mapRemotiveJob(job, catalogue)` (exported) — Returns null without an id, safe URL, title or company. Otherwise returns opportunity fields: `source: "remotive"`, always remote, location from `candidate_required_location`, first 8 skills as required and the rest as preferred, salary from `parseSalary`, external apply, and a UTC-normalized `postedAt`.
- `mapArbeitnowJob(job, catalogue)` (exported) — Keyed by `slug`. Keeps only tech roles (2+ skills, or 1 skill plus a tech title). Work mode is remote or onsite; location falls back to Germany; no salary; `postedAt` from the unix `created_at`.
- `levelFrom(labels, title)` (internal) — General experience-level classifier used by the Himalayas, Jobicy and Adzuna mappers.
- `typeFrom(labels, title)` (internal) — General job-type classifier: internship, part_time, freelance or full_time.
- `mapHimalayasJob(job, catalogue)` (exported) — Id is the guid or applicationLink. Same tech filter as Arbeitnow. Location is "Remote · regions"; salary only when there is a min and a valid 3-letter currency, with the period from `salaryPeriod`; also sets `applicationDeadline` from `expiryDate`.
- `mapJobicyJob(job, catalogue)` (exported) — Needs at least 1 extracted skill. Yearly salary only when there is a min and a valid currency; location from `jobGeo`.
- `mapAdzunaJob(job, catalogue)` (exported) — Keeps the job if it has skills or a tech title. Detects the work mode from text (remote, hybrid or onsite) and reads the type from `contract_time` and `contract_type`. INR yearly salary is kept only when `salary_is_predicted !== "1"`.

#### lib/api/profiles/
**`lib/api/profiles/map.js`** — Pure mappers for GitHub and Codeforces profile summaries. Used by `providers.js`, `components/profile/ExternalStats.js` (rank colour) and `scripts/test-external.mjs`.
- `mapGithub(user, repos)` (exported) — Ignores forked and archived repos. Returns `{ login, name, publicRepos, followers, following, createdAt, totalStars, topLanguages (top 5 by repo count), featured (top 4 by stars then most recent push; URL kept only for github.com), lastPushAt }`.
- `mapCodeforces(info, history)` (exported) — Returns `{ handle, rating, maxRating, rank (default "unrated"), maxRank, contribution, contestCount, bestRank (lowest place), recent (last 20 contests) }`.
- `codeforcesRankColor(rank)` (exported) — Hex colour for a Codeforces rank title, from grandmaster red down to grey.

#### lib/assessments/
**`lib/assessments/routeHelpers.js`** — Turns errors into responses for the three assessment API routes (`[slug]/start`, `attempts/[id]`, `attempts/[id]/submit`).
- `assessmentErrorResponse(error, fallback)` (exported) — `AssessmentError` (from `@/services/assessments`) → `apiError(status, message)`; anything else is logged and returns a 500 with the fallback text.

**`lib/assessments/scoring.js`** — Pure assessment scoring. Used by `services/assessments`, `services/candidates`, `components/assessments/AssessmentCard.js` and `scripts/test-assessments.mjs`.
- `scoreAttempt(questions, answers)` (exported) — Compares each chosen index with `q.answer`; unanswered counts as wrong. Returns `{ score, total, answered, percentage (rounded), topicScores { topic: { correct, total } } (missing topic → "General"), perQuestion [{ id, chosen, correct, answered }] }`.
- `proficiencyFor(percentage)` (exported) — ≥90 Expert (4), ≥75 Advanced (3), ≥50 Intermediate (2), otherwise Beginner (1); null or undefined → null.
- `skillProficiencyFromScore(percentage)` (exported) — Profile proficiency 5 if ≥95, 4 if ≥85, else 3.
- `VERIFY_THRESHOLD` (exported const) — 80: the score needed to mark profile skills as verified.
- `CATEGORY_SKILLS` (exported const) — Assessment category → profile skill names it verifies (`c_cpp` → C and C++, `dsa` → Data Structures and Algorithms, aptitude and logical → Problem Solving, interview → none).
- `shuffle(list, random = Math.random)` (exported) — Fisher–Yates on a copy, with an injectable random source.

#### lib/auth/
**`lib/auth/config.js`** — Better Auth factory with no `server-only` import, so seed and admin scripts can reuse it. Used by `lib/auth/auth.js` and 2 scripts.
- `createAuth({ client, dbName, onUserCreated })` (exported) — Returns a `betterAuth` instance:
  - MongoDB adapter; email and password with 8–128 character passwords.
  - Google OAuth (with `prompt: select_account`) only when both credentials are set.
  - Extra user fields `role` (default "student") and `banned` (default false), both `input: false` so clients can't set them.
  - Sessions last 7 days and refresh daily.
  - Rate limit stored in the database: 100 per 60 s by default, sign-in/email 8 per 60 s, sign-up/email 5 per 60 s.
  - Hooks: before a session is created, it reads `user.banned` and throws FORBIDDEN if set; after a user is created, it calls `onUserCreated`.
  - Plugins: `nextCookies()`, kept last.

**`lib/auth/auth.js`** — Lazy server-side Better Auth singleton. Used by `app/api/auth/[...all]`, the settings page, `guards.js` and `session.js`.
- `cache` (internal) — `globalThis.__skillarenaAuth`, holding `{ auth, client }` across hot reloads.
- `createProfileFor(user)` (internal) — Connects Mongoose and upserts a `Profile` with `$setOnInsert` userId and fullName (name, or the email's local part).
- `getAuth()` (exported) — Returns null in demo mode (no `MONGODB_URI`). Otherwise it creates one `MongoClient` and `createAuth({ client, dbName: MONGODB_DB, onUserCreated: createProfileFor })` once and returns the cached instance.

**`lib/auth/client.js`** — Browser Better Auth client. Used by `components/auth`, `components/settings` and `components/app`.
- `authClient` (exported const) — `createAuthClient()` against the same origin.
- `signIn`, `signUp`, `signOut`, `useSession` (exported, destructured from `authClient`).

**`lib/auth/guards.js`** — API-side authentication and validation helpers. Imported by about 28 files: most API routes plus `lib/admin`, `lib/recruiter`, `lib/files`, `lib/contests`, `lib/assessments` and `lib/utils/rateLimit`.
- `apiError(status, message, details)` (exported) — `NextResponse.json({ error, details? }, { status })`.
- `requireApiUser(request, { roles })` (exported) — Returns `{ user }` or `{ response }`: 503 in demo mode, 401 with no session, 403 if banned, 403 if the role isn't allowed. The user's role defaults to "student".
- `optionalApiUser(request)` (exported) — The signed-in, non-banned user (role defaulted), or null; never an error.
- `parseJson(request, schema)` (exported) — Reads the JSON body (400 if it isn't JSON) and runs `schema.safeParse`. On failure returns a 422 with the first message and a `details` list of `{ path, message }`.

**`lib/auth/routes.js`** — Shared route constants. Used by `proxy.js`, `session.js`, `components/auth`, `app/continue` and `app/api/onboarding`.
- `HOME_BY_ROLE` (internal const) — student → `/dashboard`, recruiter → `/recruiter`, admin → `/admin`.
- `homeFor(role)` (exported) — The role's home path, falling back to `/profile`.
- `PROTECTED_PREFIXES` (exported const) — The 10 page prefixes that need sign-in (the same list as the proxy matcher).
- `safeNext(next, fallback = "/continue")` (exported) — Allows only same-site relative paths: must start with `/`, and must not start with `//` or `/\`.

**`lib/auth/session.js`** — Server-component helpers for the current user. Used by about 42 pages and layouts.
- `getCurrentUser` (exported; `React.cache`'d async) — Always awaits `headers()` first, so pages render per request. Returns null in demo mode, when signed out, or when banned. Otherwise returns `{ user: { id, name, email, image, role }, profile }`, with the profile loaded via `Profile.findOne(...).lean()` and JSON-cloned.
- `requireUser({ next = "/continue", onboarding = false })` (exported) — Redirects to `/login?next=…` when signed out, to `/onboarding` if onboarding isn't finished, and (on the onboarding page itself) to `homeFor(role)` once it is. Returns the current user.
- `requireRole(roles, options)` (exported) — `requireUser`, then redirects users with any other role to their own home.

#### lib/contests/
**`lib/contests/routeHelpers.js`** — Turns errors into responses for 4 `app/api/contests/[slug]/*` routes (submit, standings, run, registration).
- `contestErrorResponse(error, fallback)` (exported) — `ContestError`, `SubmissionError` or `ExecutionUnavailableError` → `apiError(status, message)`; anything else is logged and returns a 500.

**`lib/contests/schedule.js`** — Pure schedule maths for the auto-created recurring contests. Used by `services/contestScheduler` and `scripts/test-scoring.mjs`.
- `SERIES` (exported const) — Two series:
  - **weekly:** "SkillArena Weekly #n", slug `weekly-n`, from 22 Nov 2026 05:00 UTC, every 7 days, 90 minutes, 5-minute penalty; slots easy 300, medium 400, medium 500, hard 600.
  - **round:** "SkillArena Round #n (Div. 2)", from 28 Nov 2026 14:30 UTC, every 14 days, 120 minutes, 10-minute penalty; slots easy 500, easy 1000, medium 1500, medium 2000, hard 2500.
- `DAY`, `AHEAD_MS` (internal consts) — 1 day; 15 days of look-ahead.
- `upcomingNumbers(series, now, ahead)` (exported) — The 1-based contest numbers whose start falls after `now` and no later than `now + ahead`.
- `startOf(series, n)` (exported) — Start Date of contest n.
- `pickProblems(slots, pool, lastUsed, seed)` (exported) — For each `[difficulty, points]` slot, picks the unused pool problem of that difficulty that was used least recently (never-used first), breaking ties with a seeded hash. Returns `{ problemId, points, position }`, or null when the slot can't be filled.
- `hash(s)` (internal) — Simple 31-multiplier string hash mod 1,000,003.

**`lib/contests/scoring.js`** — Pure ICPC-style contest standings. Used by `services/contests`, `services/leaderboard` and `scripts/test-scoring.mjs`.
- `NOT_PENALISED` (internal const) — compilation_error, internal_error, not_executed, pending.
- `computeStandings(submissions, points, { penaltyPerWrong = 10, participants })` (exported) — Builds a row per user, seeded from `participants`.
  - The first accept of a problem scores its points and adds penalty = accept minute + `penaltyPerWrong` × earlier wrong attempts.
  - Statuses in `NOT_PENALISED` aren't counted as attempts.
  - Sort order: score desc, penalty asc, last-accept minute asc, then userId. Ties on all three share a rank (1, 2, 2, 4).
  - Returns rows `{ userId, score, penaltyMinutes, solvedCount, submissions, lastAcceptMinute, problems, rank }`.
- `rankBy(rows, value)` (exported) — Competition ranking over an already-sorted list, by a value getter; returns copies with `rank`.

#### lib/db/
**`lib/db/mongoose.js`** — The shared Mongoose connection. Used by about 33 files (24 services plus `lib/auth`, `lib/utils/rateLimit`, `lib/files` and a few API routes).
- `connectToDatabase()` (exported) — Throws if `MONGODB_URI` is unset. Connects once (dbName `MONGODB_DB`, 8 s server-selection timeout, pool of 10), caches the connection and promise on `globalThis.__skillarenaMongoose`, and clears the cached promise if the connection fails.

#### lib/db/models/
**`lib/db/models/_shared.js`** — Schema helpers shared by every model file.
- `Schema`, `ObjectId` (exported) — Mongoose `Schema` and `Schema.Types.ObjectId`.
- `USER_REF` (exported const) — `"user"`, the Better Auth collection that models reference.
- `model(name, schema, collection)` (exported) — Outside production, deletes a cached model first so schema edits apply on hot reload; then returns the cached model or compiles it with a fixed collection name.
- `baseOptions` (exported const) — Timestamps on, no `__v`, `toJSON` includes virtuals (the `id` string) and removes `_id`.
- `DIFFICULTIES`, `LANGUAGES`, `ROLES` (exported consts) — easy/medium/hard; python/java/cpp/javascript; student/recruiter/admin.

**`lib/db/models/index.js`** — Barrel that re-exports every model; its comment maps the spec's tables to collections. Imported by 28 services, scripts, `lib/auth` and some pages.
- Re-exports: `Profile`; `Skill`, `Problem`, `ProblemSubmission`, `DailyChallenge`, `DailyChallengeCompletion`; `Contest`, `ContestParticipant`, `ContestSubmission`; `Assessment`, `Question`, `AssessmentAttempt`, `ASSESSMENT_CATEGORY_KEYS`; `Achievement`, `UserAchievement`, `XpEvent`; `Company`, `Opportunity`, `SavedOpportunity`, `Application`, `APPLICATION_STATUSES`; `ActivityLog`, `Notification`, `ContentReport`; `CfProblem`, `ExternalCache`, `ExternalProfile`, `Integration`.

**`lib/db/models/profile.js`** — One profile per user, with skills, education, experience and projects embedded.
- **Model `Profile`** (collection `profiles`).
  - Identity: `userId` (unique), `fullName`, `avatarFileId` (GridFS), `headline`, `bio`, `location`.
  - Student: `college`, `degree`, `department`, `graduationYear`, `preferredRoles[]`, `skills[]` (`skillId`, `name`, `proficiency` 1–5, `verified`, `source` self/assessment; no `_id`), `education[]`, `experience[]` (type enum), `projects[]` (`techStack`, `repoUrl`, `liveUrl`), `githubUsername`, `linkedinUrl`, `codeforcesHandle`, `resumeFileId`.
  - Recruiter: `companyId`, `jobTitle`.
  - Server-managed: `xp`, `level`, `skillLevel` enum, `streak { current, longest, lastActivityDate }`.
  - `goals { weeklyProblems, weeklyActiveDays, monthlyXp }`.
  - Privacy: `isPublic`, `visibility { email, resume, education, experience, projects, codingStats, assessmentScores, github, linkedin }`.
  - Flags: `onboardingComplete`, `isActive`, `isSample`.
- **Indexes:** `xp -1`, `skills.name`, `graduationYear`, `companyId`, text index on fullName, headline and college.
- No methods, statics or hooks.

**`lib/db/models/algoarena.js`** — Practice models: skills, problems, submissions and daily challenges.
- **`Skill`** (`skills`) — `name`, `category` (language/technical/tool/soft). Unique case-insensitive index on `name` (collation strength 2).
- **`Problem`** (`problems`) — `slug` (unique), `title`, `description`, `difficulty`, `topics[]`, `concepts[]`, `isInterview`, input/output format, `constraints`, `samples[]`, `hiddenTests[]` (**select: false**), `hints[]`, time/space complexity, `xpReward` (default 10), `isPublished`, `createdBy`. Indexes: `{ difficulty, isPublished }`, `topics`, text on title and description.
- **`ProblemSubmission`** (`problem_submissions`) — `userId`, `problemId`, `contestId`, `language`, `code` (≤64k), `status` enum (accepted…not_executed), `passedCount`, `totalCount`, `failedTest { index, hidden }`, `compileOutput`, `isDailyChallenge`, `runtimeMs`, `memoryKb`, `executionMode` (judge0/paiza/demo), `xpAwarded`, `isSample`. Indexes: `{ userId, createdAt -1 }`, `{ userId, problemId, status }`, `{ problemId, createdAt -1 }`.
- **`DailyChallenge`** (`daily_challenges`) — `date` (unique YYYY-MM-DD; the comment says UTC day), `problemId`, `bonusXp` (default 15).
- **`DailyChallengeCompletion`** (`daily_challenge_completions`) — `userId`, `date`, `problemId`, `submissionId`, `xpAwarded`. Unique `{ userId, date }`.
- No methods or hooks.

**`lib/db/models/contests.js`** — Contest models.
- **`Contest`** (`contests`) — `slug` (unique), `title`, `description`, `startsAt`, `endsAt` (validator: must be after `startsAt`), `problems[] { problemId, points, position }`, `penaltyMinutesPerWrong` (default 10), `isPublished`, `finalizedAt`, `createdBy`. Indexes: `startsAt`, `endsAt -1`.
- **`ContestParticipant`** (`contest_participants`) — `contestId`, `userId`, `score`, `solvedCount`, `penaltyMinutes`, `submissions`, `rank`, `isSample`. Indexes: unique `{ contestId, userId }`, `{ contestId, score -1, penaltyMinutes 1 }`, `userId`.
- **`ContestSubmission`** (`contest_submissions`) — `contestId`, `userId`, `problemId`, `submissionId` (unique), `language`, `status`, `accepted`, `minute`, `pointsAwarded`. Index `{ contestId, userId, problemId, createdAt }`.

**`lib/db/models/assessments.js`** — Assessment models.
- `ASSESSMENT_CATEGORY_KEYS` (exported const) — python, java, javascript, c_cpp, dsa, dbms, os, cn, oop, aptitude, logical, interview.
- **`Assessment`** (`assessments`) — `slug` (unique), `title`, `category`, `difficulty` (includes mixed), `description`, `durationMinutes` 1–180, `questionCount` 1–100, `passPercentage` (60), `xpReward` (40), `isPublished`, `createdBy`. Index `{ category, isPublished }`.
- **`Question`** (`questions`) — `category`, `topic`, `difficulty`, `prompt`, `options[]` (validator: 2–6 options), `answer` (**select: false**; the validator checks the index is within the options, reading the update's options when run as an update validator), `explanation` (**select: false**), `isActive`, `createdBy`. Index `{ category, difficulty, isActive }`.
- **`AssessmentAttempt`** (`assessment_attempts`) — `userId`, `assessmentId`, `questionIds[]`, `answers[]` (number or null), `flagged[]`, `difficulty`, `status` (in_progress/submitted/expired), `startedAt`, `expiresAt`, `submittedAt`, `score`, `total`, `percentage`, `passed`, `topicScores` (Map of `{ correct, total }`), `xpAwarded`, `isSample`. Indexes: `{ userId, createdAt -1 }`, `{ userId, assessmentId, status }`, `{ assessmentId, percentage -1 }`.

**`lib/db/models/gamification.js`** — Achievements and the XP ledger.
- **`Achievement`** (`achievements`) — `code` (unique), `name`, `description`, `icon` (lucide icon name), `category` enum, `criteria { type, threshold }`, `xpBonus`.
- **`UserAchievement`** (`user_achievements`) — `userId`, `achievementId`, `earnedAt`. Unique `{ userId, achievementId }`.
- **`XpEvent`** (`xp_events`; createdAt only) — `userId`, `amount`, `reason` enum (problem_solved, daily_challenge, contest_participation, assessment_passed, assessment_milestone, streak_milestone, profile_complete, achievement, admin_adjustment), `refId`, `isSample`. Indexes: unique `{ userId, reason, refId }` (stops the same reward twice), `{ createdAt -1, userId }`.

**`lib/db/models/skillbridge.js`** — Jobs and careers models.
- **`Company`** (`recruiter_companies`) — `slug` (unique), `name`, `description`, `website`, `logoFileId`, `industry`, `size` enum, `location`, `ownerId` (null = admin-managed), `isVerified`, `reviewedAt`, `verificationNote`, `isSample`. Index `ownerId`.
- **`Opportunity`** (`opportunities`) — `title`, `companyId`, `companyName`, `companyDescription`, `description`, `type` enum (6 values), `workMode`, `location`, `experienceLevel` (fresher/0-1/1-3/3+), `requiredSkills[]`, `preferredSkills[]`, `eligibility`, `graduationYears[]`, `salary { min, max, currency (default INR), period }`, `applicationDeadline`, `applyMethod` (platform/external), `applyUrl`, `source` (manual/remotive/arbeitnow/himalayas/jobicy/adzuna), `externalId`, `lastSeenAt`, `postedBy`, `postedAt`, `notifiedAt`, `moderationNote`, `status` (draft/pending_review/published/closed/rejected; default pending_review), `isSample`.
  - Indexes: `{ status, postedAt -1 }`, `requiredSkills`, `{ type, workMode, experienceLevel }`, `companyId`, unique partial `{ source, externalId }` (only where externalId is a string), text on title, companyName, description and requiredSkills.
  - The header comment mentions only Remotive and Arbeitnow, though the enum lists 5 sources.
- **`SavedOpportunity`** (`saved_opportunities`) — `userId`, `opportunityId`, `isSample`. Unique `{ userId, opportunityId }`.
- `APPLICATION_STATUSES` (exported const) — applied, under_review, shortlisted, interview_scheduled, rejected, selected, withdrawn.
- **`Application`** (`applications`) — `opportunityId`, `studentId`, `resumeFileId`, `coverLetter`, `status`, `statusNote`, `interviewAt`, `history[] { status, changedBy, note, at }`, `messages[] { from, body, at }`, `appliedAt`, `isSample`. Indexes: unique `{ opportunityId, studentId }`, `{ studentId, appliedAt -1 }`, `{ opportunityId, status }`.

**`lib/db/models/activity.js`** — Audit log, notifications and reports.
- **`ActivityLog`** (`activity_logs`; createdAt only) — `userId`, `action`, `entityType`, `entityId`, `metadata` (Mixed). Indexes: `{ userId, createdAt -1 }`, `{ action, createdAt -1 }`.
- **`Notification`** (`notifications`) — `userId`, `type` enum (9 values: application_status, new_application, new_opportunity, contest_reminder, assessment_result, achievement, streak_milestone, level_up, system), `title`, `body`, `link`, `isRead`. Index `{ userId, isRead, createdAt -1 }`.
- **`ContentReport`** (`content_reports`) — `reporterId`, `entityType` (opportunity/profile/company/problem/question), `entityId`, `reason` enum, `details`, `status` (open/dismissed/actioned), `resolvedBy`, `resolvedAt`. Indexes: `{ status, createdAt -1 }`, unique `{ reporterId, entityType, entityId }`.

**`lib/db/models/integrations.js`** — Caches of outside data and job-sync state.
- **`ExternalProfile`** (`external_profiles`) — `userId`, `provider` (github/codeforces), `handle`, `data` (last good summary), `fetchedAt`, `status` (ok/not_found/error/pending), `error`, `attemptedAt`. Unique `{ userId, provider }`.
- **`Integration`** (`integrations`) — `key` (unique; one of the 5 job boards), `lockedUntil` (a sync is running), `lastRunAt`, `lastSuccessAt`, `lastError`, `lastStats { fetched, kept, created, updated, closed }`, `trigger` (auto/admin/cron).
- **`ExternalCache`** (`external_cache`) — `key` (unique), `data`, `fetchedAt`, `attemptedAt`, `error`.
- **`CfProblem`** (`cf_problems`; no timestamps) — `key` (unique, e.g. "2290H"), `contestId`, `index`, `name`, `rating`, `tags[]`, `solvedCount`, `url`, `seenAt`. Indexes: `{ rating, solvedCount -1 }`, `{ tags, rating }`, `{ contestId -1, index }`.

#### lib/execution/
**`lib/execution/errors.js`** — The shared execution error class.
- `ExecutionUnavailableError` (exported class) — `Error` with `status` (default 503).

**`lib/execution/languages.js`** — Supported languages. Used by the AlgoArena components (2), a service, `validations/algoarena` and `judge0`.
- `LANGUAGES` (exported const) — python, java, cpp, javascript, each with `{ label, monaco, judge0Id (71/62/54/63), timeLimit (3/4/2/3 s) }`.
- `LANGUAGE_KEYS` (exported const) — `Object.keys(LANGUAGES)`.
- `judge0LanguageId(language)` (exported) — The id from the `JUDGE0_LANGUAGE_IDS` JSON override if set, else the default; falls back to the default if the JSON is invalid.

**`lib/execution/judge0.js`** — Server-only Judge0 client. Used by `engine.js`, `lib/contests/routeHelpers` (for the error class) and a script.
- `ExecutionUnavailableError` (re-exported).
- `isExecutionConfigured()` (exported) — `Boolean(JUDGE0_URL)`. This differs from `engine.isExecutionConfigured`, which also counts Paiza.
- `headers()` (internal) — Content-Type, plus RapidAPI key and host, or `X-Auth-Token` when only a key is set.
- `b64(s)` / `unb64(s)` (internal arrows) — UTF-8 base64 encode and decode.
- `mapStatus(id)` (internal) — Judge0 status id → accepted (3), wrong_answer (4), time_limit_exceeded (5), compilation_error (6), runtime_error (7–12), otherwise internal_error.
- `executeOnce({ language, code, stdin })` (exported) — POSTs base64 code and stdin with `wait=true`, CPU time limit, wall time = 3× CPU, 256 MB memory, 30 s timeout. Throws `ExecutionUnavailableError` on network failure, 429, 401/403 or any other non-OK response. Returns `{ status ("ran" for accepted or wrong_answer, else the mapped status), stdout, stderr, compileOutput, message, timeMs, memoryKb }`.

**`lib/execution/paiza.js`** — Server-only Paiza.io runner, using the `guest` key unless `PAIZA_API_KEY` is set.
- `BASE`, `KEY()`, `LANG`, `sleep` (internal) — API base URL, API key getter, language-name map, delay.
- `call(path, init)` (internal) — Fetch with a 25 s timeout. Throws `ExecutionUnavailableError` on network failure, 429, non-OK, unreadable JSON or a `data.error`.
- `executeOnce({ language, code, stdin })` (exported) — Same contract as Judge0's. Calls `create` with longpoll (10 s), then polls `get_details` up to 30 times, 500 ms apart, until `completed`. Maps a build failure to compilation_error, timeout to time_limit_exceeded, failure or non-zero exit code to runtime_error, success to "ran", anything else to internal_error. Memory is converted to KB by dividing by 1000.
- `checkPaiza()` (exported) — Runs Python `print(6 * 7)` and reports `{ configured, ok (stdout is "42"), latencyMs, error? }`.

**`lib/execution/engine.js`** — Server-only runner selector. Used by `runner.js`, 2 services, `app/api/health`, `app/api/algoarena/{run,submit}` and the problem and contest pages.
- `ExecutionUnavailableError` (re-exported).
- `executionMode()` (exported) — "judge0" if `JUDGE0_URL` is set, else "paiza" if `CODE_RUNNER=paiza`, else "demo".
- `isExecutionConfigured()` (exported) — Mode is not "demo".
- `parallelRuns()` (exported) — 3 for Paiza, 1 otherwise.
- `executeOnce(args)` (exported) — Hands off to the Judge0 or Paiza `executeOnce`; throws `ExecutionUnavailableError` in demo mode.
- `checkRunner()` (exported) — Admin health status `{ mode, label, ...check }`. Uses `checkPaiza`, or a dynamically imported `checkJudge0`, or returns demo as not configured.

**`lib/execution/runner.js`** — Server-only test runner. Used by `services/submissions`.
- `normalizeOutput(text)` (exported) — Converts CRLF to LF, trims trailing whitespace on each line, and removes trailing newlines.
- `clip(s, n = 2000)` (internal arrow) — Truncates with "… (truncated)".
- `runTests({ language, code, tests })` (exported) — Runs tests in batches of `parallelRuns()` but reports like a judge that stops at the first failure.
  - A compilation error returns at once with no results.
  - Hidden tests report only index, status, passed and time; visible tests also include input, expected, actual and stderr.
  - Returns `{ status, passed, total, timeMs (max), memoryKb (max), results, compileOutput? }`.
- `runCustom({ language, code, input })` (exported) — One run with custom stdin. Returns `{ status, output, stderr, compileOutput, timeMs, memoryKb }`, each text field clipped.

#### lib/files/
**`lib/files/uploadRoute.js`** — Shared upload handlers for a user's own file. Used by `app/api/profile/resume` and `app/api/profile/avatar`.
- `ownFileHandlers(kind, field, { roles })` (exported) — Returns `{ POST, DELETE }`.
- `POST(request)` (internal, returned) — Auth check; rate limit of 10 per 10 minutes per user and kind; reads multipart form data (400 if invalid); `storeUpload(kind, file, userId)`; `setProfileFile(user, field, fileId)`; then deletes the previous file. Returns `{ fileId, completion, xp }`. `UploadError` → its status; anything else → 500.
- `DELETE(request)` (internal, returned) — Auth check, sets the field to null, deletes the previous file, returns `{ completion }`. Not rate-limited, and has no try/catch.

#### lib/recruiter/
**`lib/recruiter/route.js`** — Wrapper for recruiter-only Route Handlers. Used by 7 `app/api/recruiter/**` routes.
- `recruiterRoute(handler, { schema, limit = 60 })` (exported) — Same pattern as `adminRoute`: role `recruiter`, rate key `recruiter:${userId}` per 60 s (no per-route bucket), optional zod body. `RecruiterError` → its status; `ValidationError` → 422; anything else → 500.

#### lib/security/
**`lib/security/headers.js`** — Security headers for every response. Used by `next.config.mjs` and `scripts/test-security.mjs`.
- `securityHeaders({ production })` (exported) — Returns `[{ key, value }]`:
  - A CSP of self plus `cdn.jsdelivr.net` (Monaco) and Google photo images, with `'unsafe-inline'` scripts. Development adds `'unsafe-eval'` and `ws:`/`wss:`; production adds `upgrade-insecure-requests`.
  - `frame-ancestors`, `frame-src` and `object-src` are `'none'`.
  - Also: `nosniff`, `X-Frame-Options: DENY`, `strict-origin-when-cross-origin` referrer policy, a restrictive Permissions-Policy, COOP `same-origin`, and HSTS (2 years, preload) in production only.

**`lib/security/origin.js`** — CSRF origin check. Used by `proxy.js` and a security test script.
- `isSameOrigin(request, publicUrl = BETTER_AUTH_URL)` (exported) — Returns true when Origin is missing (treated as a non-browser client) and false for `"null"` or an origin that doesn't parse. Otherwise it is true only if the origin's host matches `x-forwarded-host`, `host`, `nextUrl.host` or the host of `BETTER_AUTH_URL`.

#### lib/utils/
**`lib/utils/cn.js`** — Class-name joiner, used in about 54 components.
- `cn(...parts)` (exported) — Joins the truthy parts with spaces.

**`lib/utils/dataMode.js`** — Detects database vs demo mode. Used in about 25 places (services, `lib/auth`, `rateLimit`, health and file routes).
- `isDatabaseConfigured()` (exported) — `Boolean(MONGODB_URI)`.
- `getDataMode()` (exported) — "database" or "demo".
- `isGoogleAuthConfigured()` (exported) — True when both Google OAuth variables are set.

**`lib/utils/files.js`** — Upload rules and file-type detection from content. Used by 2 services and 3 component folders.
- `UPLOAD_RULES` (exported const) — resume (bucket `resumes`, 4 MB, pdf/doc/docx), avatar (`avatars`, 2 MB, png/jpeg/webp), logo (`logos`, 2 MB, png/jpeg/webp), each with a `label`.
- `CONTENT_TYPES` (exported const) — File type → MIME type.
- `startsWith(buf, bytes, offset)` (internal arrow) — Compares magic bytes.
- `detectFileType(buf, filename)` (exported) — Returns pdf, doc (OLE2), docx (zip header **and** a `.docx` filename), png, jpeg, webp (RIFF…WEBP) or null; also null for buffers under 12 bytes.
- `safeFilename(name, fallback = "file")` (exported) — Keeps only the last path segment, strips characters other than `[\w.\- ]`, and limits the result to 100 characters.

**`lib/utils/format.js`** — Display labels and salary formatting for SkillBridge. Used by 4 SkillBridge components, a service, and recruiter, landing, admin and job-detail screens. Depends on `@/data/opportunities`.
- `TYPE_LABEL`, `MODE_LABEL`, `EXPERIENCE_LABEL` (exported consts) — Key → label maps built from the data lists.
- `SOURCE_LABEL` (exported const) — manual → "SkillArena", plus the 5 job-board names.
- `compact(n)` (internal arrow) — ≥100,000 → "x.xL" (lakh); ≥1000 → "Nk"; otherwise the number as is.
- `formatSalary(salary)` (exported) — "₹25k–30k/mo"-style text with a $, € or ₹ symbol and a /mo, /yr, /hr or " total" suffix; null when there is no min.

**`lib/utils/profileCompletion.js`** — Profile completion percentage. Used by `services/achievements`, `dashboard`, `profiles` and the profile page.
- `STUDENT_CHECKS` (internal const) — 10 checks: name, photo, headline, college and degree, graduation year, 3+ skills, education, a project, GitHub or LinkedIn, resume.
- `RECRUITER_CHECKS` (internal const) — 4 checks: name, photo, job title, company.
- `profileCompletion(profile, user)` (exported) — Returns `{ percent, missing[] }`, picking the recruiter checks when `user.role === "recruiter"`.

**`lib/utils/rateLimit.js`** — Server-only rate limiter. Used by about 20 files (the admin, recruiter and upload wrappers plus several API routes).
- `buckets` (internal) — In-memory `Map` on `globalThis`, used as the fallback.
- `memoryLimit(key, { limit, windowMs })` (internal) — Sliding window of timestamps per key. Returns `{ ok }` or `{ ok: false, retryAfter }`. Clears every bucket once there are more than 10k keys.
- `state` / `collection()` (internal) — Connects Mongoose and returns the `rate_limits` collection, creating a TTL index on `expiresAt` once.
- `databaseLimit(key, { limit, windowMs })` (internal) — Fixed window: upserts `_id = key:windowStart` with `$inc count`, retrying once on a duplicate-key error. Returns blocked with `retryAfter` when the count exceeds the limit.
- `rateLimit(key, options)` (exported) — Uses memory in demo mode, otherwise MongoDB, falling back to memory if the database call fails.
- `limitOrNull(key, options)` (exported) — Returns null when allowed, or a 429 `apiError` with a `Retry-After` header.

**`lib/utils/time.js`** — Calendar-day maths in the platform time zone. Used by about 32 files (services, components, scripts).
- `APP_TIMEZONE` (exported const) — `NEXT_PUBLIC_APP_TIMEZONE`, or "Asia/Kolkata".
- `dayKey(date)` (exported) — "YYYY-MM-DD" for that date in the platform time zone.
- `shiftDay(key, n)` (exported) — The day key `n` days **before** `key` (negative n moves forward).
- `lastDays(count, endKey)` (exported) — `count` day keys ending at `endKey`, oldest first.
- `zoneOffset(date)` (internal) — The time zone's "+05:30"-style offset at `date`.
- `dayStart(key)` (exported) — The instant the platform day `key` begins.
- `weekStartKey(key)` (exported) — The Monday of that week.
- `monthStartKey(key)` (exported) — "YYYY-MM-01".
- `nextDayStart(now)` (exported) — ISO string of the next platform midnight (when the daily challenge resets).
- `relativeTime(date, now)` (exported) — `Intl.RelativeTimeFormat` text in seconds, minutes, hours, days or months.

**`lib/utils/xp.js`** — XP and level rules. Used by 8 services, the seed script, demo data, and the profile and landing components.
- `XP_RULES` (exported const) — Problem solved easy/medium/hard 10/30/50; daily challenge +15; contest participation 20; assessment passed 40; 90% assessment milestone 25; profile complete 50; streak milestones 7 days → 30, 30 → 120, 100 → 400.
- `levelForXp(xp)` (exported) — `floor(sqrt(xp / 25)) + 1`.
- `xpForLevel(level)` (exported) — `25 × (level − 1)²`.
- `levelProgress(xp)` (exported) — `{ level, current, needed, toNext, percent }` within the current level.
- `skillLevelFor(level)` (exported) — Level ≥15 expert, ≥10 advanced, ≥5 intermediate, otherwise beginner.

#### lib/validations/
**`lib/validations/common.js`** — Shared zod field builders, used by the other validation files.
- `blankToUndefined(v)` (internal arrow) — Turns a whitespace-only string into undefined.
- `text(max, label)` (exported) — Required trimmed string, 1 to `max` characters, with labelled error messages.
- `optText(max, label)` (exported) — Optional trimmed string; blank becomes undefined.
- `optUrl(label)` (exported) — Optional URL limited to http(s), up to 300 characters.
- `optYear(label)` (exported) — Optional integer year 1980–2100; accepts numeric strings; "" and null become undefined.
- `optDate` (exported const) — Optional date parsed with `z.coerce.date()`; blank becomes undefined.

**`lib/validations/profile.js`** — Zod schemas for profile writes, all `.strict()` so server-managed fields are rejected. Used by `app/api/profile/[section]` and `app/api/onboarding`.
- `onboardingSchema` (exported) — Union keyed on `role`: student `{ college, graduationYear (required) }` or recruiter `{ companyName, jobTitle }`.
- `githubUsername` (internal) — Strips a `github.com/` URL prefix and a trailing slash, then validates the username.
- `codeforcesHandle` (internal) — Trims, then checks `[\w.-]{3,24}`.
- `linkedinUrl` (internal) — `optUrl` that must be on linkedin.com.
- `basicsSchema` (exported) — fullName, headline, bio, location, college, degree, department, graduationYear, preferredRoles (≤10), jobTitle, githubUsername, linkedinUrl, codeforcesHandle.
- `skillsSchema` (exported) — `skills[]` of `{ name, proficiency 1–5 }`, up to 40.
- `educationItem`, `experienceItem`, `projectItem` (internal) — Item schemas; education and experience check that the end is not before the start.
- `educationSchema` (≤10), `experienceSchema` (≤20), `projectsSchema` (≤20) (exported) — Wrapping arrays.
- `VISIBILITY_KEYS` (internal const) — The 9 visibility flags.
- `privacySchema` (exported) — `{ isPublic, visibility: { each of the 9 flags: boolean } }`.
- `goalsSchema` (exported) — weeklyProblems 1–50, weeklyActiveDays 1–7, monthlyXp 50–20,000.
- `PROFILE_SECTIONS` (exported const) — Section name → schema (goals, basics, skills, education, experience, projects, privacy), used by `PATCH /api/profile/[section]`.

**`lib/validations/algoarena.js`** — Request schemas for run and submit. Used by `app/api/algoarena/{run,submit}` and `app/api/contests/[slug]/{run,submit}`.
- `slug`, `language`, `code` (internal) — Problem slug `[a-z0-9-]` up to 120 characters; enum of `LANGUAGE_KEYS`; code 1–64,000 characters.
- `runSchema` (exported) — `{ slug, language, code, customInput? (≤10,000) }`.
- `submitSchema` (exported) — `{ slug, language, code }`.
- `contestRunSchema` (exported) — `{ problemSlug, language, code, customInput? }`.
- `contestSubmitSchema` (exported) — `{ problemSlug, language, code }`.

**`lib/validations/assessments.js`** — Attempt schemas, used by the start and attempt routes.
- `startSchema` (exported) — `{ difficulty: mixed | easy | medium | hard }`.
- `saveSchema` (exported) — `{ answers: (int 0–9 | null)[] up to 100, flagged: int 0–99 [] up to 100 }`.

**`lib/validations/recruiter.js`** — Recruiter schemas, used by 7 recruiter routes (via `recruiterRoute`) and a service.
- `companySchema` (exported) — name, description, website (URL), industry, size enum, location.
- `skillList`, `amount` (internal) — Up to 20 skills of at most 60 characters; an optional salary number from 0 to 100M that accepts numeric strings.
- `opportunitySchema` (exported) — title, description, type, workMode, location, experienceLevel, requiredSkills (≥1), preferredSkills, eligibility, graduationYears (≤8), salaryMin/salaryMax/salaryPeriod (default month), applicationDeadline, status (draft or published, default published). Refines: max ≥ min, and the deadline is in the future.
- `RECRUITER_STATUSES` (exported const) — under_review, shortlisted, interview_scheduled, selected, rejected.
- `statusChangeSchema` (exported) — `{ status, note?, interviewAt? }`; interview_scheduled needs a future `interviewAt`.
- `messageSchema` (exported) — `{ body }`, up to 2,000 characters.
- `listingStateSchema` (exported) — `{ action: publish | close | reopen | draft }`.

**`lib/validations/admin.js`** — Admin console schemas. Used by about 12 admin routes, `app/api/reports` and a service. Depends on `@/data/assessments`.
- `userRoleSchema` (exported) — `{ role: student | recruiter, companyName? }`; admin can't be granted here.
- `userSuspendSchema` (exported) — `{ suspended, reason? }`; a reason is required when suspending.
- `companyDecisionSchema` (exported) — `{ action: verify | reject | unverify, note? }`.
- `listingDecisionSchema` (exported) — `{ action: approve | reject | take_down, note? }`; a note is required unless approving.
- `SLUG`, `slug`, `tags(label)`, `testCase` (internal) — Kebab-case slug of 3–80 characters; tag arrays of up to 12; test case `{ input, output (≤20k), explanation }`.
- `problemSchema` (exported) — Full problem editor payload: 1–5 samples, 1–30 hidden tests, ≥1 topic, ≤5 hints, xpReward 0–200, `isPublished` default false.
- `questionSchema` (exported) — category (from `ASSESSMENT_CATEGORIES`), topic, difficulty, prompt, 2–6 options, answer, explanation, isActive. Refines: the answer index is within the options, and options are unique ignoring case.
- `contestSchema` (exported) — title, slug, description, startsAt/endsAt (coerced dates), penalty 0–60, 1–10 problems `{ problemId (24-hex), points 1–5000 }`, isPublished. Refines: ends after it starts, at most 7 days long, no duplicate problems.
- `REPORT_REASONS` (exported const) — spam, misleading, inappropriate, incorrect, other.
- `reportSchema` (exported) — `{ entityType (opportunity/profile/problem/question), entityId (24-hex), reason, details? }`; details are required when the reason is "other". The model's enum also allows "company"; this schema does not.
- `reportDecisionSchema` (exported) — `{ action: dismiss | action, note? }`.

---

#### How lib fits together
1. **Request entry.** Every request first passes `proxy.js`. API writes must pass `lib/security/origin.isSameOrigin`, except Better Auth's own routes. Protected pages only need the session cookie to exist, checked against `lib/auth/routes.PROTECTED_PREFIXES`. The real checks come later: pages call `lib/auth/session` (`getCurrentUser` / `requireUser` / `requireRole`, which also enforce onboarding), and API routes call `lib/auth/guards.requireApiUser`.
2. **Route wrappers.** Most API routes go through `adminRoute` or `recruiterRoute`, or the `contests`/`assessments` error mappers and `ownFileHandlers`. Together these handle role checks, `lib/utils/rateLimit` (MongoDB fixed windows with a memory fallback), zod body validation via `parseJson` with the `lib/validations/*` schemas, and mapping service errors to the same `{ error }` JSON shape.
3. **Data and auth.** `lib/db/mongoose.connectToDatabase` is the single cached connection, and `lib/db/models` defines every collection. Better Auth (`config.js` → `auth.js`) uses its own `MongoClient` on the same database, owns the `user`/`session` collections, creates a `Profile` on sign-up, and blocks banned users when a session is created.
4. **Demo mode.** `lib/utils/dataMode` controls it: with no `MONGODB_URI`, `getAuth()` returns null, guards return 503, and services serve `/data` sample content. `lib/env.checkEnv` (run from `instrumentation.js`) validates the configuration at startup.
5. **Code execution.** `lib/execution/engine` picks Judge0, Paiza or demo mode; `runner.runTests` judges submissions and never returns hidden-test data.
6. **External data.** `lib/api/providers` uses `http.fetchJson` (timeouts and retries) and the pure `*/map.js` mappers for jobs, profiles and contests. Services save the results to MongoDB as a fallback copy.
7. **Pure helpers.** `contests/scoring`, `contests/schedule`, `assessments/scoring`, `utils/xp`, `utils/time` and `env` have no database dependency, so `scripts/test-*.mjs` can test them with plain Node.
8. **Response headers.** `security/headers` sets the CSP, HSTS and other headers through `next.config.mjs`.


---

## 6. UI components (`components/`)

Server pages load data and pass it as props; client components call `/api/...` with `fetch` and then `router.refresh()`.

| Folder | Main components and what they do |
| --- | --- |
| `algoarena/` | **Workspace** (split-pane IDE: problem panel, Monaco editor, Run/Submit, results; drafts saved in localStorage; contest mode), **CodeEditor** (Monaco, Ctrl+Enter run, Ctrl+Shift+Enter submit, textarea fallback), **ProblemPanel** (description, hints, past submissions), **ResultPanel** (verdict, failing test, XP/badge rewards), **ProblemTable** (client-side filters), **DailyChallengeCard**, **CfFilters**, **ArenaTabs**, **Confetti**, **DifficultyBadge** |
| `assessments/` | **AssessmentCard** (pick difficulty, start), **QuizRunner** (server-synced timer, autosave every change after 500 ms, auto-submit at 0, keyboard shortcuts), **ResultsView** + **ReviewList** (score, topics, answer review), **PerformancePanel** + **ScoreTrend** (charts) |
| `contests/` | **ContestCard**, **RegisterButton** (register/unregister), **Standings** (polls every 15 s while live), **ExternalContests** (Codeforces/LeetCode/CodeChef calendar) |
| `dashboard/` | **DashboardView** (whole student dashboard), **ActivityHeatmap**, **XpChart**, **AssessmentChart**, **TopicProgress**, **DifficultyBar**, **RecommendationList**, **StatusPill**, **DashCard** |
| `skillbridge/` | **FilterBar** (filters stored in URL), **OpportunityCard** (match %, tags), **SaveButton** (optimistic bookmark), **ApplyPanel** (resume choice + cover letter), **ApplicationsList** (status timeline, withdraw) |
| `profile/` | **ProfileEditor** + **BasicsSection**, **SkillsSection**, **ListSection** (education/experience/projects), **FilesSection** (avatar/resume upload), **ExternalStats** (GitHub & Codeforces cards), **PublicProfile**, `fields.js` (form kit) |
| `recruiter/` | **PipelineBoard** (Kanban of applicants), **CandidatePanel** (slide-over: status, interview, message), **CandidateDetails**, **StudentSearch**, **ListingForm**, **ListingsTable**, **CompanyForm**, **RecruiterGate** (`withRecruiter` → "link a company" state) |
| `admin/` | `shared.js` (**useAdminAction**, **FilterBar**, **LinkTabs**, **NoteAction**), **UsersTable**, **CompaniesList**, **ListingModeration**, **ReportsList**, **ReviewQueue**, **ProblemForm**/**ProblemsTable**, **QuestionBank**, **ContestForm**/**ContestsTable**, **IntegrationsPanel**, **SignupsChart** |
| `auth/` | **AuthPage**/**AuthScreen** (login + sign-up, Google, role cards), **OnboardingForm**, **ShowcasePanel** |
| `app/` | **AppDock** (role-based bottom dock), **NotificationBell**, **UserMenu** (sign out), **Avatar** |
| `landing/` | **Hero**, **Bento**, **HowItWorks**, **RecruiterSection**, **JoinSection**, **RotatingWord**, **Countdown** (reused across the app) |
| `leaderboard/`, `progress/`, `settings/` | **LeaderboardView** (tabs + podium), **ProgressView** + **GoalsCard**, **AccountSettings** (connect Google, change password) + **PrivacySettings** |
| `common/` | Shared primitives: **FloatingNav**, **FloatingDock**, **SlidingTabs**, **SlideButton**, **HoverCard**, **Reveal**, **NumberTicker**, **ProgressRing**, **ReportButton**, **TimeAgo**, **DemoBadge**, **Marquee**, **MotionProvider** |

Theme: light only, colours are `--sa-*` CSS variables in `app/globals.css` — violet = AlgoArena, teal = SkillBridge, amber = XP.
`hooks/useSectionSave.js` is the one custom hook: it PATCHes `/api/profile/<section>` and tracks saving/saved/error.

---

## 7. Scripts, data and config

### Scripts (`scripts/`)

| Script | Run with | Purpose |
| --- | --- | --- |
| `seed.mjs` | `npm run seed` | Fills MongoDB with skills, companies, 39 problems, assessments, jobs, contests, 15 daily challenges, 9 demo accounts and generated activity. Safe to re-run. |
| `make-admin.mjs` | `npm run make-admin -- <email>` | The only way to make an admin |
| `memory-db.mjs` | `npm run dev:memory-db` | Temporary in-memory MongoDB (seeded) for local dev / CI |
| `run-tests.mjs` | `npm test` | Runs all offline suites below |
| `test-scoring.mjs` | (in `npm test`) | Contest penalties, ranking, calendar/schedule maths |
| `test-assessments.mjs` | (in `npm test`) | Assessment scoring and question-bank integrity |
| `test-external.mjs` | `npm run test:external` | Job-board, GitHub, Codeforces and calendar mappers |
| `test-security.mjs` | `npm run test:security` | Env config check, security headers, CSRF origin check |
| `verify-problems.mjs` | (in `npm test`) | Runs reference solutions against all 207 tests |
| `test-seed.mjs` | `npm run test:seed` | Seeds an in-memory DB twice and checks counts/rules |
| `smoke-api.mjs` | `npm run test:smoke` | ~88 end-to-end HTTP checks against a running server (phases 2–11) |
| `build-problems.mjs` | `npm run build:problems` | Generates `data/problems/extra.js` expected outputs |
| `reference-solutions.mjs`, `problem-sources/` | — | Known-good solutions and source data for the extra 25 problems |
| `mock-judge0.mjs` | `node scripts/mock-judge0.mjs` | Fake Judge0 for local dev only (no sandbox) |
| `public-dns.mjs` | `node --import ./scripts/public-dns.mjs …` | Fixes `querySrv ECONNREFUSED` with `mongodb+srv://` |

### Sample data (`data/`)

| File | Contents |
| --- | --- |
| `data/demo/ids.js` | `demoId()` — stable ObjectIds shared by demo mode and the seeded DB |
| `data/demo/skills.js` | 34 skills in 4 categories |
| `data/demo/companies.js` | 8 fictional companies |
| `data/demo/users.js` | 9 demo accounts (6 students, 2 recruiters, 1 admin) |
| `data/demo/achievements.js` | 13 badges |
| `data/demo/contests.js` | 3 contests relative to "now" |
| `data/demo/activity.js` | `buildDemoActivity()` — deterministic 45-day activity generator |
| `data/problems/` | 39 problems (14 hand-written + 25 generated), `starterCode()` templates for Python, Java, C++, JS |
| `data/assessments/index.js` | 12 categories, 60 questions, 12 assessments |
| `data/opportunities/index.js` | 12 sample listings + type/work-mode/experience constants |

### Config

- **`next.config.mjs`** — security headers on every route, Cache Components, Tailwind via Turbopack.
- **`instrumentation.js`** — checks env vars at start-up (stops an unsafe production deploy) and logs errors.
- **`vercel.json`** — daily cron at 03:00 UTC → `/api/cron/sync-jobs`.
- **`.github/workflows/ci.yml`** — lint, `npm test`, build, `npm audit`, then seed test + end-to-end smoke tests.
- **`.env.example`** — every variable explained (MongoDB, Better Auth, Google, code runner, GitHub token, cron secret, Adzuna).
- **`DEPLOYMENT.md`** — free-tier deployment on Vercel + MongoDB Atlas M0.

---

## 8. StudyArena link (single sign-on and shared data)

StudyArena is a separate study app. This part is off unless both `STUDYARENA_URL` and `ECOSYSTEM_API_SECRET` are set.

| File | What it does |
| --- | --- |
| `app/api/sso/authorize` | Sends a signed-in user to StudyArena with a one-time code that lasts 60 seconds |
| `app/api/sso/token` | Lets StudyArena swap that code for the user, once |
| `app/api/ecosystem/users/[userId]/summary` | Profile basics and technical progress |
| `app/api/ecosystem/users/[userId]/problems` | Published problems for given topics, with solved flags |
| `app/api/ecosystem/users/[userId]/xp` | XP for a study milestone (once a day each, 40 XP daily cap) |
| `services/sso.js` | `issueCode`, `exchangeCode` |
| `services/ecosystem.js` | `getTechnicalSummary`, `listProblemsForTopics`, `awardStudyMilestone` |
| `lib/ecosystem/` | Allowed apps (`clients.js`), request signing (`hmac.js`), request checks (`verify.js`), XP rules (`study.js`) |
| `lib/db/models/ecosystem.js` | `SsoCode` and `EcosystemNonce` collections |
| `lib/auth/navigate.js` | `goTo`: full page load for API redirects, app router for everything else |
| `scripts/test-ecosystem.mjs` | Unit tests, part of `npm test` |
