/**
 * Cross-repo contract gates (type-topology plan, Phase 4; D-T1…D-T4).
 *
 * Rust is the SSOT for every entity it puts on the wire: `cargo test` in
 * `timecraft-desktop-linux` regenerates `./generated/*.ts` (ts-rs, byte-
 * gated). These constants type-check shared's zod-inferred types against
 * those files — if either side drifts, `pnpm --filter @timecraft/shared
 * typecheck` fails here instead of surfacing as a PWA runtime parse error.
 *
 * - `Exact<A, B>`: bidirectional structural equality for 1:1 shapes.
 * - `Subset<A, B>`: one-directional (`A` assignable to `B`) where the two
 *   sides deliberately differ:
 *   - `TaskStatus` — shared declares 10 lifecycle states, Rust emits 8
 *     (`PLANNED`/`TRANSFER_REQUESTED` are reserved; D-T7), so the Rust set
 *     must be a subset of the shared union.
 *   - `PairingQrPayload.v` — zod narrows to the literal `1`, Rust types it
 *     as `number` (zod carries the scalar constraint ts-rs cannot express).
 * - `NormalizeStatus` — strips the deliberate `status` divergence from
 *   comparison *shapes* (arrays included) so field-level drift in
 *   `TaskInstance`/`DayProjection` still fails the gate.
 *
 * `_`-prefixed constants are exempt from `noUnusedLocals`; each resolves
 * to `never` on divergence, so assigning `true` fails `tsc`.
 */
import type {
	DayProjection,
	ProjectedTask,
	RegenerateReport,
	RewardUnit,
	StaleTemplate,
	TaskInstance,
	TaskStatus,
	TaskTemplate,
} from "./domain/tasks.js";
import type {
	CoinWallet,
	DailyUsageSummary,
	TagUsageSlice,
} from "./domain/models.js";
import type { PairingQrPayload } from "./domain/auth.js";
import type {
	CoinWallet as RustCoinWallet,
	DailyUsageSummary as RustDailyUsageSummary,
	TagUsageSlice as RustTagUsageSlice,
} from "./generated/mobile_rpc.js";
import type {
	DayProjection as RustDayProjection,
	ProjectedTask as RustProjectedTask,
	RegenerateReport as RustRegenerateReport,
	RewardUnit as RustRewardUnit,
	StaleTemplate as RustStaleTemplate,
	TaskInstance as RustTaskInstance,
	TaskStatus as RustTaskStatus,
	TaskTemplate as RustTaskTemplate,
} from "./generated/tasks.js";
import type { PairingQr as RustPairingQr } from "./generated/relay.js";

/** Bidirectional structural equality. */
export type Exact<A, B> = [A] extends [B]
	? [B] extends [A]
		? true
		: never
	: never;

/** One-directional: `A` must be assignable to `B`. */
export type Subset<A, B> = [A] extends [B] ? true : never;

/** Replaces every `status` member (arrays and nested objects included)
 * with shared's `TaskStatus` so the deliberate D-T7 union gap doesn't mask
 * field drift in `TaskInstance`/`DayProjection`. */
export type NormalizeStatus<T> =
	T extends ReadonlyArray<infer U>
		? Array<NormalizeStatus<U>>
		: T extends { status: unknown }
			? Omit<T, "status"> & { status: TaskStatus }
			: { [K in keyof T]: NormalizeStatus<T[K]> };

// ── 1:1 shapes (bidirectional) ──────────────────────────────────────────────
export const _rewardUnit: Exact<RewardUnit, RustRewardUnit> = true;
export const _taskTemplate: Exact<TaskTemplate, RustTaskTemplate> = true;
export const _projectedTask: Exact<ProjectedTask, RustProjectedTask> = true;
export const _staleTemplate: Exact<StaleTemplate, RustStaleTemplate> = true;
export const _regenerateReport: Exact<RegenerateReport, RustRegenerateReport> =
	true;
export const _tagUsageSlice: Exact<TagUsageSlice, RustTagUsageSlice> = true;
export const _dailyUsageSummary: Exact<
	DailyUsageSummary,
	RustDailyUsageSummary
> = true;
export const _coinWallet: Exact<CoinWallet, RustCoinWallet> = true;

// ── TaskInstance / DayProjection: fields exact, status by subset ───────────
export const _taskInstanceShape: Exact<
	NormalizeStatus<TaskInstance>,
	NormalizeStatus<RustTaskInstance>
> = true;
export const _dayProjectionShape: Exact<
	NormalizeStatus<DayProjection>,
	NormalizeStatus<RustDayProjection>
> = true;
export const _taskStatusSubset: Subset<RustTaskStatus, TaskStatus> = true;

// ── Deliberate scalar narrowing (zod ⊆ Rust) ───────────────────────────────
export const _pairingQrPayload: Subset<PairingQrPayload, RustPairingQr> = true;
