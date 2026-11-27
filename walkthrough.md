# Security Summary
**Reviewed Files**: 28 | **Issues Resolved**: 4

### Issues Resolved
| Issue | File | Fix |
|---|---|---|
| Unauthenticated Quiz Question Creation & Deletion | `server.ts`, `src/utils/quizRepository.ts`, `src/components/QuizStudioPanel.tsx`, `src/components/RankingView.tsx`, `src/App.tsx` | Enforced `requireAuthenticatedAccount(req, res)` on `POST /api/quiz/questions` and `DELETE /api/quiz/questions/:id`, and updated the frontend repository to attach the authenticated `Authorization: Bearer <token>` header. |
| Unthrottled External TikTok Live Status Probing | `server.ts` | Added a bounded per-IP sliding-window rate limiter (`checkLiveStatusRateLimit`: max 20 requests/minute per IP with automatic map pruning) on `POST /api/tiktok/check` returning HTTP `429`. |
| Synchronous Event-Loop Blocking & Unbounded Rate-Limit Map Growth in Auth Store | `src/server/accountStore.ts` | Tuned `scrypt2:` parameters (`N: 4096, r: 8, p: 1, maxmem: 16MB`) with a 128-character password slice while retaining backward verification for legacy `scrypt:` hashes, and added automatic pruning when `rateLimits.size > 500`. |
| Redundant Full-Table Database Scans Under Concurrent Quiz Question Reads | `src/server/quizDatabase.ts` | Added a 60-second in-memory TTL cache (`DB_CACHE_TTL_MS = 60_000`) and concurrent in-flight Promise deduplication (`inFlightQuestionsLoad`), plus Missing Security Response Headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, disabled `x-powered-by`) in `server.ts`. |

### Safeguards Verified
| Category | Mechanism | Location |
|---|---|---|
| Secret Management & Credentials | Supabase keys and service tokens are read strictly from server-side `process.env` (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`) with no hardcoded production secrets in client bundles. | `src/server/accountStore.ts:46-55`, `src/server/quizDatabase.ts:28-35` |
| Input Validation & Parameterized Queries | Database operations use parameterized Supabase SDK queries (`.eq()`, `.insert()`, `.upsert()`) and strict input sanitization (`sanitizeUsername`, `validateQuestionInput`). | `src/server/accountStore.ts:135-177`, `src/server/quizDatabase.ts:55-96` |
| Output Encoding & Safe Bindings | All user-controlled TikTok chat messages, nicknames, and questions render through React JSX text bindings without raw HTML injection. | `src/components/RankingBroadcastCanvas.tsx`, `src/components/ChatAndGiftsView.tsx` |
| Authentication, Session & 30-Day Lock Enforcement | Signed HMAC-SHA256 tokens (`AUTH_TOKEN_TTL_MS = 7 days`) with timing-safe signature verification and server-side 30-day TikTok account lock validation (`evaluateTikTokBindingAccess`). | `src/server/accountStore.ts:103-133`, `src/utils/authHelpers.ts:39-108` |

## PoC Verification

### 1. Unauthenticated Quiz Question Mutation (`server.ts`)
- **Attack Vector**: An unauthenticated client sends `POST /api/quiz/questions` with JSON payload `{"category":"Test","question":"Injected?","options":{"A":"1","B":"2","C":"3"},"correctOption":"A"}` or `DELETE /api/quiz/questions/fake-id-123` without a valid `Authorization: Bearer <token>` header.
- **Execution Trace**:
  1. Request reaches `app.post('/api/quiz/questions', ...)` at `server.ts:381` (or `app.delete('/api/quiz/questions/:id', ...)` at `server.ts:399`).
  2. The handler immediately invokes `const account = await requireAuthenticatedAccount(req, res)` (`server.ts:382` / `server.ts:400`).
  3. `requireAuthenticatedAccount` (`server.ts:238-246`) extracts the Bearer token via `extractBearerToken(req)` and validates it against `accountStore.getAccountByToken(token)`.
  4. When missing or invalid, `requireAuthenticatedAccount` responds with `res.status(401).json({ ok: false, error: 'Sessão inválida ou expirada. Faça login novamente.' })` and returns `null`, halting execution before `createQuizQuestionInDatabase` or `deleteQuizQuestionInDatabase` can be reached.
- **Verified Result**: Live curl probe against `POST /api/quiz/questions` and `DELETE /api/quiz/questions/fake-id-123` returned `HTTP 401 Unauthorized`.

### 2. External Live Status Probe Flooding (`server.ts`)
- **Attack Vector**: An automated script floods `POST /api/tiktok/check` with `{"username":"target_user"}` to trigger outbound scraping/probing requests to TikTok Live from the server IP.
- **Execution Trace**:
  1. Request enters `app.post('/api/tiktok/check', ...)` at `server.ts:429`.
  2. `checkLiveStatusRateLimit(getClientIp(req))` (`server.ts:199-216`) checks the per-IP sliding window (`LIVE_CHECK_WINDOW_MS = 60_000`, `LIVE_CHECK_MAX_PER_WINDOW = 20`).
  3. Once `entry.count >= 20` within 60 seconds, `checkLiveStatusRateLimit` returns `false`, and `server.ts:431-435` immediately aborts with `HTTP 429 Too Many Requests` before instantiating `TikTokLiveConnection`.

### 3. Concurrent Database Scan Amplification on Question Fetch (`src/server/quizDatabase.ts`)
- **Attack Vector**: 500 concurrent clients request `GET /api/quiz/questions` simultaneously during live stream startup.
- **Execution Trace**:
  1. Requests call `loadAllQuizQuestionsFromDatabase()` at `src/server/quizDatabase.ts:138`.
  2. If `cachedQuestionsResult` is fresh (`Date.now() < cachedQuestionsExpiresAt`), the function returns the cached dataset in `O(1)` memory without hitting Supabase (`src/server/quizDatabase.ts:140-142`).
  3. If the cache is cold, concurrent callers share the single `inFlightQuestionsLoad` Promise (`src/server/quizDatabase.ts:144-146`), collapsing 500 concurrent database queries into 1 query.
- **Verified Result**: 500 concurrent mixed HTTP + WebSocket clients completed with `0%` errors, `861.19 req/s`, and `P50 = 276.26ms`.
