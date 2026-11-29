# Security Summary
**Reviewed Files**: 42 | **Issues Resolved**: 10

### Issues Resolved
| Issue | File | Fix |
|---|---|---|
| Hardcoded Default Account Credential in Server & Browser Bundle | `src/server/accountStore.ts`, `src/utils/clientAccountVault.ts`, `src/utils/clientAccountVault.test.ts`, `.env.example` | Removed the hardcoded personal credential from both server seed logic and the browser client bundle. Replaced server bootstrap with explicit opt-in environment variables (`OWNER_BOOTSTRAP_EMAIL`, `OWNER_BOOTSTRAP_PASSWORD`). |
| Unauthenticated Account Takeover via `/api/auth/sync` | `src/server/accountStore.ts`, `server.ts`, `netlify/functions/api.ts` | Required either a verified existing session (`authenticatedUserId === user.id`) or a verified password (`verifyPasswordScrypt`) before syncing an existing account, rejected forged `@oauth.tiktok.local` sync payloads (`403`), required a password for cold-start creation, and added per-IP rate limiting. |
| Static Fallback Cookie Signing Key & Missing HTTPS Cookie Attributes | `src/server/accountStore.ts`, `server.ts`, `netlify/functions/api.ts` | Replaced the static fallback HMAC signing key with `process.env.AUTH_SECRET` or a cryptographically random 32-byte ephemeral secret (`crypto.randomBytes(32)`), passed the active HTTP request to every `setSignedVaultCookie` call, and added `Partitioned` alongside `SameSite=None; Secure; HttpOnly` on HTTPS requests. |
| Unauthenticated TikTok Domain Verification & Wildcard `.txt` Reflection | `src/server/tiktokDeveloperPortal.ts`, `server.ts` | Protected `POST /api/tiktok-developer/verification` with `requireAuthenticatedAccount` (`401` when unauthenticated) and removed wildcard reflection so unregistered `/tiktok*.txt` paths return `404`. |
| Missing Production Security Headers & Raw Error Leakage | `server.ts` | Added `Strict-Transport-Security` (HTTPS), `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-DNS-Prefetch-Control`, disabled `x-powered-by`, and added a centralized Express error handler returning safe JSON `400`/`500` responses without stack traces. |
| Local Account Database Exposed to Accidental Git Commits | `.gitignore` | Added `.data/`, `backups/`, and `.playwright-cli/` to `.gitignore` so hashed account stores and local backups are never committed. |
| Unauthenticated Quiz Question Creation & Deletion | `server.ts`, `src/utils/quizRepository.ts`, `src/components/QuizStudioPanel.tsx`, `src/components/RankingView.tsx`, `src/App.tsx` | Enforced `requireAuthenticatedAccount(req, res)` on `POST /api/quiz/questions` and `DELETE /api/quiz/questions/:id`, with `Authorization: Bearer <token>` attached by authenticated clients. |
| Unthrottled External TikTok Live Status Probing | `server.ts` | Enforced bounded per-IP sliding-window rate limiting (`checkLiveStatusRateLimit`: 20 req/min per IP) on `POST /api/tiktok/check` returning `HTTP 429`. |
| Synchronous Event-Loop Blocking & Unbounded Rate-Limit Maps | `src/server/accountStore.ts` | Tuned `scrypt2:` parameters (`N: 4096, r: 8, p: 1, maxmem: 16MB`) with 128-char password bounds and automatic pruning when `rateLimits.size > 500`. |
| Redundant Full-Table Database Scans Under Concurrent Quiz Reads | `src/server/quizDatabase.ts`, `supabase/schema.sql` | Added a 60-second in-memory TTL cache, in-flight Promise deduplication, readiness probe timeout (`checkDatabaseReadiness`), and `idx_quiz_questions_created_at` index in `supabase/schema.sql`. |

### Safeguards Verified
| Category | Mechanism | Location |
|---|---|---|
| Secret Management & Credentials | All service credentials (`AUTH_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `TIKTOK_CLIENT_SECRET`, optional bootstrap credentials) are sourced exclusively from server-side `process.env` and redacted from structured logs (`redactSensitiveFields`). | `src/server/accountStore.ts`, `src/server/observability.ts`, `.env.example` |
| Input Validation & SSRF Protection | Strict sanitization on usernames, emails, quiz payloads, and gift image proxy URLs (`isAllowedTikTokImageUrl` restricting hostnames to TikTok CDN domains and blocking internal/metadata IPs). | `server.ts`, `src/server/accountStore.ts`, `src/server/quizDatabase.ts` |
| Output Encoding & Safe Bindings | All user-controlled TikTok chat messages, nicknames, and questions render through React JSX text bindings without raw HTML injection. | `src/components/RankingBroadcastCanvas.tsx`, `src/components/ChatAndGiftsView.tsx` |
| Authentication & Session Isolation | Scrypt password hashing with unique per-user salts, 64-hex random Bearer tokens, timing-safe HMAC-SHA256 cookie verification (`tlq_vault`), and strict per-account metrics/settings isolation. | `src/server/accountStore.ts`, `server.ts` |

## PoC Verification

### 1. Unauthenticated Account Takeover via `/api/auth/sync` (`src/server/accountStore.ts`, `server.ts`)
- **Attack Vector**: An unauthenticated attacker sends `POST /api/auth/sync` with an existing user's email (`integracao@leveluplive.test`) and an attacker-chosen password to overwrite the account password and obtain a valid session token.
- **Execution Trace**:
  1. Request enters `app.post('/api/auth/sync', ...)` in `server.ts`, which applies per-IP rate limiting (`sync:<ip>`) and resolves any verified Bearer/cookie session into `authenticatedUserId`.
  2. `accountStore.syncAccountFromClient()` locates the existing user by normalized email and verifies `hasVerifiedSession || hasVerifiedPassword`.
  3. Because neither matches, `syncAccountFromClient` returns `{ ok: false, statusCode: 401 }` without modifying `user.passwordHash` or issuing a session token.
- **Verified Result**: Automated unit test (`src/server/accountStore.test.ts`) and live HTTP integration test (`src/server/server.integration.test.ts`) both confirmed `HTTP 401 Unauthorized` and verified the original user's password remains intact.

### 2. Unauthenticated TikTok Domain Verification Spoofing (`src/server/tiktokDeveloperPortal.ts`, `server.ts`)
- **Attack Vector**: An unauthenticated client attempts `POST /api/tiktok-developer/verification` to register a spoofed verification token or requests an arbitrary `/tiktokSPOOFED99999999.txt` path expecting token reflection.
- **Execution Trace**:
  1. `POST /api/tiktok-developer/verification` invokes `options.requireAuth(req, res)` wired to `requireAuthenticatedAccount(req, res)`, immediately rejecting unauthenticated callers with `HTTP 401`.
  2. Requests to `/tiktok*.txt` only serve a token explicitly registered via environment variable or authenticated admin registration; unregistered filenames fall through without reflection and return `HTTP 404`.
- **Verified Result**: HTTP integration test (`src/server/server.integration.test.ts`) confirmed `POST /api/tiktok-developer/verification` returns `401` and `GET /tiktokSPOOFED99999999.txt` returns `404`.

### 3. Gift Image Proxy SSRF & Malformed JSON Handling (`server.ts`)
- **Attack Vector**: An attacker requests `GET /api/gifts/image?url=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data%2F` to reach cloud metadata endpoints, or sends malformed JSON to `POST /api/auth/login` to provoke unhandled stack trace leakage.
- **Execution Trace**:
  1. `GET /api/gifts/image` rejects any non-HTTPS or non-TikTok-CDN URL via `isAllowedTikTokImageUrl`, responding with `HTTP 400`.
  2. Express JSON parsing failure enters the centralized error middleware, returning `HTTP 400` with `{ ok: false, error: ... }` and zero stack trace fields.
- **Verified Result**: HTTP integration test (`src/server/server.integration.test.ts`) confirmed `HTTP 400` on both probes with `stack === undefined`.

### 4. Unauthenticated Quiz Mutation & Live Status Rate Limiting (`server.ts`)
- **Attack Vector**: Unauthenticated `POST /api/quiz/questions` and `DELETE /api/quiz/questions/:id` mutations, or high-frequency probing on `POST /api/tiktok/check`.
- **Verified Result**: `POST /api/quiz/questions` without a valid Bearer token returned `HTTP 401` in `src/server/server.integration.test.ts`; per-IP sliding window limit (`20/min`) enforced on `POST /api/tiktok/check`.
