import { describe, expect, it } from "vitest";
import {
	CoinLedgerEntrySchema,
	CoinWalletSchema,
	DailyUsageSummarySchema,
	TodoTaskSchema,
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
			{ tag: "learning", seconds: 3600, allowedMinutes: null },
		],
	};
	it("accepts a valid summary with nullable limits", () => {
		expect(DailyUsageSummarySchema.safeParse(summary).success).toBe(true);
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

describe("TodoTask", () => {
	const task = {
		id: "task-1",
		title: "Clean room",
		category: "chores",
		status: "pending",
		rewardType: "coins",
		rewardAmount: 5,
		assignedDate: "2026-10-09",
	};
	it("accepts a minimal valid task", () => {
		expect(TodoTaskSchema.safeParse(task).success).toBe(true);
	});
	it("rejects unknown category/status and bad dates", () => {
		expect(
			TodoTaskSchema.safeParse({ ...task, category: "gaming" }).success,
		).toBe(false);
		expect(TodoTaskSchema.safeParse({ ...task, status: "done" }).success).toBe(
			false,
		);
		expect(
			TodoTaskSchema.safeParse({ ...task, assignedDate: "tomorrow" }).success,
		).toBe(false);
		expect(
			TodoTaskSchema.safeParse({ ...task, rewardAmount: -1 }).success,
		).toBe(false);
	});
});

describe("CoinWallet", () => {
	const wallet = {
		familyId: "TC-7K9X2",
		balanceCoins: 10,
		lifetimeEarned: 50,
		lifetimeSpent: 40,
		lastUpdatedUnixSec: 1_760_000_000,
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
