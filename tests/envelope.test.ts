import { describe, expect, it } from "vitest";
import {
	EnvelopeSchema,
	OfflineBufferedOperationSchema,
	PushPayloadSchema,
} from "../src/domain/envelope.js";

describe("PushPayload", () => {
	it("accepts all four events", () => {
		const payloads = [
			{ event: "data_version_changed", domain: "coins", version: 3 },
			{
				event: "active_window_changed",
				appName: "steam",
				windowTitle: "Game",
				tag: "games",
			},
			{ event: "limit_warning", tag: "games", remainingMinutes: 5 },
			{ event: "limit_enforced", tag: "games", action: "freeze" },
		];
		for (const payload of payloads) {
			expect(PushPayloadSchema.safeParse(payload).success).toBe(true);
		}
	});
	it("rejects unknown events and bad actions", () => {
		expect(PushPayloadSchema.safeParse({ event: "nope" }).success).toBe(false);
		expect(
			PushPayloadSchema.safeParse({
				event: "limit_enforced",
				tag: "g",
				action: "nuke",
			}).success,
		).toBe(false);
	});
});

describe("OfflineBufferedOperation", () => {
	const op = {
		cursor: 7,
		idempotencyKey: "TC-1:child:todo/complete:req-1",
		createdAtUnixMs: 1_760_000_000_000,
		role: "child",
		endpoint: "todo/complete",
		payload: { id: "task-1" },
	};
	it("accepts a valid op with opaque payload", () => {
		expect(OfflineBufferedOperationSchema.safeParse(op).success).toBe(true);
	});
	it("accepts an op without the payload key (v4.4+ would reject it)", () => {
		expect(
			OfflineBufferedOperationSchema.safeParse({
				cursor: 7,
				idempotencyKey: "TC-1:child:todo/complete:req-1",
				createdAtUnixMs: 1_760_000_000_000,
				role: "child",
				endpoint: "todo/complete",
			}).success,
		).toBe(true);
	});
	it("rejects desktop roles and negative cursors", () => {
		expect(
			OfflineBufferedOperationSchema.safeParse({ ...op, role: "desktop" })
				.success,
		).toBe(false);
		expect(
			OfflineBufferedOperationSchema.safeParse({ ...op, cursor: -1 }).success,
		).toBe(false);
	});
});

describe("Envelope", () => {
	it("routes legacy auth, RPC, push, sync and error frames", () => {
		const frames = [
			{ type: "auth", token: "secret", role: "desktop" },
			{
				type: "auth",
				authMode: "legacy_token",
				token: "secret",
				familyId: "desktop",
				role: "parent",
			},
			{ type: "ws_hello", nonce: "n", relayOrigin: "wss://relay.local" },
			{ type: "ws_auth", familyId: "F", role: "desktop", signature: "sig" },
			{ type: "ws_ready", familyId: "F", role: "child", serverTime: 1 },
			{ type: "mobile_auth", familyId: "F", sessionToken: "st", role: "child" },
			{ type: "auth_ack", familyId: "F", role: "parent", activePeers: 2 },
			{
				type: "presence",
				familyId: "F",
				desktopPresent: true,
				mobileCount: 2,
			},
			{ type: "heartbeat", familyId: "F", timestampUnixMs: 1 },
			{ type: "heartbeat_ack", familyId: "F", timestampUnixMs: 1 },
			{
				type: "request",
				requestId: "r1",
				familyId: "F",
				endpoint: "todo/list",
				params: { date: "2026-10-09" },
			},
			{ type: "response", requestId: "r1", familyId: "F", data: [1, 2] },
			{
				type: "response",
				requestId: "r1",
				familyId: "F",
				error: "desktop_unavailable",
			},
			{
				type: "event",
				familyId: "F",
				payload: { event: "data_version_changed", domain: "todo", version: 9 },
			},
			{ type: "e2ee_envelope", familyId: "F", ciphertextBase64: "aGVsbG8=" },
			{ type: "sync_request", familyId: "F", lastCursor: 0 },
			{ type: "sync_response", familyId: "F", ops: [], hasMore: false },
			{ type: "sync_ack", familyId: "F", cursors: [1, 2] },
			{
				type: "error",
				code: "rate_limited",
				message: "slow down",
				retryAfterSeconds: 30,
			},
		];
		for (const frame of frames) {
			expect(EnvelopeSchema.safeParse(frame).success).toBe(true);
		}
	});
	it("accepts sync_ack nacked entries and rejects malformed ones", () => {
		// XT-2b: the desktop acks terminal replay losers in the same frame;
		// `nacked` is optional (older desktops omit it) but must be well
		// formed when present.
		const ok = {
			type: "sync_ack",
			familyId: "F",
			cursors: [3, 4],
			nacked: [{ cursor: 4, reason: "task_instance_not_found" }],
		};
		expect(EnvelopeSchema.safeParse(ok).success).toBe(true);
		const emptyReason = {
			...ok,
			nacked: [{ cursor: 4, reason: "" }],
		};
		expect(EnvelopeSchema.safeParse(emptyReason).success).toBe(false);
		const badCursor = {
			...ok,
			nacked: [{ cursor: -1, reason: "task_is_terminal" }],
		};
		expect(EnvelopeSchema.safeParse(badCursor).success).toBe(false);
	});
	it("keeps v3 key-optional tolerance: request frames without params parse", () => {
		// Wire contract (v4.4+ makes bare z.unknown() keys required): the
		// relay's params-else-payload fallback documents producers that send
		// `payload` but no `params`, so both shapes must stay accepted.
		const paramsLess = {
			type: "request",
			requestId: "r1",
			familyId: "F",
			endpoint: "todo/list",
		};
		expect(EnvelopeSchema.safeParse(paramsLess).success).toBe(true);
		expect(
			EnvelopeSchema.safeParse({
				...paramsLess,
				payload: { date: "2026-10-09" },
			}).success,
		).toBe(true);
	});
	it("rejects unknown types, cross-tenant leaks of shape, and bad codes", () => {
		expect(EnvelopeSchema.safeParse({ type: "ping" }).success).toBe(false);
		expect(
			EnvelopeSchema.safeParse({ type: "request", requestId: "r" }).success,
		).toBe(false);
		expect(
			EnvelopeSchema.safeParse({
				type: "event",
				familyId: "F",
				payload: { event: "limit_warning" },
			}).success,
		).toBe(false);
		expect(
			EnvelopeSchema.safeParse({ type: "error", code: "boom", message: "x" })
				.success,
		).toBe(false);
	});
	it("validates presence snapshots: booleans and counts only", () => {
		const ok = {
			type: "presence",
			familyId: "F",
			desktopPresent: false,
			mobileCount: 0,
		};
		expect(EnvelopeSchema.safeParse(ok).success).toBe(true);
		expect(
			EnvelopeSchema.safeParse({ ...ok, desktopPresent: "yes" }).success,
		).toBe(false);
		expect(EnvelopeSchema.safeParse({ ...ok, mobileCount: -1 }).success).toBe(
			false,
		);
		expect(EnvelopeSchema.safeParse({ type: "presence" }).success).toBe(false);
	});
});
