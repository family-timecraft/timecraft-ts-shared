import { z } from "zod";

/**
 * Canonical domain data models.
 *
 * Source of truth: `migration-research/shared-contracts-specification-v2.md` §4.
 * Schemas are authoritative — every exported type is `z.infer` of its schema,
 * so validators and interfaces cannot drift. Shape-only validation lives here;
 * business rules (state machines, quotas, role matrices) live in the owning
 * components per `docs/domain/business-rules.md`.
 */

/** `YYYY-MM-DD` calendar date. */
export const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export type DateString = z.infer<typeof DateStringSchema>;

// ---------------------------------------------------------------------------
// Window session tracking
// ---------------------------------------------------------------------------

/** One open interval (`startTimeUnixSec`..`endTimeUnixSec`) for one window on one monitor. */
export const WindowSessionSchema = z.object({
	id: z.string().min(1),
	monitorIndex: z.number().int().min(0),
	appName: z.string().min(1),
	windowTitle: z.string(),
	appClass: z.string(),
	startTimeUnixSec: z.number().int().nonnegative(),
	endTimeUnixSec: z.number().int().nonnegative(),
	durationSeconds: z.number().int().nonnegative(),
	isActive: z.boolean(),
	/** Lowercase tag; empty string when no rule matched. */
	assignedTag: z.string(),
});
export type WindowSession = z.infer<typeof WindowSessionSchema>;

// ---------------------------------------------------------------------------
// Daily usage aggregation
// ---------------------------------------------------------------------------

/** Per-tag slice of a daily aggregate. Mirrors `daily_tag_limits` DDL. */
export const TagUsageSliceSchema = z.object({
	tag: z.string().min(1),
	seconds: z.number().int().nonnegative(),
	allowedMinutes: z.number().int().nonnegative().nullable().optional(),
	bonusMinutes: z.number().int().optional(),
});
export type TagUsageSlice = z.infer<typeof TagUsageSliceSchema>;

/**
 * Daily roll-up powering the dashboard/details views and the quota engine.
 * Not spelled out in the contracts spec — frozen here against the
 * `daily_tag_limits(date_str, tag_name, allowed_minutes, used_seconds)` DDL
 * and the desktop analytics need (daily aggregates by tag).
 */
export const DailyUsageSummarySchema = z.object({
	date: DateStringSchema,
	familyId: z.string().min(1),
	totalActiveSeconds: z.number().int().nonnegative(),
	totalSessions: z.number().int().nonnegative(),
	tagBreakdown: z.array(TagUsageSliceSchema),
});
export type DailyUsageSummary = z.infer<typeof DailyUsageSummarySchema>;

// ---------------------------------------------------------------------------
// Gamification: tasks and coin economy
// ---------------------------------------------------------------------------

export const TodoTaskSchema = z.object({
	id: z.string().min(1),
	templateId: z.string().min(1).optional(),
	title: z.string().min(1),
	category: z.enum(["chores", "studies", "sports", "reading"]),
	status: z.enum(["pending", "completed", "approved", "rejected"]),
	rewardType: z.enum(["minutes", "coins"]),
	rewardAmount: z.number().int().nonnegative(),
	assignedDate: DateStringSchema,
	completedAt: z.string().optional(),
	approvedAt: z.string().optional(),
});
export type TodoTask = z.infer<typeof TodoTaskSchema>;

export const CoinWalletSchema = z.object({
	familyId: z.string().min(1),
	balanceCoins: z.number().int().nonnegative(),
	lifetimeEarned: z.number().int().nonnegative(),
	lifetimeSpent: z.number().int().nonnegative(),
	lastUpdatedUnixSec: z.number().int().nonnegative(),
});
export type CoinWallet = z.infer<typeof CoinWalletSchema>;

export const CoinLedgerEntrySchema = z.object({
	id: z.string().min(1),
	familyId: z.string().min(1),
	transactionType: z.enum([
		"TASK_REWARD",
		"REDEEM_MINUTES",
		"REDEEM_CASH",
		"MANUAL_GRANT",
	]),
	/** Signed: grants positive, redemptions negative. Balance itself never goes negative. */
	amount: z.number().int(),
	balanceAfter: z.number().int().nonnegative(),
	referenceId: z.string().min(1).optional(),
	notes: z.string().optional(),
	createdAtUnixSec: z.number().int().nonnegative(),
});
export type CoinLedgerEntry = z.infer<typeof CoinLedgerEntrySchema>;
