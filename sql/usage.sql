-- TimeCraft usage.db — raw window-session event journal (SCHEMA v1).
--
-- Source of truth: migration-research/shared-contracts-specification-v2.md
--   §6.1.
-- Consumed by: timecraft-wayland-tracker (sole writer, WAL mode),
--              timecraft-desktop-linux analytics (reader).
-- Domain mirror: WindowSession in src/domain/models.ts
--   id <-> id, monitorIndex <-> monitor_index, appName <-> app_name,
--   windowTitle <-> window_title, appClass <-> app_class,
--   startTimeUnixSec <-> start_time, endTimeUnixSec <-> end_time,
--   durationSeconds <-> duration_seconds, isActive <-> is_active (0/1),
--   assignedTag <-> assigned_tag ('' when no rule matched).
--
-- Versioning: PRAGMA user_version = 1 plus schema_version table below.
--   Future migrations MUST bump user_version and append ALTER TABLE
--   statements guarded by the version check — never edit v1 blocks.
-- WAL: writer opens with PRAGMA journal_mode=WAL, synchronous=NORMAL,
--   foreign_keys=ON, busy_timeout=5000 (see task-decomposition guide).
--   The PRAGMAs below are safe under `sqlite3 :memory:` (WAL resolves to
--   `memory` there) and on file DBs they request WAL.
-- Verification: sqlite3 :memory: < sql/usage.sql

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA user_version = 1;

CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT OR IGNORE INTO schema_version (version) VALUES (1);

CREATE TABLE IF NOT EXISTS window_sessions (
    id TEXT PRIMARY KEY,
    monitor_index INTEGER NOT NULL DEFAULT 0 CHECK (monitor_index >= 0),
    app_name TEXT NOT NULL CHECK (length(app_name) > 0),
    window_title TEXT NOT NULL,
    app_class TEXT NOT NULL,
    start_time INTEGER NOT NULL CHECK (start_time >= 0),
    end_time INTEGER NOT NULL CHECK (end_time >= 0),
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
    is_active INTEGER NOT NULL CHECK (is_active IN (0, 1)),
    -- Lowercase tag from tag_rules; '' when no rule matched
    --   (WindowSession.assignedTag).
    assigned_tag TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (end_time >= start_time)
);
CREATE INDEX IF NOT EXISTS idx_sessions_time ON window_sessions (
    start_time, end_time
);
CREATE INDEX IF NOT EXISTS idx_sessions_app ON window_sessions (app_name);
CREATE INDEX IF NOT EXISTS idx_sessions_tag ON window_sessions (assigned_tag);
