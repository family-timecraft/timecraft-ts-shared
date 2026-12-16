# API Reference — `@timecraft/shared`

Public surface of `timecraft-ts-shared`: every export of the `src/index.ts`
barrel. Hand-curated from the Zod schemas in `src/domain/` and
`src/presentation/`; automated generation from the schemas is deferred.

Consume via the barrel only (`import { … } from "@timecraft/shared"`); deep
imports into `src/` are not part of the contract (see
[component docs](./README.md)).

**Not exported (internal):** `src/contract-gates.ts` (type-level Rust↔Zod
drift gates) and `src/generated/` (machine-owned ts-rs output).

---

## `src/domain/models.ts` — domain models

| Export | Purpose |
| :--- | :--- |
| `DateStringSchema` / `DateString` | `YYYY-MM-DD` string (regex-validated) |
| `WindowSessionSchema` / `WindowSession` | One open window interval |
| `TagUsageSliceSchema` / `TagUsageSlice` | Per-tag daily usage slice |
| `DailyUsageSummarySchema` / `DailyUsageSummary` | Daily roll-up with tag breakdown |
| `CoinWalletSchema` / `CoinWallet` | Per-family coin wallet |
| `CoinLedgerEntrySchema` / `CoinLedgerEntry` | Wallet ledger row |

Key fields:

- `WindowSession`: `id, monitorIndex, appName, windowTitle, appClass,
  startTimeUnixSec, endTimeUnixSec, durationSeconds, isActive, assignedTag`
  (`assignedTag` is lowercase; `""` when untagged).
- `TagUsageSlice`: `tag, seconds, allowedMinutes? (nullable), bonusMinutes?`.
- `DailyUsageSummary`: `date, familyId, totalActiveSeconds, totalSessions,
  tagBreakdown: TagUsageSlice[]`.
- `CoinWallet`: `familyId, balanceCoins, lifetimeEarned, lifetimeSpent,
  lastUpdatedUnixSec`.
- `CoinLedgerEntry`: `id, familyId, transactionType
  (TASK_REWARD | REDEEM_MINUTES | REDEEM_CASH | MANUAL_GRANT), amount
  (signed), balanceAfter, referenceId?, notes?, createdAtUnixSec`.

## `src/domain/tasks.ts` — task ledger

| Export | Purpose |
| :--- | :--- |
| `TaskTemplateIdSchema` / `TaskTemplateId` | UUID string |
| `TaskStatusSchema` / `TaskStatus` | 10-state task lifecycle enum |
| `RecurrenceDaySchema` / `RecurrenceDay` | int 0–6 (Mon=0 … Sun=6) |
| `RewardUnitSchema` / `RewardUnit` | `"minutes" \| "coins"` |
| `TaskTemplateSchema` / `TaskTemplate` | Recurring task template |
| `TaskInstanceSchema` / `TaskInstance` | Materialized task row for a date |
| `ProjectedTaskSchema` / `ProjectedTask` | Not-yet-materialized projection |
| `DayProjectionSchema` / `DayProjection` | `{ date, instances[], projected[] }` |
| `StaleTemplateSchema` / `StaleTemplate` | `{ templateId, staleCount }` |
| `RegenerateReportSchema` / `RegenerateReport` | `{ templateId, updated, skipped }` |

`TaskStatus` values: `PLANNED, AVAILABLE, COMPLETED_PENDING,
COMPLETED_APPROVED, REJECTED, MISSED, TRANSFER_REQUESTED, TRANSFERRED,
CANCELLED, IGNORED` (`PLANNED`/`TRANSFER_REQUESTED` are reserved; the Rust
side emits an 8-member subset, gated in `contract-gates.ts`).

`TaskTemplate`: `id, groupName, title, description (nullable), isRecurring,
recurrenceDays[], defaultRewardMinutes, rewardUnit, requiresApproval, isPaused`
(`isPaused` doubles as the inactive flag).

`TaskInstance`: `id (int), templateId (nullable UUID), date, title, status,
rewardMinutes, rewardUnit, requiresApproval, completedAt/approvedAt (nullable
epoch ms), calculatedRewardMinutes (nullable), childComment (nullable)`.

## `src/domain/task-sync.ts` — offline sync (relay ↔ PWA ↔ desktop)

| Export | Purpose |
| :--- | :--- |
| `TaskRoleSchema` / `TaskRole` | Family role: `owner \| manager \| child` |
| `TaskCommandSchema` / `TaskCommand` | 13 task command names |
| `TaskEndpointCapabilitySchema` / `TaskEndpointCapability` | `{ endpoint, readOnly, allowedRoles[] }` |
| `TASK_ENDPOINTS` | Frozen registry of the 13 capabilities |
| `REPLAY_DISCIPLINE` | `"first-writer-wins"` |
| `TaskNackReasonSchema` / `TaskNackReason` | 13 nack reasons |
| `TASK_TIME_MODEL` | `"child-tz-evaluation"` |

- Commands: `project_day, project_range, stale_templates, generate_day,
  materialize_task_instance, list_task_templates, add_task_template,
  update_task_template, pause_task_template, complete_task_instance,
  approve_task_instance, reject_task_instance, regenerate_template`.
- Role matrix (summary): reads are open to all roles; `complete_task_instance`
  and `materialize_task_instance` allow all roles (a child may self-complete);
  template mutations, `generate_day`, `approve/reject`, and
  `regenerate_template` are owner/manager only. The mobile RPC surface is a
  4-command subset (parity is byte-gated on the Rust side).
- Replay: cursor order decides; the loser receives a nack plus an event.
- Time model: instants travel as UTC epoch ms, but all wall-clock and
  day-boundary logic uses the child desktop's local timezone.

## `src/domain/envelope.ts` — WebSocket framing

`EnvelopeSchema` / `Envelope` is the discriminated union of every
relay-boundary frame, discriminated on `type`:

| Variant | Payload highlights |
| :--- | :--- |
| `auth` | Legacy first WS frame (`LegacyWsAuthFrame`) |
| `ws_hello` | `nonce, relayOrigin` |
| `ws_auth` | `familyId`, desktop signature |
| `ws_ready` | `familyId, role, serverTime` |
| `mobile_auth` | `sessionToken`, parent/child |
| `auth_ack` | `activePeers` |
| `heartbeat` / `heartbeat_ack` | `timestampUnixMs` keepalive pair |
| `request` | `requestId, endpoint, params` (RPC) |
| `response` | `requestId, data?, error?` (RPC) |
| `event` | `PushPayload` |
| `e2ee_envelope` | `ciphertextBase64, recipientRole?` (opaque Noise IK blob) |
| `sync_request` / `sync_response` / `sync_ack` | Offline buffer drain (`lastCursor`, `ops[]`/`hasMore`, `cursors[]`) |
| `device_assert` / `device_assert_ack` | Device snapshot reconciliation on reconnect (`revision`, `devices[]`, `revocations[]`; the ack returns tombstones the desktop is missing) |
| `device_event` | Relay → desktop per-device audit event (`event`, `outcome`, `reason`, `initiator`, `auditId`) |
| `error` | `code (quota_exceeded \| buffer_exhausted \| auth_timeout \| rate_limited \| invalid_auth), message, retryAfterSeconds?` |

`PushPayloadSchema` / `PushPayload` is discriminated on `event`:
`data_version_changed` (`domain: usage|todo|bonus|coins`, `version`),
`active_window_changed` (`appName, windowTitle, tag`), `limit_warning` (`tag,
remainingMinutes`), `limit_enforced` (`tag, action: freeze|close|lock`).

`OfflineBufferedOperationSchema` / `OfflineBufferedOperation`: `{ cursor,
idempotencyKey (familyId:role:endpoint:requestId), createdAtUnixMs, role:
parent|child, endpoint, payload }`.

`DeviceAssertEntrySchema` / `DeviceAssertEntry`: `{ deviceId, role:
parent|child, pairedAtUnixMs, meta? }`. `DeviceRevocationSchema` /
`DeviceRevocation`: monotonic tombstone `{ deviceId, reason, initiator:
desktop|relay, revokedAtUnixMs, auditId }` — a revoked device returns only
through a fresh pairing.

## `src/domain/auth.ts` — authentication and pairing

| Export | Purpose |
| :--- | :--- |
| `AuthModeSchema` / `AuthMode` | `legacy_token \| open_pow \| invite_only \| cloud_oauth_e2ee` (MVP = `legacy_token`) |
| `ClientRoleSchema` / `ClientRole` | Device kind: `desktop \| parent \| child` |
| `FamilyRoleSchema` / `FamilyRole` | Family-member role on pairing/`mobile_auth`: `parent \| child` |
| `LegacyAuthPayloadSchema` / `LegacyAuthPayload` | Pre-shared token handshake payload |
| `LegacyWsAuthFrameSchema` / `LegacyWsAuthFrame` | First WS frame (`type: "auth"`) |
| `ChallengeRequestSchema` / `ChallengeRequest` | PoW step 1: `clientVersion, timestampUnixMs` |
| `ChallengeResponseSchema` / `ChallengeResponse` | PoW step 2: `challengeId, powAlgo: "argon2id-v1", memoryKiB, timeCost, parallelism, difficultyBits, expiresAtUnixMs` |
| `RegistrationPayloadSchema` / `RegistrationPayload` | PoW step 3: `challengeId, nonce, publicKey (hex32), familyId, noiseStaticPublicKey, noiseStaticSig, signature, inviteVoucher?` |
| `RegistrationResponseSchema` / `RegistrationResponse` | PoW step 4: `status: "created", familyId, unclaimedExpiresAtUnixMs, relayOrigin` |
| `PairingQrPayloadSchema` / `PairingQrPayload` | QR v1: `{ v: 1, srv, fid, otp, dpk, vapid }` |
| `DevicePairingRequestSchema` / `DevicePairingRequest` | `{ familyId, otp, role, deviceId, clientHandshakePayload? }` |
| `DevicePairingResponseSchema` / `DevicePairingResponse` | `{ refreshToken (7-day rotating), sessionToken (5-min), familyId, role, confirmationSasCode }` |
| `AuthResult` | `{ familyId, role }` — strategy output |
| `IAuthStrategy` | Relay-side strategy surface: `{ mode, authenticate(input) }` |

## `src/presentation/format.ts`

- `todayLocalDate(date = new Date()): DateString` — today's local (not UTC)
  date as `YYYY-MM-DD`; used by desktop date navigation and the PWA's
  `refreshAll`.
