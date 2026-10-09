/** Canonical public API — the only import surface siblings may use. */
export type {
	DateString,
	WindowSession,
	TagUsageSlice,
	DailyUsageSummary,
	TodoTask,
	CoinWallet,
	CoinLedgerEntry,
} from "./domain/models.js";
export {
	DateStringSchema,
	WindowSessionSchema,
	TagUsageSliceSchema,
	DailyUsageSummarySchema,
	TodoTaskSchema,
	CoinWalletSchema,
	CoinLedgerEntrySchema,
} from "./domain/models.js";

export type {
	PushPayload,
	OfflineBufferedOperation,
	Envelope,
} from "./domain/envelope.js";
export {
	PushPayloadSchema,
	OfflineBufferedOperationSchema,
	EnvelopeSchema,
} from "./domain/envelope.js";

export type {
	AuthMode,
	ClientRole,
	LegacyAuthPayload,
	ChallengeRequest,
	ChallengeResponse,
	RegistrationPayload,
	RegistrationResponse,
	PairingQrPayload,
	DevicePairingRequest,
	DevicePairingResponse,
	AuthResult,
	IAuthStrategy,
} from "./domain/auth.js";
export {
	AuthModeSchema,
	ClientRoleSchema,
	LegacyAuthPayloadSchema,
	ChallengeRequestSchema,
	ChallengeResponseSchema,
	RegistrationPayloadSchema,
	RegistrationResponseSchema,
	PairingQrPayloadSchema,
	DevicePairingRequestSchema,
	DevicePairingResponseSchema,
} from "./domain/auth.js";
