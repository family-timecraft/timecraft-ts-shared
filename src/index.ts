/** Canonical public API — the only import surface siblings may use. */
export type {
	DateString,
	WindowSession,
	TagUsageSlice,
	DailyUsageSummary,
	TagList,
	CoinWallet,
	CoinLedgerEntry,
} from "./domain/models.js";
export {
	DateStringSchema,
	WindowSessionSchema,
	TagUsageSliceSchema,
	DailyUsageSummarySchema,
	TagListSchema,
	CoinWalletSchema,
	CoinLedgerEntrySchema,
} from "./domain/models.js";

export type {
	TaskTemplateId,
	TaskStatus,
	RewardUnit,
	RecurrenceDay,
	TaskTemplate,
	TaskInstance,
	ProjectedTask,
	DayProjection,
	StaleTemplate,
	RegenerateReport,
} from "./domain/tasks.js";
export {
	TaskTemplateIdSchema,
	TaskStatusSchema,
	RewardUnitSchema,
	RecurrenceDaySchema,
	TaskTemplateSchema,
	TaskInstanceSchema,
	ProjectedTaskSchema,
	DayProjectionSchema,
	StaleTemplateSchema,
	RegenerateReportSchema,
} from "./domain/tasks.js";

export type {
	TaskRole,
	TaskCommand,
	TaskEndpointCapability,
	TaskNackReason,
} from "./domain/task-sync.js";
export {
	TaskRoleSchema,
	TaskCommandSchema,
	TaskEndpointCapabilitySchema,
	TASK_ENDPOINTS,
	MOBILE_RPC_ENDPOINTS,
	mobileEndpointReadOnly,
	REPLAY_DISCIPLINE,
	TaskNackReasonSchema,
	TASK_TIME_MODEL,
} from "./domain/task-sync.js";

export type {
	PushPayload,
	OfflineBufferedOperation,
	DeviceAssertEntry,
	DeviceRevocation,
	DeviceEvent,
	Envelope,
} from "./domain/envelope.js";
export {
	PushPayloadSchema,
	OfflineBufferedOperationSchema,
	DeviceAssertEntrySchema,
	DeviceRevocationSchema,
	DeviceEventSchema,
	EnvelopeSchema,
} from "./domain/envelope.js";

export type {
	AuthMode,
	ClientRole,
	FamilyRole,
	LegacyAuthPayload,
	LegacyWsAuthFrame,
	ChallengeRequest,
	ChallengeResponse,
	RegistrationPayload,
	RegistrationResponse,
	PairingQrPayload,
	DevicePairingMeta,
	DevicePairingRequest,
	DevicePairingResponse,
	AuthResult,
	IAuthStrategy,
} from "./domain/auth.js";
export {
	AuthModeSchema,
	ClientRoleSchema,
	FamilyRoleSchema,
	LegacyAuthPayloadSchema,
	LegacyWsAuthFrameSchema,
	ChallengeRequestSchema,
	ChallengeResponseSchema,
	RegistrationPayloadSchema,
	RegistrationResponseSchema,
	PairingQrPayloadSchema,
	DevicePairingMetaSchema,
	DevicePairingRequestSchema,
	DevicePairingResponseSchema,
} from "./domain/auth.js";

// ---------------------------------------------------------------------------
// Presentation helpers (pure, framework-free)
// ---------------------------------------------------------------------------

export { todayLocalDate } from "./presentation/format.js";
