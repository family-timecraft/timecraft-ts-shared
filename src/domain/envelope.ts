import { z } from "zod";
import { ClientRoleSchema, FamilyRoleSchema, LegacyWsAuthFrameSchema } from "./auth.js";

/**
 * WebSocket framing and RPC envelopes.
 *
 * Every frame crossing the relay boundary is an `Envelope` member,
 * discriminated by `type`. `familyId` scopes tenant isolation; RPC pairs
 * correlate by `requestId`; push fan-out carries `PushPayload`; reconnect
 * reconciliation runs the `sync_*` cycle.
 */

// ---------------------------------------------------------------------------
// Push broadcasts (desktop -> mobile sessions)
// ---------------------------------------------------------------------------

export const PushPayloadSchema = z.discriminatedUnion("event", [
	z.object({
		event: z.literal("data_version_changed"),
		domain: z.enum(["usage", "todo", "bonus", "coins"]),
		version: z.int().nonnegative(),
	}),
	z.object({
		event: z.literal("active_window_changed"),
		appName: z.string(),
		windowTitle: z.string(),
		tag: z.string(),
	}),
	z.object({
		event: z.literal("limit_warning"),
		tag: z.string(),
		remainingMinutes: z.number(),
	}),
	z.object({
		event: z.literal("limit_enforced"),
		tag: z.string(),
		action: z.enum(["freeze", "close", "lock"]),
	}),
]);
export type PushPayload = z.infer<typeof PushPayloadSchema>;

// ---------------------------------------------------------------------------
// Offline reconciliation
// ---------------------------------------------------------------------------

export const OfflineBufferedOperationSchema = z.object({
	cursor: z.int().nonnegative(),
	/** `${familyId}:${role}:${endpoint}:${requestId}` — replay returns the cached result. */
	idempotencyKey: z.string().min(1),
	createdAtUnixMs: z.int().nonnegative(),
	role: FamilyRoleSchema,
	endpoint: z.string().min(1),
	// Same v4.4+ key-required change as `params` above: keep the v3
	// key-optional semantics so forwarded/legacy ops without the key parse.
	payload: z.unknown().optional(),
});
export type OfflineBufferedOperation = z.infer<
	typeof OfflineBufferedOperationSchema
>;

// ---------------------------------------------------------------------------
// Envelope union
// ---------------------------------------------------------------------------

export const EnvelopeSchema = z.discriminatedUnion("type", [
	// -- Authentication & connection lifecycle --
	LegacyWsAuthFrameSchema,
	z.object({
		type: z.literal("ws_hello"),
		nonce: z.string().min(1),
		relayOrigin: z.string().min(1),
	}),
	z.object({
		type: z.literal("ws_auth"),
		familyId: z.string().min(1),
		role: z.literal("desktop"),
		signature: z.string().min(1),
	}),
	z.object({
		type: z.literal("ws_ready"),
		familyId: z.string().min(1),
		role: ClientRoleSchema,
		serverTime: z.number(),
	}),
	z.object({
		type: z.literal("mobile_auth"),
		familyId: z.string().min(1),
		sessionToken: z.string().min(1),
		role: FamilyRoleSchema,
	}),
	z.object({
		type: z.literal("auth_ack"),
		familyId: z.string().min(1),
		role: ClientRoleSchema,
		activePeers: z.int().nonnegative(),
	}),
	z.object({
		/**
		 * Relay → client room-presence snapshot, pushed to every socket in
		 * the room whenever membership changes (a desktop or mobile joins
		 * or leaves) and once to each client right after its `auth_ack`.
		 * `mobileCount` counts connected mobile clients only — the desktop
		 * is reported separately through `desktopPresent`.
		 */
		type: z.literal("presence"),
		familyId: z.string().min(1),
		desktopPresent: z.boolean(),
		mobileCount: z.int().nonnegative(),
	}),
	// -- Heartbeat & latency keep-alive --
	z.object({
		type: z.literal("heartbeat"),
		familyId: z.string().min(1),
		timestampUnixMs: z.int(),
	}),
	z.object({
		type: z.literal("heartbeat_ack"),
		familyId: z.string().min(1),
		timestampUnixMs: z.int(),
	}),
	// -- RPC request / response correlation (single-writer pattern) --
	z.object({
		type: z.literal("request"),
		requestId: z.string().min(1),
		familyId: z.string().min(1),
		endpoint: z.string().min(1),
		// v4.4+ makes bare `z.unknown()` keys required at parse time (v3 was
		// key-optional). `.optional()` preserves the v3 wire contract: the
		// relay's `params`-else-`payload` fallback (router.ts) documents
		// producers that omit `params`, and PWA rpc.ts defaults it to `null`.
		params: z.unknown().optional(),
	}),
	z.object({
		type: z.literal("response"),
		requestId: z.string().min(1),
		familyId: z.string().min(1),
		data: z.unknown().optional(),
		error: z.string().optional(),
	}),
	// -- Push event broadcast --
	z.object({
		type: z.literal("event"),
		familyId: z.string().min(1),
		payload: PushPayloadSchema,
	}),
	// -- E2EE carrier (opaque Noise IK blob; relay never inspects) --
	z.object({
		type: z.literal("e2ee_envelope"),
		familyId: z.string().min(1),
		recipientRole: ClientRoleSchema.optional(),
		ciphertextBase64: z.string().min(1),
	}),
	// -- Offline reconciliation cycle --
	z.object({
		type: z.literal("sync_request"),
		familyId: z.string().min(1),
		lastCursor: z.int().nonnegative(),
	}),
	z.object({
		type: z.literal("sync_response"),
		familyId: z.string().min(1),
		ops: z.array(OfflineBufferedOperationSchema),
		hasMore: z.boolean(),
	}),
	z.object({
		type: z.literal("sync_ack"),
		familyId: z.string().min(1),
		/** Every resolved cursor — applied, duplicate, or nacked. Removal is driven by this list. */
		cursors: z.array(z.int().nonnegative()),
		/**
		 * The subset of `cursors` the desktop dropped as terminal losers
		 * (REPLAY_DISCIPLINE: "the loser gets a nack + event"). Free-string
		 * reasons, not `TaskNackReasonSchema`: the relay only reports them,
		 * and a hard enum here would reject the whole ack — re-sticking the
		 * buffer — if a desktop ever emits a reason this relay predates.
		 * The desktop byte-gates its reasons against the shared vocabulary.
		 */
		nacked: z
			.array(
				z.object({
					cursor: z.int().nonnegative(),
					reason: z.string().min(1),
				}),
			)
			.optional(),
	}),
	// -- System errors & quota evictions --
	z.object({
		type: z.literal("error"),
		familyId: z.string().min(1).optional(),
		code: z.enum([
			"quota_exceeded",
			"buffer_exhausted",
			"auth_timeout",
			"rate_limited",
			"invalid_auth",
		]),
		message: z.string(),
		retryAfterSeconds: z.number().nonnegative().optional(),
	}),
]);
export type Envelope = z.infer<typeof EnvelopeSchema>;
