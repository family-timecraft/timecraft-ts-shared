import type { DateString } from "../domain/models.js";

/**
 * Today's calendar date in the *local* timezone as `YYYY-MM-DD`
 * (`DateString`). Local time (not UTC) so "today" matches what the user's
 * clock shows — desktop dashboard/details/todos date navigation and the
 * PWA family `refreshAll` default both depend on this.
 *
 * Promoted here from the desktop `features/dashboard/application/format.ts`
 * and the PWA `features/family` controller, which carried identical copies.
 */
export function todayLocalDate(date: Date = new Date()): DateString {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}
