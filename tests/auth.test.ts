import { describe, expect, it } from "vitest";
import {
	AuthModeSchema,
	ChallengeRequestSchema,
	ChallengeResponseSchema,
	ClientRoleSchema,
	DevicePairingMetaSchema,
	DevicePairingRequestSchema,
	DevicePairingResponseSchema,
	LegacyAuthPayloadSchema,
	PairingQrPayloadSchema,
	RegistrationPayloadSchema,
	RegistrationResponseSchema,
} from "../src/domain/auth.js";

describe("AuthMode / ClientRole", () => {
	it("accepts the MVP baseline and stages future modes", () => {
		for (const mode of [
			"legacy_token",
			"open_pow",
			"invite_only",
			"cloud_oauth_e2ee",
		]) {
			expect(AuthModeSchema.safeParse(mode).success).toBe(true);
		}
		for (const role of ["desktop", "parent", "child"]) {
			expect(ClientRoleSchema.safeParse(role).success).toBe(true);
		}
	});
	it("rejects legacy owner/manager/child vocabulary", () => {
		expect(ClientRoleSchema.safeParse("owner").success).toBe(false);
		expect(ClientRoleSchema.safeParse("manager").success).toBe(false);
		expect(ClientRoleSchema.safeParse("child ").success).toBe(false);
	});
});

describe("LegacyAuthPayload", () => {
	it("accepts token auth with defaulted family", () => {
		expect(
			LegacyAuthPayloadSchema.safeParse({
				authMode: "legacy_token",
				token: "s3cret",
				role: "desktop",
			}).success,
		).toBe(true);
	});
	it("rejects empty tokens", () => {
		expect(
			LegacyAuthPayloadSchema.safeParse({
				authMode: "legacy_token",
				token: "",
				role: "desktop",
			}).success,
		).toBe(false);
	});
});

describe("PoW registration handshake", () => {
	const hex32 = "ab".repeat(32);
	it("accepts a full challenge cycle", () => {
		expect(
			ChallengeRequestSchema.safeParse({
				clientVersion: "0.2.0",
				timestampUnixMs: 1,
			}).success,
		).toBe(true);
		expect(
			ChallengeResponseSchema.safeParse({
				challengeId: "c",
				powAlgo: "argon2id-v1",
				memoryKiB: 19456,
				timeCost: 2,
				parallelism: 1,
				difficultyBits: 4,
				expiresAtUnixMs: 2,
			}).success,
		).toBe(true);
		expect(
			RegistrationPayloadSchema.safeParse({
				challengeId: "c",
				nonce: 123,
				publicKey: hex32,
				familyId: "TC-ABC",
				noiseStaticPublicKey: hex32,
				noiseStaticSig: "sig",
				signature: "sig",
			}).success,
		).toBe(true);
		expect(
			RegistrationResponseSchema.safeParse({
				status: "created",
				familyId: "TC-ABC",
				unclaimedExpiresAtUnixMs: 3,
				relayOrigin: "wss://relay.local",
			}).success,
		).toBe(true);
	});
	it("rejects malformed keys and wrong PoW algo", () => {
		expect(
			RegistrationPayloadSchema.safeParse({
				challengeId: "c",
				nonce: 1,
				publicKey: "not-hex",
				familyId: "F",
				noiseStaticPublicKey: hex32,
				noiseStaticSig: "s",
				signature: "s",
			}).success,
		).toBe(false);
		expect(
			ChallengeResponseSchema.safeParse({
				challengeId: "c",
				powAlgo: "sha256",
				memoryKiB: 1,
				timeCost: 1,
				parallelism: 1,
				difficultyBits: 1,
				expiresAtUnixMs: 1,
			}).success,
		).toBe(false);
	});
});

describe("Device pairing", () => {
	it("accepts QR + request + response", () => {
		expect(
			PairingQrPayloadSchema.safeParse({
				v: 1,
				srv: "wss://relay.local",
				fid: "TC-ABC",
				otp: "ABCDEFGH",
				dpk: "key",
				vapid: "BD9_key-base64url-65-bytes",
			}).success,
		).toBe(true);
		expect(
			DevicePairingRequestSchema.safeParse({
				familyId: "TC-ABC",
				otp: "ABCDEFGH",
				role: "child",
				deviceId: "dev-1",
			}).success,
		).toBe(true);
		expect(
			DevicePairingResponseSchema.safeParse({
				refreshToken: "r",
				sessionToken: "s",
				familyId: "TC-ABC",
				role: "child",
				confirmationSasCode: "123456",
			}).success,
		).toBe(true);
	});
	it("rejects ambiguous OTP chars and bad SAS codes", () => {
		// I, L, O, U are excluded from Crockford Base32
		expect(
			DevicePairingRequestSchema.safeParse({
				familyId: "F",
				otp: "ABCDEFGI",
				role: "child",
				deviceId: "d",
			}).success,
		).toBe(false);
		expect(
			DevicePairingResponseSchema.safeParse({
				refreshToken: "r",
				sessionToken: "s",
				familyId: "F",
				role: "child",
				confirmationSasCode: "12345",
			}).success,
		).toBe(false);
	});
	it("carries optional browser metadata and caps its size", () => {
		// Older clients send no metadata at all — still a valid request.
		expect(
			DevicePairingRequestSchema.safeParse({
				familyId: "TC-ABC",
				otp: "ABCDEFGH",
				role: "child",
				deviceId: "dev-1",
			}).success,
		).toBe(true);

		const withMeta = DevicePairingRequestSchema.safeParse({
			familyId: "TC-ABC",
			otp: "ABCDEFGH",
			role: "child",
			deviceId: "dev-1",
			deviceMeta: {
				userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0",
				browser: "Chrome 131",
				os: "Linux",
				platform: "Linux x86_64",
			},
		});
		expect(withMeta.success).toBe(true);
		if (withMeta.success) {
			expect(withMeta.data.deviceMeta?.browser).toBe("Chrome 131");
		}

		// Every field is optional, but a present one must be a bounded
		// string: this flows from an anonymous POST into a stored row.
		expect(
			DevicePairingMetaSchema.safeParse({ browser: "" }).success,
		).toBe(false);
		expect(
			DevicePairingMetaSchema.safeParse({ browser: "x".repeat(65) })
				.success,
		).toBe(false);
		expect(
			DevicePairingMetaSchema.safeParse({ userAgent: "y".repeat(513) })
				.success,
		).toBe(false);
		expect(DevicePairingMetaSchema.safeParse({}).success).toBe(true);
	});
	it("accepts a Version 1 QR carrying the VAPID application-server key", () => {
		const parsed = PairingQrPayloadSchema.safeParse({
			v: 1,
			srv: "wss://relay.local",
			fid: "TC-ABC",
			otp: "ABCDEFGH",
			dpk: "key",
			vapid: "BD9_key-base64url-65-bytes",
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.v).toBe(1);
			expect(parsed.data.vapid).toBe("BD9_key-base64url-65-bytes");
		}
	});
	it("rejects a Version 1 QR without a VAPID key", () => {
		expect(
			PairingQrPayloadSchema.safeParse({
				v: 1,
				srv: "s",
				fid: "f",
				otp: "ABCDEFGH",
				dpk: "k",
			}).success,
		).toBe(false);
	});
});
