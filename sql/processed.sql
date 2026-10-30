-- TimeCraft processed.db — rules, limits, tasks, coins, identity (SCHEMA v1).
--
-- Source of truth: migration-research/shared-contracts-specification-v2.md
--   §6.2.
-- Consumed by: timecraft-desktop-linux (rules engine, quota enforcement,
--              gamification), timecraft-relay-server (identity lookup).
-- Domain mirrors in src/domain/models.ts:
--   daily_tag_limits(date_str, tag_name, allowed_minutes, used_seconds)
--     <-> DailyUsageSummary/TagUsageSlice (date, tagBreakdown[].tag/.seconds,
--     .allowedMinutes; bonus_minutes column maps TagUsageSlice.bonusMinutes).
--   todo_tasks <-> TodoTask (id, templateId?, title, category, status,
--     rewardType, rewardAmount, assignedDate, completedAt?, approvedAt?).
--   coin_wallets <-> CoinWallet (familyId, balanceCoins, lifetimeEarned,
--     lifetimeSpent; updated_at TEXT mirrors lastUpdatedUnixSec, and
--     last_updated_unix_sec carries the epoch verbatim).
--   coin_ledger <-> CoinLedgerEntry (id, familyId, transactionType, amount,
--     balanceAfter, referenceId?, notes?; created_at_unix_sec mirrors
--     createdAtUnixSec alongside the TIMESTAMP created_at).
--
-- Versioning: PRAGMA user_version = 1 plus schema_version table.
--   Future migrations MUST bump user_version and use guarded ALTER TABLE.
-- WAL: same pragmas as usage.db (WAL writer, NORMAL sync, FK on, 5s busy
--   timeout). Safe under `sqlite3 :memory:`.
-- Verification: sqlite3 :memory: < sql/processed.sql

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

-- Identity & Relay Configuration
CREATE TABLE IF NOT EXISTS device_identity (
    family_id TEXT PRIMARY KEY,
    public_key_hex TEXT NOT NULL,
    auth_mode TEXT NOT NULL DEFAULT 'legacy_token'
    CHECK (
        auth_mode IN (
            'legacy_token', 'open_pow', 'invite_only', 'cloud_oauth_e2ee'
        )
    ),
    registered_at INTEGER NOT NULL CHECK (registered_at >= 0),
    relay_url TEXT NOT NULL
);

-- Tagging Rules and Limits
CREATE TABLE IF NOT EXISTS tag_rules (
    id TEXT PRIMARY KEY,
    priority INTEGER NOT NULL DEFAULT 100,
    app_pattern TEXT NOT NULL,
    title_pattern TEXT,
    tag_name TEXT NOT NULL CHECK (length(tag_name) > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_tag_rules_priority ON tag_rules (priority);

-- Daily Aggregations and Limits
CREATE TABLE IF NOT EXISTS daily_tag_limits (
    date_str TEXT NOT NULL CHECK (date_str LIKE '____-__-__'),
    tag_name TEXT NOT NULL CHECK (length(tag_name) > 0),
    allowed_minutes INTEGER NOT NULL CHECK (allowed_minutes >= 0),
    used_seconds INTEGER NOT NULL DEFAULT 0 CHECK (used_seconds >= 0),
    -- Additive mirror of TagUsageSlice.bonusMinutes (default 0 = no bonus).
    bonus_minutes INTEGER NOT NULL DEFAULT 0 CHECK (bonus_minutes >= 0),
    PRIMARY KEY (date_str, tag_name)
);
CREATE INDEX IF NOT EXISTS idx_daily_limits_tag ON daily_tag_limits (tag_name);

-- Todo Tasks
CREATE TABLE IF NOT EXISTS todo_tasks (
    id TEXT PRIMARY KEY,
    template_id TEXT,
    title TEXT NOT NULL CHECK (length(title) > 0),
    category TEXT NOT NULL CHECK (
        category IN ('chores', 'studies', 'sports', 'reading')
    ),
    status TEXT NOT NULL CHECK (
        status IN ('pending', 'completed', 'approved', 'rejected')
    ),
    reward_type TEXT NOT NULL CHECK (reward_type IN ('minutes', 'coins')),
    reward_amount INTEGER NOT NULL CHECK (reward_amount >= 0),
    assigned_date TEXT NOT NULL CHECK (assigned_date LIKE '____-__-__'),
    completed_at TEXT,
    approved_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_todo_tasks_date ON todo_tasks (assigned_date);
CREATE INDEX IF NOT EXISTS idx_todo_tasks_status ON todo_tasks (status);

-- Coin Economy Tables
CREATE TABLE IF NOT EXISTS coin_wallets (
    family_id TEXT PRIMARY KEY,
    balance_coins INTEGER NOT NULL DEFAULT 0 CHECK (balance_coins >= 0),
    lifetime_earned INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_earned >= 0),
    lifetime_spent INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_spent >= 0),
    -- Epoch mirror of CoinWallet.lastUpdatedUnixSec
    --   (updated_at is the TEXT twin).
    last_updated_unix_sec INTEGER NOT NULL DEFAULT 0 CHECK (
        last_updated_unix_sec >= 0
    ),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS coin_ledger (
    id TEXT PRIMARY KEY,
    family_id TEXT NOT NULL REFERENCES coin_wallets (family_id),
    transaction_type TEXT NOT NULL
    CHECK (
        transaction_type IN (
            'TASK_REWARD', 'REDEEM_MINUTES', 'REDEEM_CASH', 'MANUAL_GRANT'
        )
    ),
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
    reference_id TEXT,
    notes TEXT,
    -- Epoch mirror of CoinLedgerEntry.createdAtUnixSec.
    created_at_unix_sec INTEGER NOT NULL DEFAULT 0 CHECK (
        created_at_unix_sec >= 0
    ),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_coin_ledger_family ON coin_ledger (family_id);
