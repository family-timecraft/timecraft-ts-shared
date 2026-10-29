import { z } from "zod";

/**
 * Pluggable authentication and registration contracts.
 *
 * Source of truth: `migration-research/shared-contracts-specification-v2.md` §2
 * and `migration-research/data-sync-architecture-en-v4.md` §2.
 * Phase 1 MVP baseline is `legacy_token`; `open_pow` / `invite_only`
 * (+ future `cloud_oauth_e2ee`) hook into the same `AuthMode` union and the
 * `IAuthStrategy` surface the relay implements.
 */

export const AuthModeSchema = z.enum([
	"legacy_token",
	"open_pow",
	"invite_only",
	"cloud_oauth_e2ee",
]);
export type AuthMode = z.infer<typeof AuthModeSchema>;

export const ClientRoleSchema = z.enum(["desktop", "parent", "child"]);
export type ClientRole = z.infer<typeof ClientRoleSchema>;

// ---------------------------------------------------------------------------
// Phase 1 MVP baseline: legacy static token
// ---------------------------------------------------------------------------

/** Desktop/mobile handshake against the relay's pre-shared `ADMIN_TOKEN`. */
export const LegacyAuthPayloadSchema = z.object({
	authMode: z.literal("legacy_token"),
	/** Pre-shared secret; compared constant-time, never logged. */
	token: z.string().min(1),
	role: ClientRoleSchema,
	/** Defaults to `"desktop"` in single-tenant mode. */
	familyId: z.string().min(1).optional(),
});
export type LegacyAuthPayload = z.infer<typeof LegacyAuthPayloadSchema>;

/**
 * First WS frame in `legacy_token` mode: `{ type: "auth", token, role }`.
 * The `auth` variant of the shared `EnvelopeSchema`; named here so the
 * relay can validate the handshake frame without pulling the full union.
 * `authMode` is optional because clients omit it in the default mode.
 */
export const LegacyWsAuthFrameSchema = z.object({
	type: z.literal("auth"),
	authMode: z.literal("legacy_token").optional(),
	token: z.string().min(1),
	familyId: z.string().min(1).optional(),
	role: ClientRoleSchema,
});
export type LegacyWsAuthFrame = z.infer<typeof LegacyWsAuthFrameSchema>;

// ---------------------------------------------------------------------------
// Phase 2 multi-tenant: proof-of-work registration handshake
// ---------------------------------------------------------------------------

/** 1. Desktop requests a computational challenge. */
export const ChallengeRequestSchema = z.object({
	clientVersion: z.string().min(1),
	timestampUnixMs: z.number().int().nonnegative(),
});
export type ChallengeRequest = z.infer<typeof ChallengeRequestSchema>;

/** 2. Relay issues a self-contained stateless challenge token. */
export const ChallengeResponseSchema = z.object({
	/** `base64url(salt || expiresAt || difficulty || HMAC)` — relay stores 0 bytes. */
	challengeId: z.string().min(1),
	powAlgo: z.literal("argon2id-v1"),
	memoryKiB: z.number().int().positive(),
	timeCost: z.number().int().positive(),
	parallelism: z.number().int().positive(),
	difficultyBits: z.number().int().nonnegative(),
	expiresAtUnixMs: z.number().int().nonnegative(),
});
export type ChallengeResponse = z.infer<typeof ChallengeResponseSchema>;

/** 32-byte key material, hex-encoded (64 chars). Enforced only where the spec states the encoding. */
const Hex32BytesSchema = z.string().regex(/^[0-9a-fA-F]{64}$/);

/** 3. Solved challenge with Ed25519 + X25519 identities. */
export const RegistrationPayloadSchema = z.object({
	challengeId: z.string().min(1),
	nonce: z.number().int().nonnegative(),
	publicKey: Hex32BytesSchema,
	/** `Base32(SHA256(publicKey)[0..16])`. */
	familyId: z.string().min(1),
	noiseStaticPublicKey: Hex32BytesSchema,
	noiseStaticSig: z.string().min(1),
	signature: z.string().min(1),
	/** Operator voucher, required when mode is `invite_only`. */
	inviteVoucher: z.string().min(1).optional(),
});
export type RegistrationPayload = z.infer<typeof RegistrationPayloadSchema>;

/** 4. Relay confirms channel allocation. */
export const RegistrationResponseSchema = z.object({
	status: z.literal("created"),
	familyId: z.string().min(1),
	unclaimedExpiresAtUnixMs: z.number().int().nonnegative(),
	relayOrigin: z.string().min(1),
});
export type RegistrationResponse = z.infer<typeof RegistrationResponseSchema>;

// ---------------------------------------------------------------------------
// Device pairing and SAS verification
// ---------------------------------------------------------------------------

/** Crockford Base32 single-use OTP (excludes I, L, O, U). */
const OtpSchema = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{8}$/);

/**
 * Compact dynamic QR payload rendered by the desktop GUI.
 * Version 1: carries the desktop's Web Push application-server key so
 * pairing itself delivers it — the PWA prefills its push subscription
 * with the scanned key.
 */
export const PairingQrPayloadSchema = z.object({
	v: z.literal(1),
	/** Canonical relay WebSocket URL. */
	srv: z.string().min(1),
	fid: z.string().min(1),
	otp: OtpSchema,
	/** `base64url` 32-byte desktop X25519 key. */
	dpk: z.string().min(1),
	/** `base64url` 65-byte P-256 public key (uncompressed point). */
	vapid: z.string().min(1),
});
export type PairingQrPayload = z.infer<typeof PairingQrPayloadSchema>;

export const DevicePairingRequestSchema = z.object({
	familyId: z.string().min(1),
	otp: OtpSchema,
	role: z.enum(["parent", "child"]),
	/** Persistent client-side UUID. */
	deviceId: z.string().min(1),
	clientHandshakePayload: z.string().min(1).optional(),
});
export type DevicePairingRequest = z.infer<typeof DevicePairingRequestSchema>;

export const DevicePairingResponseSchema = z.object({
	/** Rotating 7-day token. */
	refreshToken: z.string().min(1),
	/** 5-minute socket connection token. */
	sessionToken: z.string().min(1),
	familyId: z.string().min(1),
	role: z.enum(["parent", "child"]),
	/** 6-digit visual SAS check. */
	confirmationSasCode: z.string().regex(/^\d{6}$/),
});
export type DevicePairingResponse = z.infer<typeof DevicePairingResponseSchema>;

// ---------------------------------------------------------------------------
// Relay-side strategy surface (implemented per AuthMode, not validated)
// ---------------------------------------------------------------------------

/** Authenticated peer identity produced by any strategy. */
export interface AuthResult {
	familyId: string;
	role: ClientRole;
}

/**
 * Contract the relay's `IAuthStrategy` implementations satisfy
 * (`LegacyTokenStrategy` active in Phase 1; `open_pow` / `invite_only`
 * strategies plug in without changing call sites).
 */
export interface IAuthStrategy {
	readonly mode: AuthMode;
	authenticate(input: unknown): Promise<AuthResult>;
}
