#!/usr/bin/env python3
"""Seed TimeCraft SQLite DBs with deterministic 30-day multi-tag history.

Applies sql/usage.sql -> usage.db and sql/processed.sql -> processed.db,
then inserts a realistic school-age week pattern (weekday study/coding +
capped evening games/video/social, looser weekends) so Stage 2 desktop work
is fully decoupled from the Stage 1 tracker daemon.

Stdlib only. Deterministic (default seed 42). Must complete in < 2 s.

Usage:
    python3 scripts/seed-database.py [--days 30] [--seed 42]
        [--usage ./usage.db] [--processed ./processed.db]
        [--family-id TC-DEMO-0001]
"""

from __future__ import annotations

import argparse
import random
import sqlite3
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
SQL_DIR = HERE.parent / "sql"
USAGE_SCHEMA = SQL_DIR / "usage.sql"
PROCESSED_SCHEMA = SQL_DIR / "processed.sql"

# (app_name, app_class, title pool, assigned_tag, weight)
APP_CATALOG: list[tuple[str, str, tuple[str, ...], str, int]] = [
    ("steam", "steam", ("Counter-Strike 2", "Steam Library", "Dota 2"), "games", 14),
    ("prism-launcher", "minecraft", ("Minecraft 1.21.4", "Minecraft — Multiplayer"), "games", 10),
    ("firefox", "firefox", ("YouTube — Lofi Study Mix", "YouTube — Kurzgesagt"), "video", 14),
    ("chromium", "chromium", ("Twitch — speedrun stream", "YouTube Shorts"), "video", 6),
    ("discord", "discord", ("Discord — #general", "Discord — study group call"), "social", 9),
    ("code", "code", ("timecraft — Visual Studio Code", "homework.py — Visual Studio Code"), "coding", 12),
    ("firefox", "firefox", ("Wikipedia — Photosynthesis", "Duolingo — French"), "education", 10),
    ("chromium", "chromium", ("Scratch - Imagine, Program, Share", "Khan Academy Kids"), "education", 6),
    ("libreoffice", "soffice.bin", ("Homework.odt — LibreOffice Writer", "Maths.ods — LibreOffice Calc"), "study", 10),
    ("gnome-terminal", "gnome-terminal", ("ruslan: ~", "nvim seed-database.py"), "coding", 5),
    ("evince", "evince", ("Textbook.pdf — Document Viewer",), "study", 4),
]

TAG_RULES: list[tuple[str, int, str, str, str]] = [
    ("rule_gaming_steam", 10, "steam|steamwebhelper|gamescope", "", "games"),
    ("rule_gaming_minecraft", 12, "minecraft|prism-launcher|multimc", "Minecraft", "games"),
    ("rule_media_youtube", 20, "chromium|firefox|librewolf|brave|chrome", "YouTube", "video"),
    ("rule_media_twitch", 22, "chromium|firefox|librewolf|brave", "Twitch", "video"),
    ("rule_social_discord", 30, "discord|vesktop|webcord", "Discord", "social"),
    ("rule_edu_scratch", 5, "scratch-desktop|chromium|firefox", "Scratch - Imagine, Program, Share", "education"),
    ("rule_edu_office", 5, "libreoffice|soffice.bin|evince", "", "study"),
]

TASK_TITLES: list[tuple[str, str]] = [
    ("Clean room", "chores"),
    ("Take out rubbish", "chores"),
    ("Maths worksheet p.42", "studies"),
    ("Read 20 pages", "reading"),
    ("30 min football practice", "sports"),
    ("Duolingo streak", "studies"),
    ("Tidy desk", "chores"),
    ("Library book chapter", "reading"),
]

# Daily allowance per tag (weekday, weekend). 0 = uncapped school tag.
ALLOWANCES: dict[str, tuple[int, int]] = {
    "games": (60, 120),
    "video": (45, 60),
    "social": (30, 45),
    "education": (0, 0),
    "coding": (0, 0),
    "study": (0, 0),
}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--days", type=int, default=30, help="History depth in days (default 30)")
    p.add_argument("--seed", type=int, default=42, help="Deterministic RNG seed (default 42)")
    p.add_argument("--usage", type=Path, default=Path("usage.db"), help="Output usage.db path")
    p.add_argument("--processed", type=Path, default=Path("processed.db"), help="Output processed.db path")
    p.add_argument("--family-id", default="TC-DEMO-0001", help="Demo family id")
    return p.parse_args(argv)


def apply_schema(path: Path, schema: Path) -> sqlite3.Connection:
    if path.exists():
        path.unlink()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=5000")
    conn.executescript(schema.read_text(encoding="utf-8"))
    return conn


def gen_day_sessions(rng: random.Random, day: datetime, day_idx: int) -> list[tuple]:
    """One day of sessions, 08:00→21:30 UTC with school-day shaping."""
    weekend = day.weekday() >= 5
    rows = []
    cursor = int(day.replace(hour=8, minute=0).timestamp())
    end_of_day = int(day.replace(hour=21, minute=30).timestamp())
    apps = [a for a in APP_CATALOG for _ in range(a[4])]
    # School hours on weekdays: bias to study/education/coding apps.
    school_apps = [a for a in apps if a[3] in ("study", "education", "coding")]
    i = 0
    while cursor < end_of_day - 300:
        morning_school = (not weekend) and 8 <= datetime.fromtimestamp(cursor, tz=timezone.utc).hour < 15
        pool = school_apps if (morning_school and rng.random() < 0.75) else apps
        app_name, app_class, titles, tag, _w = rng.choice(pool)
        # Untagged terminal/idle blips.
        if rng.random() < 0.04:
            app_name, app_class, titles, tag = "gnome-shell", "gnome-shell", ("Desktop",), ""
        duration = min(int(rng.triangular(300, 2700, 900)), end_of_day - cursor)
        if duration < 120:
            break
        gap = int(rng.triangular(0, 600, 60))
        start, end = cursor, cursor + duration
        rows.append((
            f"seed-{day.strftime('%Y%m%d')}-{i:04d}",
            1 if rng.random() < 0.12 else 0,
            app_name,
            rng.choice(titles),
            app_class,
            start,
            end,
            duration,
            0,
            tag,
        ))
        i += 1
        cursor = end + gap
    return rows


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    t0 = time.perf_counter()
    rng = random.Random(args.seed)
    today = datetime.now(tz=timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)

    for schema in (USAGE_SCHEMA, PROCESSED_SCHEMA):
        if not schema.is_file():
            print(f"missing schema: {schema}", file=sys.stderr)
            return 2

    usage = apply_schema(args.usage, USAGE_SCHEMA)
    processed = apply_schema(args.processed, PROCESSED_SCHEMA)

    # --- usage.db: 30 days of window sessions ---
    all_sessions: list[tuple] = []
    for back in range(args.days - 1, -1, -1):
        day = today - timedelta(days=back)
        all_sessions.extend(gen_day_sessions(rng, day, args.days - 1 - back))
    usage.executemany(
        "INSERT INTO window_sessions (id, monitor_index, app_name, window_title,"
        " app_class, start_time, end_time, duration_seconds, is_active, assigned_tag)"
        " VALUES (?,?,?,?,?,?,?,?,?,?)",
        all_sessions,
    )
    usage.commit()

    # --- processed.db: rules, limits, tasks, coins, identity ---
    processed.executemany(
        "INSERT OR IGNORE INTO tag_rules (id, priority, app_pattern, title_pattern, tag_name)"
        " VALUES (?,?,?,?,?)",
        TAG_RULES,
    )

    # Aggregate per-day per-tag usage for limits.
    per_day_tag: dict[tuple[str, str], int] = {}
    for s in all_sessions:
        date_str = datetime.fromtimestamp(s[5], tz=timezone.utc).strftime("%Y-%m-%d")
        if not s[9]:
            continue
        per_day_tag[(date_str, s[9])] = per_day_tag.get((date_str, s[9]), 0) + s[7]
    limit_rows = []
    for back in range(args.days - 1, -1, -1):
        day = today - timedelta(days=back)
        date_str = day.strftime("%Y-%m-%d")
        weekend = day.weekday() >= 5
        for tag, (wd, we) in ALLOWANCES.items():
            used = per_day_tag.get((date_str, tag), 0)
            bonus = 15 if (tag == "games" and weekend and rng.random() < 0.3) else 0
            limit_rows.append((date_str, tag, we if weekend else wd, used, bonus))
    processed.executemany(
        "INSERT OR IGNORE INTO daily_tag_limits"
        " (date_str, tag_name, allowed_minutes, used_seconds, bonus_minutes)"
        " VALUES (?,?,?,?,?)",
        limit_rows,
    )

    registered_at = int((today - timedelta(days=args.days)).timestamp())
    processed.execute(
        "INSERT OR IGNORE INTO device_identity"
        " (family_id, public_key_hex, auth_mode, registered_at, relay_url)"
        " VALUES (?,?,?,?,?)",
        (args.family_id, "ab" * 32, "legacy_token", registered_at, "wss://relay.timecraft.local"),
    )

    # Todo tasks: 2/day, older ones resolved, recent ones pending.
    task_rows: list[tuple] = []
    for back in range(args.days - 1, -1, -1):
        day = today - timedelta(days=back)
        date_str = day.strftime("%Y-%m-%d")
        for k in range(2):
            title, category = rng.choice(TASK_TITLES)
            r = rng.random()
            status = "approved" if back > 2 and r < 0.6 else ("completed" if back > 1 and r < 0.8 else "pending")
            reward_type = "coins" if k == 0 else "minutes"
            amount = rng.choice((3, 5, 8, 10)) if reward_type == "coins" else rng.choice((10, 15, 30))
            tid = f"seed-task-{date_str}-{k}"
            task_rows.append((tid, None, title, category, status, reward_type, amount, date_str,
                              date_str if status != "pending" else None,
                              date_str if status == "approved" else None))
    processed.executemany(
        "INSERT OR IGNORE INTO todo_tasks (id, template_id, title, category, status,"
        " reward_type, reward_amount, assigned_date, completed_at, approved_at)"
        " VALUES (?,?,?,?,?,?,?,?,?,?)",
        task_rows,
    )

    # Coin wallet + ledger derived from coin-reward tasks + welcome grant.
    earned = sum(t[6] for t in task_rows if t[5] == "coins" and t[4] in ("completed", "approved"))
    welcome = 50
    ledger: list[tuple] = [(f"seed-led-welcome", args.family_id, "MANUAL_GRANT", welcome,
                            welcome, None, "Welcome grant", registered_at)]
    balance = welcome
    for t in sorted(task_rows, key=lambda r: (r[7], r[0])):
        if t[5] != "coins" or t[4] not in ("completed", "approved"):
            continue
        balance += t[6]
        ledger.append((f"led-{t[0]}", args.family_id, "TASK_REWARD", t[6], balance,
                       t[0], None, registered_at + 86400))
    # A couple of redemptions against the balance.
    for j, spend in enumerate((20, 15)):
        if balance - spend < 0:
            break
        balance -= spend
        ledger.append((f"seed-led-redeem-{j}", args.family_id, "REDEEM_MINUTES", -spend,
                       balance, None, "Weekend bonus time", int(time.time())))
    spent = welcome + earned - balance
    processed.execute(
        "INSERT OR IGNORE INTO coin_wallets (family_id, balance_coins, lifetime_earned,"
        " lifetime_spent, last_updated_unix_sec) VALUES (?,?,?,?,?)",
        (args.family_id, balance, welcome + earned, spent, int(time.time())),
    )
    processed.executemany(
        "INSERT OR IGNORE INTO coin_ledger (id, family_id, transaction_type, amount,"
        " balance_after, reference_id, notes, created_at_unix_sec)"
        " VALUES (?,?,?,?,?,?,?,?)",
        ledger,
    )
    processed.commit()

    n_tasks = processed.execute("SELECT COUNT(*) FROM todo_tasks").fetchone()[0]
    n_limits = processed.execute("SELECT COUNT(*) FROM daily_tag_limits").fetchone()[0]
    n_ledger = processed.execute("SELECT COUNT(*) FROM coin_ledger").fetchone()[0]
    usage.close()
    processed.close()

    elapsed = time.perf_counter() - t0
    print(f"seeded {len(all_sessions)} sessions / {args.days} days,"
          f" {n_tasks} tasks, {n_limits} limits, {n_ledger} ledger entries"
          f" in {elapsed:.2f}s -> {args.usage}, {args.processed}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
