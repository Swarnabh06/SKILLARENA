import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { ObjectId } from "mongodb";
import { connectToDatabase } from "@/lib/db/mongoose";
import { Profile, SsoCode } from "@/lib/db/models";
import { pkceChallenge } from "@/lib/ecosystem/clients";
import { sha256Hex } from "@/lib/ecosystem/hmac";

/**
 * Single sign-on into sister apps (StudyArena), OAuth authorization-code style
 * with PKCE. SkillArena stays the one place accounts are created and managed:
 * the sister app only learns *which* user signed in, then starts its own
 * session in the shared Better Auth `session` collection.
 */
const CODE_TTL_MS = 60_000;

export class SsoError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Issues a one-time code for `userId`. Only its hash is stored. */
export async function issueCode({ userId, clientId, redirectUri, codeChallenge }) {
  await connectToDatabase();
  const code = randomBytes(32).toString("base64url");
  await SsoCode.create({
    codeHash: sha256Hex(code),
    userId: new ObjectId(String(userId)),
    clientId,
    redirectUri,
    codeChallenge,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });
  return code;
}

function sameString(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Exchanges a code (once) for the signed-in user. The code is burned before
 * any other check, so a wrong verifier or redirect also invalidates it.
 * Returns { userId, name, email, image, role }.
 */
export async function exchangeCode({ code, codeVerifier, clientId, redirectUri }) {
  await connectToDatabase();
  const now = new Date();
  const row = await SsoCode.findOneAndUpdate(
    { codeHash: sha256Hex(code), usedAt: null, expiresAt: { $gt: now } },
    { $set: { usedAt: now } },
    { returnDocument: "before" },
  ).lean();
  if (!row) throw new SsoError("invalid_grant", "The sign-in code is invalid, expired or already used.");
  if (row.clientId !== clientId || row.redirectUri !== redirectUri) throw new SsoError("invalid_grant", "The sign-in code was issued to a different app.");
  if (!sameString(pkceChallenge(codeVerifier), row.codeChallenge)) throw new SsoError("invalid_grant", "PKCE verification failed.");

  const user = await mongoose.connection.collection("user").findOne(
    { _id: row.userId },
    { projection: { name: 1, email: 1, image: 1, role: 1, banned: 1 } },
  );
  if (!user || user.banned) throw new SsoError("access_denied", "This account can't sign in.");
  // Academic basics let StudyArena prefill its onboarding (degree, branch, college).
  const profile = await Profile.findOne({ userId: row.userId }, { college: 1, degree: 1, department: 1, graduationYear: 1 }).lean();
  return {
    userId: String(user._id),
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    role: user.role ?? "student",
    academic: {
      college: profile?.college ?? null,
      degree: profile?.degree ?? null,
      department: profile?.department ?? null,
      graduationYear: profile?.graduationYear ?? null,
    },
  };
}
