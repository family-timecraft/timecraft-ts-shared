import { z } from "zod";
import {
	ClientRoleSchema,
	DevicePairingMetaSchema,
	FamilyRoleSchema,
	LegacyWsAuthFrameSchema,
} from "./auth.js";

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

/**
 * Notification copy composed by the desktop — the single source of
 * message text (the desktop is the single writer). Clients render it
 * verbatim and keep their own table only as the fallback for frames
 * that predate it (older desktops, a manual `emit_family_event`).
 *
 * Nested rather than flat `title`/`body`/`tag` fields because three
 * variants already carry a `tag` that means the *group name*, not the
 * notification's coalescing tag.
 */
export const PushCopySchema = z.object({
	title: z.string(),
	body: z.string(),
	tag: z.string(),
});
export type PushCopy = z.infer<typeof PushCopySchema>;

export const PushPayloadSchema = z.discriminatedUnion("event", [
	z.object({
		event: z.literal("data_version_changed"),
		domain: z.enum(["usage", "todo", "bonus", "coins"]),
		version: z.int().nonnegative(),
		copy: PushCopySchema.optional(),
	}),
	z.object({
		event: z.literal("active_window_changed"),
		appName: z.string(),
		windowTitle: z.string(),
		tag: z.string(),
		copy: PushCopySchema.optional(),
	}),
	z.object({
		event: z.literal("limit_warning"),
		tag: z.string(),
		remainingMinutes: z.number(),
		copy: PushCopySchema.optional(),
	}),
	z.object({
		event: z.literal("limit_enforced"),
		tag: z.string(),
		action: z.enum(["freeze", "close", "lock"]),
		copy: PushCopySchema.optional(),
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
// Device snapshot reconciliation (desktop is the single writer)
// ---------------------------------------------------------------------------

/** One paired device as the desktop asserts it on relay reconnect. */
export const DeviceAssertEntrySchema = z.object({
	deviceId: z.string().min(1),
	role: FamilyRoleSchema,
	/** When the device consumed its pairing OTP (bumped by a re-pair). */
	pairedAtUnixMs: z.int().nonnegative(),
	/** Browser metadata the client reported at pairing time. */
	meta: DevicePairingMetaSchema.optional(),
});
export type DeviceAssertEntry = z.infer<typeof DeviceAssertEntrySchema>;

/**
 * A revocation tombstone: monotonic (once revoked, always revoked — a
 * device comes back only through a fresh pairing). Either side may create
 * one; `initiator` records which, and `auditId` correlates the desktop and
 * relay audit lines for the same action.
 */
export const DeviceRevocationSchema = z.object({
	deviceId: z.string().min(1),
	/** Why the device was recalled (free string; the UI renders it). */
	reason: z.string().min(1),
	initiator: z.enum(["desktop", "relay"]),
	revokedAtUnixMs: z.int().nonnegative(),
	auditId: z.string().min(1),
});
export type DeviceRevocation = z.infer<typeof DeviceRevocationSchema>;

/** Relay → desktop per-device audit event (connect/auth/pair/revoke). */
export const DeviceEventSchema = z.object({
	type: z.literal("device_event"),
	familyId: z.string().min(1),
	event: z.enum([
		"device.connected",
		"device.disconnected",
		"device.auth_failed",
		"device.paired",
		"device.revoked",
	]),
	deviceId: z.string().min(1).optional(),
	outcome: z.enum(["success", "failure"]),
	reason: z.string().min(1),
	initiator: z.enum(["desktop", "mobile", "relay", "system"]),
	auditId: z.string().min(1),
	tsUnixMs: z.int().nonnegative(),
});
export type DeviceEvent = z.infer<typeof DeviceEventSchema>;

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
	// -- Device snapshot reconciliation (desktop = single writer) --
	z.object({
		/**
		 * Desktop → relay after every reconnect: the authoritative paired-
		 * device list plus the revocation tombstones the desktop knows.
		 * The relay adopts the list (the desktop is the main node), applies
		 * every tombstone, and answers with `device_assert_ack` carrying the
		 * tombstones the desktop is still missing (revocations executed
		 * while the desktop was offline).
		 */
		type: z.literal("device_assert"),
		familyId: z.string().min(1),
		/** Monotonic revision of the desktop's device state. */
		revision: z.int().nonnegative(),
		devices: z.array(DeviceAssertEntrySchema),
		revocations: z.array(DeviceRevocationSchema),
		/** Correlates the relay audit line with the desktop's. */
		auditId: z.string().min(1),
	}),
	z.object({
		/** Relay → desktop answer to `device_assert` (see above). */
		type: z.literal("device_assert_ack"),
		familyId: z.string().min(1),
		revision: z.int().nonnegative(),
		/** Tombstones the desktop must adopt (relay-side revocations). */
		revocations: z.array(DeviceRevocationSchema),
	}),
	DeviceEventSchema,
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
