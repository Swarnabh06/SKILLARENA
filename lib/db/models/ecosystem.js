import { ObjectId, Schema, USER_REF, model } from "./_shared.js";

/*
 * sso_codes — one-time authorization codes for single sign-on into sister
 * apps (StudyArena). Only the SHA-256 of a code is stored; a code lives 60
 * seconds, is bound to one client, redirect URI and PKCE challenge, and is
 * marked used the moment it is exchanged. The TTL index removes old rows.
 */
const ssoCodeSchema = new Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    userId: { type: ObjectId, ref: USER_REF, required: true },
    clientId: { type: String, required: true },
    redirectUri: { type: String, required: true },
    codeChallenge: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
ssoCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 300 });
export const SsoCode = model("SsoCode", ssoCodeSchema, "sso_codes");

/*
 * ecosystem_nonces — nonces of signed server-to-server requests already seen,
 * so a captured request can't be replayed inside the 5-minute clock window.
 */
const ecosystemNonceSchema = new Schema(
  {
    _id: { type: String }, // `${client}:${nonce}`
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
ecosystemNonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const EcosystemNonce = model("EcosystemNonce", ecosystemNonceSchema, "ecosystem_nonces");
