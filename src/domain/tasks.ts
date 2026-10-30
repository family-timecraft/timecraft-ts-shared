import { z } from "zod";
import { DateStringSchema } from "./models.js";

/**
 * Canonical task-ledger contracts.
 *
 * Frozen from `timecraft-desktop-linux/src-tauri/src/tasks.rs` (branch
 * `14-desktop-task-ledger-schema-and-todos-view`; re-verify against `main`
 * after merge). Schemas are authoritative — every exported type is `z.infer`
 * of its schema, so validators and interfaces cannot drift. Shape-only
 * validation lives here; transitions, guards, and regeneration effects live
 * in the owning components (desktop `tasks.rs`, relay offline domain).
 *
 * Identity: template IDs are TEXT UUIDs assigned at the creation site
 * (desktop, relay, or offline parent client) so imports need no remapping.
 * Instance IDs stay desktop-assigned INTEGERs; offline idempotency comes
 * from `requestId` correlation plus the `(date, dedup_key)` guard.
 */

export const TaskTemplateIdSchema = z.string().uuid();
export type TaskTemplateId = z.infer<typeof TaskTemplateIdSchema>;

/**
 * Full lifecycle set (`business-rules.md` §3).
 *
 * D-T7: this slice's Rust backend emits 8 of these 10 — `PLANNED` and
 * `TRANSFER_REQUESTED` are **reserved** for later slices (no Rust code path
 * writes them yet). The bidirectional gate in `../contract-gates.ts`
 * (`_taskStatusSubset`) fails `tsc` if the Rust-emitted set ever leaves the
 * shared union; the PWA's dead `PLANNED` branch was removed (R-8).
 */
export const TaskStatusSchema = z.enum([
	"PLANNED",
	"AVAILABLE",
	"COMPLETED_PENDING",
	"COMPLETED_APPROVED",
	"REJECTED",
	"MISSED",
	"TRANSFER_REQUESTED",
	"TRANSFERRED",
	"CANCELLED",
	"IGNORED",
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

/** Mon=0..Sun=6 weekday ledger. */
export const RecurrenceDaySchema = z.number().int().min(0).max(6);
export type RecurrenceDay = z.infer<typeof RecurrenceDaySchema>;

/**
 * How a task reward is settled (Rust `RewardUnit`, serde `lowercase`).
 * Existing records default to coins so their historical payout behavior
 * is preserved.
 */
export const RewardUnitSchema = z.enum(["minutes", "coins"]);
export type RewardUnit = z.infer<typeof RewardUnitSchema>;

/**
 * Recurring template. `isPaused` doubles as the active flag: new templates
 * are created paused (inactive) and schedule nothing until activated.
 */
export const TaskTemplateSchema = z.object({
	id: TaskTemplateIdSchema,
	groupName: z.string(),
	title: z.string().min(1),
	description: z.string().nullable(),
	isRecurring: z.boolean(),
	recurrenceDays: z.array(RecurrenceDaySchema),
	defaultRewardMinutes: z.number().nonnegative(),
	rewardUnit: RewardUnitSchema,
	requiresApproval: z.boolean(),
	isPaused: z.boolean(),
});
export type TaskTemplate = z.infer<typeof TaskTemplateSchema>;

/**
 * Materialized task row. `templateId` is the soft link to the originating
 * template (`null` for ad-hoc/off-template rows); regeneration follows it.
 * Millisecond epoch instants; `null` when the event has not happened.
 */
export const TaskInstanceSchema = z.object({
	id: z.number().int().nonnegative(),
	templateId: TaskTemplateIdSchema.nullable(),
	date: DateStringSchema,
	title: z.string().min(1),
	status: TaskStatusSchema,
	rewardMinutes: z.number().nonnegative(),
	rewardUnit: RewardUnitSchema,
	requiresApproval: z.boolean(),
	completedAt: z.number().int().nonnegative().nullable(),
	approvedAt: z.number().int().nonnegative().nullable(),
	calculatedRewardMinutes: z.number().nonnegative().nullable(),
	childComment: z.string().nullable(),
});
export type TaskInstance = z.infer<typeof TaskInstanceSchema>;

/**
 * In-memory projection of a not-yet-materialized task (reference
 * "projected tasks", `business-rules.md` rule 10). `instanceId` links the
 * already-materialized row when one exists.
 */
export const ProjectedTaskSchema = z.object({
	templateId: TaskTemplateIdSchema,
	instanceId: z.number().int().nonnegative().nullable(),
	date: DateStringSchema,
	title: z.string().min(1),
	rewardMinutes: z.number().nonnegative(),
	rewardUnit: RewardUnitSchema,
	requiresApproval: z.boolean(),
});
export type ProjectedTask = z.infer<typeof ProjectedTaskSchema>;

/** Read-only day view: materialized rows plus in-memory projections. */
export const DayProjectionSchema = z.object({
	date: DateStringSchema,
	instances: z.array(TaskInstanceSchema),
	projected: z.array(ProjectedTaskSchema),
});
export type DayProjection = z.infer<typeof DayProjectionSchema>;

/** Template with stale non-terminal instances (Regenerate visibility). */
export const StaleTemplateSchema = z.object({
	templateId: TaskTemplateIdSchema,
	staleCount: z.number().int().nonnegative(),
});
export type StaleTemplate = z.infer<typeof StaleTemplateSchema>;

/** Outcome of a regeneration pass (terminal rows never rewritten). */
export const RegenerateReportSchema = z.object({
	templateId: TaskTemplateIdSchema,
	updated: z.number().int().nonnegative(),
	skipped: z.number().int().nonnegative(),
});
export type RegenerateReport = z.infer<typeof RegenerateReportSchema>;
