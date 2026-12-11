import { z } from "zod";

/**
 * Canonical task offline-sync contracts (relay ↔ PWA ↔ desktop).
 *
 * These register *which* task operations may execute while the desktop is
 * unreachable and *who* may invoke them. Transition effects and guard
 * implementations live in the owners (desktop `tasks.rs` decides, the relay
 * offline domain mirrors guards for immediate feedback); replay semantics
 * follow the first-writer-wins discipline (cursor order decides).
 *
 * Roles here are family roles (`owner`/`manager`/`child`), distinct from the
 * device kinds in `auth.ts` (`desktop`/`parent`/`child`): a parent's phone
 * acts with role `owner` or `manager`, the child's device with `child`.
 */

/** Family role permitted to invoke task endpoints. */
export const TaskRoleSchema = z.enum(["owner", "manager", "child"]);
export type TaskRole = z.infer<typeof TaskRoleSchema>;

/** Task command envelope names (Tauri commands on desktop, RPC endpoints via relay). */
export const TaskCommandSchema = z.enum([
	"project_day",
	"project_range",
	"stale_templates",
	"generate_day",
	"materialize_task_instance",
	"list_task_templates",
	"add_task_template",
	"update_task_template",
	"pause_task_template",
	"complete_task_instance",
	"approve_task_instance",
	"reject_task_instance",
	"regenerate_template",
]);
export type TaskCommand = z.infer<typeof TaskCommandSchema>;

/** Offline capability of one task endpoint. */
export const TaskEndpointCapabilitySchema = z.object({
	endpoint: TaskCommandSchema,
	/** Reads serve from the replica; writes buffer as idempotent operations. */
	readOnly: z.boolean(),
	allowedRoles: z.array(TaskRoleSchema).min(1),
});
export type TaskEndpointCapability = z.infer<
	typeof TaskEndpointCapabilitySchema
>;

/**
 * Frozen endpoint registry. Reads serve any role from the replica; writes
 * buffer while the desktop is away and replay in cursor order when it
 * returns. `materialize_task_instance` admits `child` so a child can
 * self-complete a projected task (scoped to one row creation; the completing
 * transition is role-checked again at replay). Bulk `generate_day` and all
 * template mutations stay `owner`/`manager`.
 *
 * Scope: this is the **desktop** task-command
 * vocabulary (13 commands). The mobile RPC surface
 * (`timecraft-desktop-linux/src-tauri/src/mobile_rpc.rs` `dispatch`) is a
 * subset — 4 task commands (`project_day`, `complete_task_instance`,
 * `approve_task_instance`, `reject_task_instance`) plus the family endpoints
 * (`get_usage_summary`, `get_wallet`, `get_tag_allowances`,
 * `grant_bonus_minutes`, `grant_coins`, …) that live in the PWA's
 * `FAMILY_ENDPOINTS`, not here.
 * Parity between the two mobile lists is byte-gated by
 * `mobile_dispatch_matches_pwa_family_endpoints` in `mobile_rpc.rs`; the
 * PWA gates its task subset against this registry at type level
 * (`taskEndpoint()` in `rpc.ts`).
 */
export const TASK_ENDPOINTS: TaskEndpointCapability[] = [
	{
		endpoint: "project_day",
		readOnly: true,
		allowedRoles: ["owner", "manager", "child"],
	},
	{
		endpoint: "project_range",
		readOnly: true,
		allowedRoles: ["owner", "manager", "child"],
	},
	{
		endpoint: "stale_templates",
		readOnly: true,
		allowedRoles: ["owner", "manager", "child"],
	},
	{
		endpoint: "list_task_templates",
		readOnly: true,
		allowedRoles: ["owner", "manager", "child"],
	},
	{
		endpoint: "complete_task_instance",
		readOnly: false,
		allowedRoles: ["owner", "manager", "child"],
	},
	{
		endpoint: "materialize_task_instance",
		readOnly: false,
		allowedRoles: ["owner", "manager", "child"],
	},
	{
		endpoint: "generate_day",
		readOnly: false,
		allowedRoles: ["owner", "manager"],
	},
	{
		endpoint: "add_task_template",
		readOnly: false,
		allowedRoles: ["owner", "manager"],
	},
	{
		endpoint: "update_task_template",
		readOnly: false,
		allowedRoles: ["owner", "manager"],
	},
	{
		endpoint: "pause_task_template",
		readOnly: false,
		allowedRoles: ["owner", "manager"],
	},
	{
		endpoint: "approve_task_instance",
		readOnly: false,
		allowedRoles: ["owner", "manager"],
	},
	{
		endpoint: "reject_task_instance",
		readOnly: false,
		allowedRoles: ["owner", "manager"],
	},
	{
		endpoint: "regenerate_template",
		readOnly: false,
		allowedRoles: ["owner", "manager"],
	},
];

/** Replay discipline: cursor order decides; the loser gets a nack + event. */
export const REPLAY_DISCIPLINE = "first-writer-wins" as const;

/**
 * Endpoint classes for the **mobile RPC surface** — exactly the endpoints a
 * phone may call over `/ws` (the desktop's `mobile_rpc.rs::dispatch` arms
 * and the PWA's `FAMILY_ENDPOINTS`).
 *
 * One table, three consumers, so the sides cannot drift:
 *
 * - the **relay** buffers only `readOnly: false` entries while the desktop
 *   is offline; reads and unknown endpoints are answered immediately and
 *   never stored (nothing to reconcile);
 * - the **desktop sync applier** applies `readOnly: false` entries and
 *   acks `readOnly: true` ones without an effect, so the cursor advances
 *   and the offline buffer drains;
 * - a Rust byte-gate (`sync_read_only_set_matches_shared`) pins the
 *   desktop's read-only set to the `readOnly: true` entries here.
 *
 * Task entries are literals rather than derived from `TASK_ENDPOINTS` so
 * both sides can grep them; `tests/task-sync.test.ts` asserts they still
 * agree with the registry.
 */
export const MOBILE_RPC_ENDPOINTS = [
	{ endpoint: "project_day", readOnly: true },
	{ endpoint: "get_usage_summary", readOnly: true },
	{ endpoint: "get_wallet", readOnly: true },
	{ endpoint: "get_tag_allowances", readOnly: true },
	{ endpoint: "complete_task_instance", readOnly: false },
	{ endpoint: "approve_task_instance", readOnly: false },
	{ endpoint: "reject_task_instance", readOnly: false },
	{ endpoint: "grant_bonus_minutes", readOnly: false },
	{ endpoint: "grant_coins", readOnly: false },
] as const;

/**
 * `true` → write (bufferable/replayable), `false` → read (never stored),
 * `null` → endpoint outside the mobile surface (also never stored: an
 * unknown name could never be replayed).
 */
export function mobileEndpointReadOnly(endpoint: string): boolean | null {
	const entry = MOBILE_RPC_ENDPOINTS.find((e) => e.endpoint === endpoint);
	return entry ? entry.readOnly : null;
}

/** Machine-readable rejection reasons for nacked task operations. */
export const TaskNackReasonSchema = z.enum([
	"task_not_pending_approval",
	"task_not_available",
	"task_is_terminal",
	"task_instance_not_found",
	"task_template_not_found",
	"task_template_paused",
	"task_template_title_must_be_unique",
	"task_template_id_conflict",
	"task_instance_duplicate_for_date",
	"invalid_date",
	"invalid_date_range",
	"date_range_too_large",
	"role_not_permitted",
]);
export type TaskNackReason = z.infer<typeof TaskNackReasonSchema>;

/**
 * Time model. Instants travel as UTC epoch milliseconds, but every
 * wall-clock evaluation — day boundaries, "today", late rules — uses the
 * **child desktop's local timezone**. Remote clients submit the UTC instant
 * plus their own UTC offset; the desktop maps events into child-local time
 * at replay. UI dates (`YYYY-MM-DD`) are therefore always child-local dates,
 * never the viewer's.
 */
export const TASK_TIME_MODEL = "child-tz-evaluation" as const;
