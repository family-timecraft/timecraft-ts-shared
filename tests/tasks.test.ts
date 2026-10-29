import { describe, expect, it } from "vitest";
import {
	DayProjectionSchema,
	ProjectedTaskSchema,
	RecurrenceDaySchema,
	RegenerateReportSchema,
	StaleTemplateSchema,
	TaskInstanceSchema,
	TaskStatusSchema,
	TaskTemplateSchema,
} from "../src/domain/tasks.js";

const template = {
	id: "550e8400-e29b-41d4-a716-446655440000",
	groupName: "routine",
	title: "Morning pages",
	description: null,
	isRecurring: true,
	recurrenceDays: [0, 1, 2, 3, 4],
	defaultRewardMinutes: 10,
	rewardUnit: "minutes",
	requiresApproval: false,
	isPaused: false,
};

const instance = {
	id: 7,
	templateId: "550e8400-e29b-41d4-a716-446655440000",
	date: "2026-10-12",
	title: "Morning pages",
	status: "AVAILABLE",
	rewardMinutes: 10,
	rewardUnit: "minutes",
	requiresApproval: false,
	completedAt: null,
	approvedAt: null,
	calculatedRewardMinutes: null,
	childComment: null,
};

describe("TaskTemplate", () => {
	it("accepts a UUID-identified template", () => {
		expect(TaskTemplateSchema.safeParse(template).success).toBe(true);
	});
	it("rejects non-UUID ids, blank titles, and out-of-range weekdays", () => {
		expect(
			TaskTemplateSchema.safeParse({ ...template, id: "42" }).success,
		).toBe(false);
		expect(
			TaskTemplateSchema.safeParse({ ...template, title: "" }).success,
		).toBe(false);
		expect(
			TaskTemplateSchema.safeParse({ ...template, recurrenceDays: [7] })
				.success,
		).toBe(false);
		expect(RecurrenceDaySchema.safeParse(-1).success).toBe(false);
	});
	it("accepts an inactive (paused) template", () => {
		expect(
			TaskTemplateSchema.safeParse({ ...template, isPaused: true }).success,
		).toBe(true);
	});
});

describe("TaskInstance", () => {
	it("accepts a materialized row with its template soft link", () => {
		expect(TaskInstanceSchema.safeParse(instance).success).toBe(true);
	});
	it("accepts ad-hoc rows with a null template link", () => {
		expect(
			TaskInstanceSchema.safeParse({ ...instance, templateId: null }).success,
		).toBe(true);
	});
	it("covers the full reference status set", () => {
		for (const status of [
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
		]) {
			expect(TaskStatusSchema.safeParse(status).success).toBe(true);
		}
		expect(TaskStatusSchema.safeParse("DONE").success).toBe(false);
	});
	it("rejects negative rewards and malformed dates", () => {
		expect(
			TaskInstanceSchema.safeParse({ ...instance, rewardMinutes: -1 }).success,
		).toBe(false);
		expect(
			TaskInstanceSchema.safeParse({ ...instance, date: "12/10/2026" }).success,
		).toBe(false);
	});
});

describe("DayProjection", () => {
	const view = {
		date: "2026-10-12",
		instances: [instance],
		projected: [
			{
				templateId: "550e8400-e29b-41d4-a716-446655440001",
				instanceId: null,
				date: "2026-10-12",
				title: "Scheduled pages",
				rewardMinutes: 10,
				rewardUnit: "minutes",
				requiresApproval: false,
			},
		],
	};
	it("overlays projections on materialized rows", () => {
		expect(DayProjectionSchema.safeParse(view).success).toBe(true);
	});
	it("accepts an empty day", () => {
		expect(
			DayProjectionSchema.safeParse({
				date: "2026-10-12",
				instances: [],
				projected: [],
			}).success,
		).toBe(true);
	});
	it("rejects projections without a template link", () => {
		expect(
			ProjectedTaskSchema.safeParse({ ...view.projected[0], templateId: "" })
				.success,
		).toBe(false);
	});
});

describe("StaleTemplate / RegenerateReport", () => {
	it("accepts staleness counts and regeneration outcomes", () => {
		expect(
			StaleTemplateSchema.safeParse({
				templateId: "550e8400-e29b-41d4-a716-446655440000",
				staleCount: 2,
			}).success,
		).toBe(true);
		expect(
			RegenerateReportSchema.safeParse({
				templateId: "550e8400-e29b-41d4-a716-446655440000",
				updated: 1,
				skipped: 0,
			}).success,
		).toBe(true);
		expect(
			RegenerateReportSchema.safeParse({
				templateId: "550e8400-e29b-41d4-a716-446655440000",
				updated: -1,
				skipped: 0,
			}).success,
		).toBe(false);
	});
});
