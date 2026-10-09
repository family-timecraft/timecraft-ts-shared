import { z } from "zod";
import { ClientRoleSchema } from "./auth.js";

/**
 * WebSocket framing and RPC envelopes.
 *
 * Source of truth: `migration-research/shared-contracts-specification-v2.md` §3.
 * Every frame crossing the relay boundary is an `Envelope` member,
 * discriminated by `type`. `familyId` scopes tenant isolation; RPC pairs
 * correlate by `requestId`; push fan-out carries `PushPayload`; reconnect
 * reconciliation runs the `sync_*` cycle (ADR 0002).
 */

// ---------------------------------------------------------------------------
// Push broadcasts (desktop -> mobile sessions)
// ---------------------------------------------------------------------------

export const PushPayloadSchema = z.discriminatedUnion("event", [
	z.object({
		event: z.literal("data_version_changed"),
		domain: z.enum(["usage", "todo", "bonus", "coins"]),
		version: z.number().int().nonnegative(),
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
// Offline reconciliation (ADR 0002)
// ---------------------------------------------------------------------------

export const OfflineBufferedOperationSchema = z.object({
	cursor: z.number().int().nonnegative(),
	/** `${familyId}:${role}:${endpoint}:${requestId}` — replay returns the cached result. */
	idempotencyKey: z.string().min(1),
	createdAtUnixMs: z.number().int().nonnegative(),
	role: z.enum(["parent", "child"]),
	endpoint: z.string().min(1),
	payload: z.unknown(),
});
export type OfflineBufferedOperation = z.infer<
	typeof OfflineBufferedOperationSchema
>;

// ---------------------------------------------------------------------------
// Envelope union
// ---------------------------------------------------------------------------

export const EnvelopeSchema = z.discriminatedUnion("type", [
	// -- Authentication & connection lifecycle --
	z.object({
		type: z.literal("auth"),
		authMode: z.literal("legacy_token").optional(),
		token: z.string().min(1),
		familyId: z.string().min(1).optional(),
		role: ClientRoleSchema,
	}),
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
		role: z.enum(["parent", "child"]),
	}),
	z.object({
		type: z.literal("auth_ack"),
		familyId: z.string().min(1),
		role: ClientRoleSchema,
		activePeers: z.number().int().nonnegative(),
	}),
	// -- Heartbeat & latency keep-alive --
	z.object({
		type: z.literal("heartbeat"),
		familyId: z.string().min(1),
		timestampUnixMs: z.number().int(),
	}),
	z.object({
		type: z.literal("heartbeat_ack"),
		familyId: z.string().min(1),
		timestampUnixMs: z.number().int(),
	}),
	// -- RPC request / response correlation (single-writer pattern) --
	z.object({
		type: z.literal("request"),
		requestId: z.string().min(1),
		familyId: z.string().min(1),
		endpoint: z.string().min(1),
		params: z.unknown(),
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
		lastCursor: z.number().int().nonnegative(),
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
		cursors: z.array(z.number().int().nonnegative()),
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
