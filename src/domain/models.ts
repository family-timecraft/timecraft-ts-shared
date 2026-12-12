import { z } from "zod";

/**
 * Canonical domain data models.
 *
 * Schemas are authoritative — every exported type is `z.infer` of its
 * schema, so validators and interfaces cannot drift. Shape-only validation
 * lives here; business rules (state machines, quotas, role matrices) live
 * in the owning components.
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
	monitorIndex: z.int().min(0),
	appName: z.string().min(1),
	windowTitle: z.string(),
	appClass: z.string(),
	startTimeUnixSec: z.int().nonnegative(),
	endTimeUnixSec: z.int().nonnegative(),
	durationSeconds: z.int().nonnegative(),
	isActive: z.boolean(),
	/** Lowercase tag; empty string when no rule matched. */
	assignedTag: z.string(),
});
export type WindowSession = z.infer<typeof WindowSessionSchema>;

// ---------------------------------------------------------------------------
// Daily usage aggregation
// ---------------------------------------------------------------------------

/**
 * Per-tag slice of a daily aggregate. Mirrors `daily_tag_limits` DDL.
 *
 * `allowedMinutes` is the tag's configured base limit for `period` (the
 * desktop never serializes `null` — absent means "no limit"), and
 * `bonusMinutes` rides separately from the day's bonus ledger, so the
 * consumer adds them for a "time left" figure. `period` is the limit's
 * window (`today` | `week` | `month` | `all`): only `today` can be
 * compared against this slice's daily `seconds`, anything else is a
 * display-only allowance.
 */
export const TagUsageSliceSchema = z.object({
	tag: z.string().min(1),
	seconds: z.int().nonnegative(),
	allowedMinutes: z.int().nonnegative().optional(),
	bonusMinutes: z.int().optional(),
	period: z.string().min(1).optional(),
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
	totalActiveSeconds: z.int().nonnegative(),
	totalSessions: z.int().nonnegative(),
	tagBreakdown: z.array(TagUsageSliceSchema),
});
export type DailyUsageSummary = z.infer<typeof DailyUsageSummarySchema>;

/**
 * Wire shape of the mobile `get_tag_allowances` response: the desktop's
 * configured tags in group order, deduped (first group wins). Empty while
 * the tag_time_limit plugin is off — a bonus picker then offers only its
 * global option — and a grant to a tag outside this list is rejected with
 * `unknown_tag`.
 */
export const TagListSchema = z.array(z.string());
export type TagList = z.infer<typeof TagListSchema>;

// ---------------------------------------------------------------------------
// Gamification: coin economy
//
// `domain/tasks.ts` (`TaskTemplate`/`TaskInstance`/projections) is the
// single task truth. `category` is covered by `TaskTemplate.groupName`;
// coin-denominated rewards (`rewardType: minutes | coins`) are not modeled
// on `TaskInstance`.
// ---------------------------------------------------------------------------

export const CoinWalletSchema = z.object({
	familyId: z.string().min(1),
	balanceCoins: z.int().nonnegative(),
	lifetimeEarned: z.int().nonnegative(),
	lifetimeSpent: z.int().nonnegative(),
	lastUpdatedUnixSec: z.int().nonnegative(),
	/** Minutes one coin buys at the current rate — the phone renders a
	 * coin-task reward in coins through this figure. */
	minutesPerCoin: z.number().positive(),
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
	amount: z.int(),
	balanceAfter: z.int().nonnegative(),
	referenceId: z.string().min(1).optional(),
	notes: z.string().optional(),
	createdAtUnixSec: z.int().nonnegative(),
});
export type CoinLedgerEntry = z.infer<typeof CoinLedgerEntrySchema>;
