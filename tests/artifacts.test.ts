import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const usageSql = readFileSync(join(ROOT, "sql", "usage.sql"), "utf-8");
const processedSql = readFileSync(join(ROOT, "sql", "processed.sql"), "utf-8");
const dbusXml = readFileSync(
	join(ROOT, "dbus", "org.gnome.Shell.Extensions.FocusedWindow.xml"),
	"utf-8",
);

function sqliteExecutes(schemaPath: string): void {
	const script = `import sqlite3,sys;conn=sqlite3.connect(':memory:');conn.executescript(open(sys.argv[1]).read());print('ok')`;
	const out = execFileSync("python3", ["-c", script, schemaPath], {
		encoding: "utf-8",
	});
	expect(out.trim()).toBe("ok");
}

describe("SQLite DDL artifacts", () => {
	it("usage.sql executes in :memory: and carries v1 window_sessions", () => {
		sqliteExecutes(join(ROOT, "sql", "usage.sql"));
		expect(usageSql).toMatch(/PRAGMA user_version = 1/);
		expect(usageSql).toMatch(/CREATE TABLE IF NOT EXISTS window_sessions/);
		expect(usageSql).toMatch(/assigned_tag/);
		expect(usageSql).toMatch(/idx_sessions_time/);
		expect(usageSql).toMatch(/idx_sessions_app/);
	});
	it("processed.sql executes in :memory: with tags/limits/tasks/coins", () => {
		sqliteExecutes(join(ROOT, "sql", "processed.sql"));
		expect(processedSql).toMatch(/PRAGMA user_version = 1/);
		for (const table of [
			"device_identity",
			"tag_rules",
			"daily_tag_limits",
			"todo_tasks",
			"coin_wallets",
			"coin_ledger",
		]) {
			expect(processedSql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
		}
	});
});

describe("D-Bus introspection XML", () => {
	it("exports Get, GetVisibleWindows and FocusChanged", () => {
		expect(dbusXml).toContain(
			'interface name="org.gnome.Shell.Extensions.FocusedWindow"',
		);
		expect(dbusXml).toMatch(/<method name="Get">/);
		expect(dbusXml).toMatch(/<method name="GetVisibleWindows">/);
		expect(dbusXml).toMatch(/<signal name="FocusChanged">/);
	});
});

describe("seed-database.py", () => {
	it("produces 30-day multi-tag history in < 2 s", () => {
		const dir = mkdtempSync(join(tmpdir(), "tc-seed-"));
		const usage = join(dir, "usage.db");
		const processed = join(dir, "processed.db");
		const started = Date.now();
		execFileSync(
			"python3",
			[
				join(ROOT, "scripts", "seed-database.py"),
				"--usage",
				usage,
				"--processed",
				processed,
				"--days",
				"30",
			],
			{ encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] },
		);
		expect(Date.now() - started).toBeLessThan(2000);
		const counts = JSON.parse(
			execFileSync(
				"python3",
				[
					"-c",
					"import json,sqlite3,sys;u=sqlite3.connect(sys.argv[1]);p=sqlite3.connect(sys.argv[2]);" +
						"print(json.dumps({'sessions':u.execute('SELECT COUNT(*) FROM window_sessions').fetchone()[0]," +
						"'tags':u.execute('SELECT COUNT(DISTINCT assigned_tag) FROM window_sessions').fetchone()[0]," +
						"'limits':p.execute('SELECT COUNT(*) FROM daily_tag_limits').fetchone()[0]," +
						"'tasks':p.execute('SELECT COUNT(*) FROM todo_tasks').fetchone()[0]," +
						"'ledger':p.execute('SELECT COUNT(*) FROM coin_ledger').fetchone()[0]}))",
					usage,
					processed,
				],
				{ encoding: "utf-8" },
			),
		) as Record<string, number>;
		expect(counts.sessions).toBeGreaterThan(300);
		expect(counts.tags).toBeGreaterThanOrEqual(4);
		expect(counts.limits).toBeGreaterThanOrEqual(30);
		expect(counts.tasks).toBeGreaterThanOrEqual(30);
		expect(counts.ledger).toBeGreaterThan(0);
	}, 15000);
});
