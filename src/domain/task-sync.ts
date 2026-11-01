import { z } from "zod";

/**
 * Canonical task offline-sync contracts (relay ↔ PWA ↔ desktop).
 *
 * These register *which* task operations may execute while the desktop is
 * unreachable and *who* may invoke them. Transition effects and guard
 * implementations live in the owners (desktop `tasks.rs` decides, the relay
 * offline domain mirrors guards for immediate feedback); replay semantics
 * follow ADR 0002 (`business-rules.md` §8).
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
 * Scope (R-9, type-topology plan): this is the **desktop** task-command
 * vocabulary (13 commands). The mobile RPC surface
 * (`timecraft-desktop-linux/src-tauri/src/mobile_rpc.rs` `dispatch`) is a
 * subset — 4 task commands (`project_day`, `complete_task_instance`,
 * `approve_task_instance`, `reject_task_instance`) plus 4 family endpoints
 * (`get_usage_summary`, `get_wallet`, `grant_bonus_minutes`,
 * `emergency_pause`) that live in the PWA's `FAMILY_ENDPOINTS`, not here.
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
