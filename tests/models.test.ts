import { describe, expect, it } from "vitest";
import {
	CoinLedgerEntrySchema,
	CoinWalletSchema,
	DailyUsageSummarySchema,
	TagListSchema,
	WindowSessionSchema,
} from "../src/domain/models.js";

const session = {
	id: "sess-1",
	monitorIndex: 0,
	appName: "firefox",
	windowTitle: "Inbox",
	appClass: "firefox",
	startTimeUnixSec: 1_760_000_000,
	endTimeUnixSec: 1_760_000_600,
	durationSeconds: 600,
	isActive: false,
	assignedTag: "learning",
};

describe("WindowSession", () => {
	it("accepts a valid session", () => {
		expect(WindowSessionSchema.safeParse(session).success).toBe(true);
	});
	it("accepts an untagged session", () => {
		expect(
			WindowSessionSchema.safeParse({ ...session, assignedTag: "" }).success,
		).toBe(true);
	});
	it("rejects negative timestamps and missing identity", () => {
		expect(
			WindowSessionSchema.safeParse({ ...session, startTimeUnixSec: -1 })
				.success,
		).toBe(false);
		expect(WindowSessionSchema.safeParse({ ...session, id: "" }).success).toBe(
			false,
		);
		expect(
			WindowSessionSchema.safeParse({ ...session, monitorIndex: 1.5 }).success,
		).toBe(false);
	});
});

describe("DailyUsageSummary", () => {
	const summary = {
		date: "2026-10-09",
		familyId: "desktop",
		totalActiveSeconds: 7200,
		totalSessions: 42,
		tagBreakdown: [
			{ tag: "games", seconds: 3600, allowedMinutes: 60, bonusMinutes: 15 },
			{ tag: "learning", seconds: 3600 },
			{ tag: "social", seconds: 900, allowedMinutes: 45, period: "week" },
		],
	};
	it("accepts a valid summary; absent limit means unlimited", () => {
		expect(DailyUsageSummarySchema.safeParse(summary).success).toBe(true);
		const unlimited = DailyUsageSummarySchema.parse(summary).tagBreakdown[1];
		expect(unlimited.allowedMinutes).toBeUndefined();
	});
	it("keeps a non-daily limit period alongside its allowance", () => {
		const weekly = DailyUsageSummarySchema.parse(summary).tagBreakdown[2];
		expect(weekly.allowedMinutes).toBe(45);
		expect(weekly.period).toBe("week");
	});
	it("rejects a null limit (the desktop never serializes null)", () => {
		const withNull = {
			...summary,
			tagBreakdown: [{ tag: "games", seconds: 60, allowedMinutes: null }],
		};
		expect(DailyUsageSummarySchema.safeParse(withNull).success).toBe(false);
	});
	it("rejects malformed dates and negative totals", () => {
		expect(
			DailyUsageSummarySchema.safeParse({ ...summary, date: "09-10-2026" })
				.success,
		).toBe(false);
		expect(
			DailyUsageSummarySchema.safeParse({ ...summary, totalActiveSeconds: -5 })
				.success,
		).toBe(false);
	});
});

describe("TagList", () => {
	it("accepts the configured tag list, including empty", () => {
		expect(TagListSchema.safeParse(["games", "study"]).success).toBe(true);
		expect(TagListSchema.parse([])).toEqual([]);
	});

	it("rejects non-string entries and wrapped shapes", () => {
		expect(TagListSchema.safeParse(["games", 42]).success).toBe(false);
		expect(TagListSchema.safeParse({ tags: ["games"] }).success).toBe(false);
	});
});

describe("CoinWallet", () => {
	const wallet = {
		familyId: "TC-7K9X2",
		balanceCoins: 10,
		lifetimeEarned: 50,
		lifetimeSpent: 40,
		lastUpdatedUnixSec: 1_760_000_000,
		// Minutes one coin buys at the current rate — a required wire
		// field since the wallet started carrying the live rate.
		minutesPerCoin: 15,
	};
	it("accepts a valid wallet", () => {
		expect(CoinWalletSchema.safeParse(wallet).success).toBe(true);
	});
	it("rejects negative balances", () => {
		expect(
			CoinWalletSchema.safeParse({ ...wallet, balanceCoins: -1 }).success,
		).toBe(false);
	});
});

describe("CoinLedgerEntry", () => {
	const entry = {
		id: "led-1",
		familyId: "TC-7K9X2",
		transactionType: "TASK_REWARD",
		amount: 5,
		balanceAfter: 15,
		createdAtUnixSec: 1_760_000_000,
	};
	it("accepts grants and redemptions", () => {
		expect(CoinLedgerEntrySchema.safeParse(entry).success).toBe(true);
		expect(
			CoinLedgerEntrySchema.safeParse({
				...entry,
				id: "led-2",
				transactionType: "REDEEM_MINUTES",
				amount: -5,
				balanceAfter: 10,
			}).success,
		).toBe(true);
	});
	it("rejects unknown types and negative resulting balances", () => {
		expect(
			CoinLedgerEntrySchema.safeParse({ ...entry, transactionType: "HACK" })
				.success,
		).toBe(false);
		expect(
			CoinLedgerEntrySchema.safeParse({ ...entry, balanceAfter: -1 }).success,
		).toBe(false);
	});
});
