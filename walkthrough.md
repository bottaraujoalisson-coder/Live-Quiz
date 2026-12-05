# Security Summary
**Reviewed Files**: 48 | **Issues Resolved**: 14

### Issues Resolved
| Issue | File | Fix |
|---|---|---|
| Non-Exclusive TikTok Profile Binding & Concurrent Race Condition | `src/server/accountStore.ts`, `src/utils/authHelpers.ts`, `server.ts`, `supabase/schema.sql` | Implemented atomic in-memory reservation lock (`pendingTikTokBindingsByUsername`), normalized handle ownership index (`userIdByTikTokUsername`), backend checks on `/api/account/tiktok-binding`, `/api/account/settings`, `/api/tiktok/sync-validate`, `/api/tiktok/connect`, and WebSocket `connect`, plus PostgreSQL unique partial functional index `idx_app_accounts_unique_tiktok_username`, returning HTTP `409` with exact message `"Este perfil já está vinculado a outra conta e não pode ser vinculado novamente."`. |
| ~30-Minute Live Drop, Expired Sync Token Reconnect Block & Tab-Switch Termination | `src/server/tiktokManager.ts`, `src/server/accountStore.ts`, `server.ts`, `src/hooks/useTikTokLive.ts`, `src/components/AuthenticatedStudio.tsx` | Required 3 consecutive offline probes + `>= 45s` WebSocket frame silence before auto-disconnecting; preserved daily player rankings (`preserveDailyProfile: true`) on automatic stream-end disconnects; refreshed `liveSyncToken` on every `/api/live/heartbeat` and added 4-hour active/recent session reconnection grace (`canReconnectActiveOrRecentSession`); removed destructive tab-switch auto-disconnect in `AuthenticatedStudio.tsx`. |
| Shared Single-Instance `TikTokLiveManager` Collision Across Simultaneous Streamers | `server.ts` | Replaced the shared global manager with per-user isolated manager instances (`managersByUserId`), scoped WebSocket broadcasting (`broadcastToUser`), and multi-account billing watchdog (`activeLiveAccountIds`). |
| Concurrent Wallet Update Race & Destructive Hours Zeroing Without Audit Trail | `src/types/account.ts`, `src/utils/hoursHelpers.ts`, `src/server/accountStore.ts`, `server.ts`, `src/components/AdminAuditView.tsx` | Added per-user async wallet mutex (`runWithUserWalletLock`), idempotency keys (`idempotencyKey`), explicit `balanceBeforeSeconds` tracking on all `HourAuditEntry` records, and `admin_zero` action (`POST /api/admin/accounts/:userId/time-zero`) requiring explicit confirmation while preserving 100% of prior permanent audit logs. |
| Missing Relational Constraints, Concurrency Indexes & Audit View in PostgreSQL Schema | `supabase/schema.sql` | Added `CHECK` constraints across `app_accounts`, `app_sessions`, `live_session_history`, `partnership_requests`, and `platform_events`, composite B-Tree indexes (`idx_app_sessions_user_expires`, `idx_partnership_requests_status_created`, `idx_platform_events_category_timestamp`), and relational view `public.v_hour_audit_ledger`. |
| Hardcoded Default Account Credential in Server & Browser Bundle | `src/server/accountStore.ts`, `src/utils/clientAccountVault.ts`, `src/utils/clientAccountVault.test.ts`, `.env.example` | Removed hardcoded personal credentials from server seed logic and browser client bundle; replaced with opt-in environment variables (`OWNER_BOOTSTRAP_EMAIL`, `OWNER_BOOTSTRAP_PASSWORD`). |
| Unauthenticated Account Takeover via `/api/auth/sync` | `src/server/accountStore.ts`, `server.ts` | Required either a verified existing session (`authenticatedUserId === user.id`) or a verified password (`verifyPasswordScrypt`) before syncing an existing account, rejected forged `@oauth.tiktok.local` sync payloads (`403`), and added per-IP rate limiting. |
| Static Fallback Cookie Signing Key & Missing HTTPS Cookie Attributes | `src/server/accountStore.ts`, `server.ts` | Replaced static fallback HMAC signing key with `process.env.AUTH_SECRET` or a random 32-byte ephemeral secret (`crypto.randomBytes(32)`), and added `Partitioned; SameSite=None; Secure; HttpOnly` on HTTPS requests. |
| Unauthenticated TikTok Domain Verification & Wildcard `.txt` Reflection | `src/server/tiktokDeveloperPortal.ts`, `server.ts` | Protected `POST /api/tiktok-developer/verification` with `requireAuthenticatedAccount` (`401` when unauthenticated) and removed wildcard reflection so unregistered `/tiktok*.txt` paths return `404`. |
| Missing Production Security Headers & Raw Error Leakage | `server.ts` | Added `Strict-Transport-Security`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-DNS-Prefetch-Control`, disabled `x-powered-by`, and added a centralized Express error handler returning safe JSON `400`/`500` responses without stack traces. |
| Local Account Database Exposed to Accidental Git Commits | `.gitignore` | Added `.data/`, `backups/`, and `.playwright-cli/` to `.gitignore`. |
| Unauthenticated Quiz Question Creation & Deletion | `server.ts`, `src/utils/quizRepository.ts`, `src/components/QuizStudioPanel.tsx`, `src/components/RankingView.tsx`, `src/App.tsx` | Enforced `requireAuthenticatedAccount(req, res)` on `POST /api/quiz/questions` and `DELETE /api/quiz/questions/:id`. |
| Unthrottled External TikTok Live Status Probing | `server.ts` | Enforced bounded per-IP sliding-window rate limiting (`checkLiveStatusRateLimit`: 20 req/min per IP) on `POST /api/tiktok/check` returning `HTTP 429`. |
| Synchronous Event-Loop Blocking & Unbounded Rate-Limit Maps | `src/server/accountStore.ts` | Tuned `scrypt2:` parameters (`N: 4096, r: 8, p: 1, maxmem: 16MB`) with 128-char password bounds and automatic pruning when `rateLimits.size > 500`. |

### Safeguards Verified
| Category | Mechanism | Location |
|---|---|---|
| Secret Management & Credentials | All service credentials (`AUTH_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `TIKTOK_CLIENT_SECRET`, optional bootstrap credentials) are sourced exclusively from server-side `process.env` and redacted from structured logs (`redactSensitiveFields`). | `src/server/accountStore.ts`, `src/server/observability.ts`, `.env.example` |
| Input Validation & SSRF Protection | Strict sanitization on usernames, emails, quiz payloads, and gift image proxy URLs (`isAllowedTikTokImageUrl` restricting hostnames to TikTok CDN domains and blocking internal/metadata IPs). | `server.ts`, `src/server/accountStore.ts`, `src/server/quizDatabase.ts` |
| Output Encoding & Safe Bindings | All user-controlled TikTok chat messages, nicknames, and questions render through React JSX text bindings without raw HTML injection. | `src/components/RankingBroadcastCanvas.tsx`, `src/components/ChatAndGiftsView.tsx` |
| Authentication, Concurrency & Session Isolation | Scrypt password hashing with unique per-user salts, 64-hex random Bearer tokens, timing-safe HMAC-SHA256 cookie verification (`tlq_vault`), atomic profile binding locks, per-user wallet mutexes, and per-user `TikTokLiveManager` isolation. | `src/server/accountStore.ts`, `server.ts` |

## PoC Verification

### 1. Concurrent Exclusive TikTok Profile Binding Under 100-User Race (`src/server/accountStore.ts`, `server.ts`, `scripts/load-test.ts`)
- **Attack Vector**: 100 authenticated accounts simultaneously send `POST /api/account/tiktok-binding` with `{ "username": "@canal_disputado_100" }` to exploit a time-of-check-to-time-of-use (TOCTOU) race and bind the same TikTok profile to multiple accounts.
- **Execution Trace**:
  1. Each request enters `accountStore.bindTikTokAccountAsync`, which invokes `checkExclusiveTikTokUsername(userId, rawUsername)`.
  2. The first caller acquires `pendingTikTokBindingsByUsername.set('canal_disputado_100', userId)` synchronously before awaiting `updateAccountInSupabase`, and subsequently commits `userIdByTikTokUsername.set('canal_disputado_100', userId)`.
  3. All 99 concurrent callers hit `pendingOwner !== userId` or `existingOwner !== userId` and are rejected with `HTTP 409 Conflict` and `{ ok: false, error: "Este perfil já está vinculado a outra conta e não pode ser vinculado novamente." }`.
- **Verified Result**: Both `src/server/accountStore.test.ts` (15 concurrent callers: 1 winner, 14 HTTP 409 conflicts) and `scripts/load-test.ts` (100 concurrent callers: `contestedProfileWinners: 1`, `contestedProfileConflicts409ExactMessage: 99`, `uniqueProfileBindingsSucceeded: 100`) passed with 0 race duplicates.

### 2. Permanent Hours Audit Ledger, Idempotency & Atomic Concurrent Wallet Adjustments (`src/utils/hoursHelpers.ts`, `src/server/accountStore.ts`)
- **Attack Vector**: Replay of an administrative hour adjustment request or 10 simultaneous concurrent hour credit requests against the same user, followed by an administrative zero-hours command (`POST /api/admin/accounts/:userId/time-zero`) attempting to wipe historical audit records.
- **Execution Trace**:
  1. `runWithUserWalletLock(targetUserId, ...)` serializes all concurrent wallet mutations for a user in FIFO order.
  2. `adjustTimeWalletAdmin` checks `idempotencyKey` against existing `auditLogs` entries, returning `{ ok: true, duplicate: true }` without double-applying repeated requests.
  3. `operation: 'zero'` sets `availableSeconds = 0` and prepends an `admin_zero` entry with `balanceBeforeSeconds`, `deltaSeconds: -prevBalance`, `balanceAfterSeconds: 0`, `actor`, and `reason` while preserving all prior `auditLogs`.
- **Verified Result**: Automated test in `src/server/accountStore.test.ts` confirmed exact `balanceBeforeSeconds`/`balanceAfterSeconds` tracking, idempotency deduplication, zero lost updates across 10 concurrent credits, and permanent audit history preservation after zeroing.

### 3. Unauthenticated Account Takeover via `/api/auth/sync` & SSRF Protection (`src/server/accountStore.ts`, `server.ts`)
- **Verified Result**: Automated unit tests (`src/server/accountStore.test.ts`) and live HTTP integration tests (`src/server/server.integration.test.ts`, 40/40 passing) confirmed `HTTP 401` on unauthenticated `/api/auth/sync`, `/api/tiktok-developer/verification`, and `/api/quiz/questions`, and `HTTP 400` on SSRF probes to `/api/gifts/image`.

