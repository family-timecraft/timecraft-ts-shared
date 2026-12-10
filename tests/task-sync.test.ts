import { describe, expect, it } from "vitest";
import {
	MOBILE_RPC_ENDPOINTS,
	mobileEndpointReadOnly,
	REPLAY_DISCIPLINE,
	TASK_ENDPOINTS,
	TASK_TIME_MODEL,
	type TaskCommand,
	TaskCommandSchema,
	TaskEndpointCapabilitySchema,
	TaskNackReasonSchema,
	TaskRoleSchema,
} from "../src/domain/task-sync.js";

function capability(endpoint: TaskCommand) {
	const entry = TASK_ENDPOINTS.find((item) => item.endpoint === endpoint);
	if (!entry) throw new Error(`missing registry entry for ${endpoint}`);
	return entry;
}

describe("TaskCommand", () => {
	it("covers the frozen task-command surface", () => {
		for (const command of [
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
		]) {
			expect(TaskCommandSchema.safeParse(command).success).toBe(true);
		}
		expect(TaskCommandSchema.safeParse("delete_everything").success).toBe(
			false,
		);
	});
	it("registers every command exactly once", () => {
		const names = TASK_ENDPOINTS.map((item) => item.endpoint);
		expect(new Set(names).size).toBe(names.length);
		expect(names).toHaveLength(13);
		for (const entry of TASK_ENDPOINTS) {
			expect(TaskEndpointCapabilitySchema.safeParse(entry).success).toBe(true);
		}
	});
});

describe("task role matrix", () => {
	it("serves reads to every role", () => {
		for (const endpoint of [
			"project_day",
			"project_range",
			"stale_templates",
			"list_task_templates",
		] as const) {
			const entry = capability(endpoint);
			expect(entry.readOnly).toBe(true);
			expect(entry.allowedRoles).toEqual(["owner", "manager", "child"]);
		}
	});
	it("lets a child complete and self-materialize, nothing more", () => {
		expect(capability("complete_task_instance").allowedRoles).toContain(
			"child",
		);
		expect(capability("materialize_task_instance").allowedRoles).toContain(
			"child",
		);
		for (const endpoint of [
			"generate_day",
			"add_task_template",
			"update_task_template",
			"pause_task_template",
			"approve_task_instance",
			"reject_task_instance",
			"regenerate_template",
		] as const) {
			const entry = capability(endpoint);
			expect(entry.readOnly).toBe(false);
			expect(entry.allowedRoles).toEqual(["owner", "manager"]);
		}
	});
	it("uses family roles, not device kinds", () => {
		expect(TaskRoleSchema.safeParse("owner").success).toBe(true);
		expect(TaskRoleSchema.safeParse("desktop").success).toBe(false);
		expect(TaskRoleSchema.safeParse("parent").success).toBe(false);
	});
});

describe("replay and time rules", () => {
	it("freezes first-writer-wins replay", () => {
		expect(REPLAY_DISCIPLINE).toBe("first-writer-wins");
	});
	it("names the transition and import rejection reasons", () => {
		for (const reason of [
			"task_not_pending_approval",
			"task_is_terminal",
			"task_instance_not_found",
			"task_template_not_found",
			"task_template_paused",
			"task_template_title_must_be_unique",
			"task_template_id_conflict",
			"task_instance_duplicate_for_date",
			"role_not_permitted",
		]) {
			expect(TaskNackReasonSchema.safeParse(reason).success).toBe(true);
		}
		expect(TaskNackReasonSchema.safeParse("unknown").success).toBe(false);
	});
	it("freezes child-tz evaluation", () => {
		expect(TASK_TIME_MODEL).toBe("child-tz-evaluation");
	});
});

describe("MOBILE_RPC_ENDPOINTS", () => {
	/** The mobile dispatch surface (desktop `mobile_rpc.rs` arms). */
	const MOBILE_SURFACE = [
		"approve_task_instance",
		"complete_task_instance",
		"get_tag_allowances",
		"get_usage_summary",
		"get_wallet",
		"grant_bonus_minutes",
		"grant_coins",
		"project_day",
		"reject_task_instance",
	];

	it("covers the mobile dispatch surface exactly", () => {
		expect(MOBILE_RPC_ENDPOINTS.map((e) => e.endpoint).sort()).toEqual(
			MOBILE_SURFACE,
		);
	});

	it("agrees with the task registry on every task entry", () => {
		let compared = 0;
		for (const entry of MOBILE_RPC_ENDPOINTS) {
			const cap = TASK_ENDPOINTS.find((t) => t.endpoint === entry.endpoint);
			if (!cap) continue; // family endpoints are not task commands
			compared += 1;
			expect(entry.readOnly).toBe(cap.readOnly);
		}
		expect(compared).toBe(4); // project_day + the three task writes
	});

	it("splits reads from writes for the relay/applier decision", () => {
		expect(mobileEndpointReadOnly("get_usage_summary")).toBe(true);
		expect(mobileEndpointReadOnly("project_day")).toBe(true);
		expect(mobileEndpointReadOnly("approve_task_instance")).toBe(false);
		expect(mobileEndpointReadOnly("grant_bonus_minutes")).toBe(false);
		expect(mobileEndpointReadOnly("grant_coins")).toBe(false);
		// Unknown names must never be buffered: they could never replay.
		expect(mobileEndpointReadOnly("emergency_pause")).toBeNull();
		expect(mobileEndpointReadOnly("no_such_endpoint")).toBeNull();
	});
});
