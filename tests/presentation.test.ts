import { describe, expect, it } from "vitest";
import { todayLocalDate } from "../src/presentation/format.js";

describe("todayLocalDate", () => {
	it("formats a local date as zero-padded YYYY-MM-DD", () => {
		// Ported from desktop format.test.ts.
		expect(todayLocalDate(new Date(2026, 9, 9))).toBe("2026-10-09");
	});

	it("formats mid-month dates without padding the day", () => {
		// Ported from the PWA family controller test.
		expect(todayLocalDate(new Date(2026, 9, 13))).toBe("2026-10-13");
	});

	it("pads single-digit months", () => {
		expect(todayLocalDate(new Date(2026, 0, 5))).toBe("2026-01-05");
	});

	it("defaults to the current local date", () => {
		const now = new Date();
		const month = String(now.getMonth() + 1).padStart(2, "0");
		const day = String(now.getDate()).padStart(2, "0");
		expect(todayLocalDate()).toBe(`${now.getFullYear()}-${month}-${day}`);
	});
});
