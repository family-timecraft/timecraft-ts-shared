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
	it("accepts composed copy on every variant and preserves it", () => {
		const copy = { title: "TimeCraft", body: "hello", tag: "copy-tag" };
		const payloads = [
			{ event: "data_version_changed", domain: "coins", version: 3, copy },
			{
				event: "active_window_changed",
				appName: "steam",
				windowTitle: "Game",
				tag: "games",
				copy,
			},
			{ event: "limit_warning", tag: "games", remainingMinutes: 5, copy },
			{ event: "limit_enforced", tag: "games", action: "freeze", copy },
		];
		for (const payload of payloads) {
			const parsed = PushPayloadSchema.safeParse(payload);
			expect(parsed.success).toBe(true);
			if (parsed.success) expect(parsed.data.copy).toEqual(copy);
		}
	});
	it("rejects malformed composed copy", () => {
		expect(
			PushPayloadSchema.safeParse({
				event: "limit_enforced",
				tag: "g",
				action: "freeze",
				copy: { title: "T", body: 42, tag: "t" },
			}).success,
		).toBe(false);
		expect(
			PushPayloadSchema.safeParse({
				event: "limit_enforced",
				tag: "g",
				action: "freeze",
				copy: { title: "T" },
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

	it("accepts a desktop device_assert with entries, meta, and tombstones", () => {
		const frame = {
			type: "device_assert",
			familyId: "F",
			revision: 5,
			devices: [
				{ deviceId: "dev-a", role: "child", pairedAtUnixMs: 1_000 },
				{
					deviceId: "dev-b",
					role: "parent",
					pairedAtUnixMs: 2_000,
					meta: { browser: "Chrome 131", os: "Linux" },
				},
			],
			revocations: [
				{
					deviceId: "dev-old",
					reason: "stolen",
					initiator: "relay",
					revokedAtUnixMs: 900,
					auditId: "a-1",
				},
			],
			auditId: "assert-1",
		};
		expect(EnvelopeSchema.safeParse(frame).success).toBe(true);
	});

	it("rejects malformed device_assert frames", () => {
		const base = {
			type: "device_assert",
			familyId: "F",
			revision: 1,
			devices: [],
			revocations: [],
			auditId: "a",
		};
		// Missing the device list entirely.
		const { devices: _devices, ...noDevices } = base;
		expect(EnvelopeSchema.safeParse(noDevices).success).toBe(false);
		// Negative revision.
		expect(EnvelopeSchema.safeParse({ ...base, revision: -1 }).success).toBe(
			false,
		);
		// A role outside parent|child cannot pass FamilyRoleSchema.
		expect(
			EnvelopeSchema.safeParse({
				...base,
				devices: [{ deviceId: "d", role: "desktop", pairedAtUnixMs: 1 }],
			}).success,
		).toBe(false);
		// Tombstone initiator is desktop|relay only.
		expect(
			EnvelopeSchema.safeParse({
				...base,
				revocations: [
					{
						deviceId: "d",
						reason: "x",
						initiator: "mobile",
						revokedAtUnixMs: 1,
						auditId: "a",
					},
				],
			}).success,
		).toBe(false);
		// Empty audit id — the correlation key must be present.
		expect(EnvelopeSchema.safeParse({ ...base, auditId: "" }).success).toBe(
			false,
		);
		// `meta` is optional, not nullable: a literal null fails it, which
		// is why the Rust frame builder omits the key when absent.
		expect(
			EnvelopeSchema.safeParse({
				...base,
				devices: [
					{ deviceId: "d", role: "child", pairedAtUnixMs: 1, meta: null },
				],
			}).success,
		).toBe(false);
	});

	it("accepts a device_assert_ack carrying relay-side tombstones", () => {
		const ack = {
			type: "device_assert_ack",
			familyId: "F",
			revision: 6,
			revocations: [
				{
					deviceId: "dev-x",
					reason: "admin_revoked",
					initiator: "desktop",
					revokedAtUnixMs: 2_000,
					auditId: "a-2",
				},
			],
		};
		expect(EnvelopeSchema.safeParse(ack).success).toBe(true);
		// An empty answer is valid too (nothing to adopt).
		expect(
			EnvelopeSchema.safeParse({
				type: "device_assert_ack",
				familyId: "F",
				revision: 6,
				revocations: [],
			}).success,
		).toBe(true);
		expect(
			EnvelopeSchema.safeParse({
				type: "device_assert_ack",
				familyId: "F",
				revocations: [],
			}).success,
		).toBe(false);
	});

	it("validates device_event: fixed enums, ids, and timestamps", () => {
		const base = {
			type: "device_event",
			familyId: "F",
			event: "device.connected",
			outcome: "success",
			reason: "session_authenticated",
			initiator: "mobile",
			auditId: "a-3",
			tsUnixMs: 1_760_000_000_000,
		};
		expect(EnvelopeSchema.safeParse(base).success).toBe(true);
		// Every vocabulary member parses.
		for (const event of [
			"device.connected",
			"device.disconnected",
			"device.auth_failed",
			"device.paired",
			"device.revoked",
		]) {
			expect(EnvelopeSchema.safeParse({ ...base, event }).success).toBe(true);
		}
		for (const initiator of ["desktop", "mobile", "relay", "system"]) {
			expect(EnvelopeSchema.safeParse({ ...base, initiator }).success).toBe(
				true,
			);
		}
		// deviceId is optional (auth failures have none), reason required.
		expect(
			EnvelopeSchema.safeParse({
				...base,
				event: "device.auth_failed",
				deviceId: undefined,
			}).success,
		).toBe(true);
		const { reason: _reason, ...noReason } = base;
		expect(EnvelopeSchema.safeParse(noReason).success).toBe(false);
		// Out-of-vocabulary values are refused, not passed through.
		expect(EnvelopeSchema.safeParse({ ...base, event: "device.exploded" }).success).toBe(
			false,
		);
		expect(EnvelopeSchema.safeParse({ ...base, outcome: "maybe" }).success).toBe(
			false,
		);
		expect(EnvelopeSchema.safeParse({ ...base, initiator: "god" }).success).toBe(
			false,
		);
		expect(EnvelopeSchema.safeParse({ ...base, tsUnixMs: -1 }).success).toBe(
			false,
		);
	});
});
