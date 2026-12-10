# AI Ecosystem — Assessment & Implementation Plan

**Project:** Sagar Singh Data Analytics Portfolio (public site + admin dashboard)
**Scope:** Dual AI assistant ecosystem — public visitor assistant + private admin copilot — on one centralized AI gateway, one MCP tool layer with server-enforced role permissions, MySQL-primary storage, RAG knowledge, provider failover, secure credential management, and a working "User AI Control Center".
**Status of this document:** living plan. Section 1–2 = verified current state. Section 3 = target design. Section 4 = staged roadmap with exit criteria. Section 5 = what has already shipped.

---

## 1. Verified current state (audited, not assumed)

There is exactly **one live runtime**: root `server.ts` (Express) + root `src/` React app served through Vite. The following folders are **stale duplicates and are not imported anywhere**: `backend/`, `frontend/`, `_incoming/`, `ai-multimodal-assistant/`, `realistic-avatar/`. They are excluded from `tsconfig.json` so `npx tsc --noEmit` passes.

### 1.1 Working today

| Area | Reality |
|---|---|
| Public assistant UI | `src/components/AiAssistantModal.tsx` → `POST /api/assistant/chat`. DB-grounded answer, suggestions, TTS, browser STT. |
| Admin copilot UI | `AdminChatbot.tsx` streams via SSE from `POST /api/admin/ai/chat`. |
| Provider adapters | `services/ai/providers.ts` + `services/ai/router.ts`: Gemini, OpenRouter, Groq, HuggingFace, Sarvam, Cohere. Real HTTP calls, usage logged. |
| Grounding | `services/ai/documents.ts → buildProfessionalContext()` injects live MySQL profile/projects/skills/education/achievements (14k char cap). |
| Key pool | `keyPool.ts` env-key discovery (`BASE`, `BASE_1..16`, `BASES`), cooldown persistence in `ai_server_settings`. |
| Voice | Public TTS fallback chain Inworld → Cartesia → ElevenLabs → Sarvam. Admin Gemini TTS. |
| Admin AI panes | Overview, Providers, Models, Usage, Memory, Research, Documents, Skills. |
| Auth | HMAC-signed admin token, PBKDF2 password hashing, `requireAdminAuth` on AI admin routes. |
| Migrations | 7 migrations applied (`001`–`007`), MySQL `sagar_portfolio_db` healthy. |

### 1.2 Partial (exists but does not meet the requirement)

| Requirement | Gap |
|---|---|
| Provider failover | Chat adapters previously bypassed the key pool; Gemini/Cohere used only `keys[0]`; OpenAI-compatible only retried 401/403. **Fixed this session** (see §5). Still missing: circuit breaker per provider, Retry-After handling, jittered exponential backoff at the *request* level. |
| Config workflow | Only flat `ai_server_settings` (freeFirst / paid fallback / daily & monthly caps). No DRAFT→VALIDATE→TEST→PUBLISH→MONITOR→ROLLBACK, no last-known-good. |
| Prompts | Public system prompt hardcoded in `server.ts`; admin system prompt is **sent from the browser**. Editable skills have instructions but no versions. |
| Knowledge | `ai_memories` lexical term scoring (`searchMemories`). `embedding` column exists but is **never written**. No chunking, no semantic retrieval, no versioned sources. |
| Conversation memory | No server-side session store. Public chat rebuilds from client `history`; `ai_conversation_summaries` table is unused. Public and admin share `ai_memories` with no namespace. |
| Admin actions | `AdminChatbot.tsx` regex-parses `<<<ACTION …>>>` in the **browser** and calls REST directly. Destructive deletes fire immediately — no preview/confirmation, no server-side permission gate, no audit. |
| MCP | **Does not exist.** No `/mcp`, no JSON-RPC tool server, no tool registry. `supportsTools` is metadata only. |
| Masked keys / vault | Keys were env-only. **Credential vault + masking + re-auth + audit shipped this session** (§5). |
| Usage & costs | `ai_usage_events` + aggregates exist; per-public-session and per-tool-call analytics absent. |

### 1.3 Broken / insecure (verified)

1. ~~Unauthenticated upload endpoints~~ — **fixed**: `/api/admin/upload`, `/api/upload`, `/api/admin/upload-resume` are now behind `requireAdminAuth`, with MIME/extension and size validation.
2. ~~Hardcoded JWT fallback secret~~ — **fixed**: ephemeral per-boot secret + startup warning when `JWT_SECRET` is missing/short.
3. ~~Public chat leaked provider/model~~ — **fixed**: response no longer includes `provider`/`model`.
4. ~~Unrated legacy AI/voice routes~~ — **fixed**: `/api/ai/chat`, `/api/ai/clear-cache`, `/api/sarvam/{chat,tts,stt}` now rate-limited per client IP.
5. **Still open:** seeded admin passcode `789257` (documented in `database/seeds/001_seed_portfolio_data.sql`), master credential fallback in `database/fallbackData.ts`, global `cors()` (`*`), public `/api/database/status` and `/api/ai/status` disclosure, admin token persisted in `localStorage`.
6. **Still open:** fictional model IDs in the catalog (e.g. `gemini-3.5-flash-lite`) and hardcoded `gemini-3.8-flash-tts`; SSE is buffered-then-chunked, not true streaming.
7. **Still open:** stale `backend/server.ts` has **unauthenticated** AI admin routes. If it is ever launched it bypasses auth entirely — it must be deleted or clearly quarantined before deployment.

---

## 2. What "done" means (acceptance criteria)

- Public assistant can **only read** portfolio/knowledge data. Enforced server-side in the tool executor, not in a prompt.
- Admin copilot can write/delete, but every destructive tool requires an explicit server-issued **confirmation token** and is **audited**.
- API keys never reach the browser, the model context, logs, or `localStorage`; stored AES-256-GCM with a master key outside the DB; masked as `••••8F21`; writes require re-auth.
- Config goes DRAFT → VALIDATE → TEST → PUBLISH → MONITOR → ROLLBACK with last-known-good retained.
- Failover: priority + health + key cooldown + circuit breaker + backoff with jitter + Retry-After; per-key quota respected (no quota bypass via extra keys).
- Four modes: text→text (streaming), text→voice, voice→text, voice→voice. Raw audio not stored by default. Separate user/admin voice settings.
- Knowledge: structured rows + document ingestion → chunk → embed → versioned sources → semantic retrieval → incremental sync.
- Public and admin conversation memory are separate stores; public content never authorizes anything.
- Every stage verified by `tsc --noEmit`, live API calls, permission checks, and migration checks before being marked complete.

---

## 3. Target architecture

```
Browser
 ├─ Public site  ──► /api/assistant/*      (read-only token, no secrets)
 └─ Admin panel  ──► /api/admin/*          (HMAC admin token + re-auth for secrets)

API layer (server.ts)
 ├─ rate limit + validation + error sanitiser
 ├─ route guards: requireAdminAuth / requireCredentialReauth
 └─ AI Gateway ─ services/ai/router.ts
        ├─ provider adapters (gemini, openrouter, groq, huggingface, sarvam, cohere)
        ├─ key pool (env + encrypted DB keys) with cooldown + circuit breaker
        └─ usage + audit writers

MCP tool layer  ─ services/mcp/*            ← single source of truth for actions
 ├─ tool registry (name, schema, role requirement, destructive flag)
 ├─ executor: validates args → checks role → runs → audits
 └─ transports: internal (admin chat) + JSON-RPC endpoint (/mcp)

Storage
 ├─ MySQL  (source of truth): content, knowledge, credentials, audit, config versions
 └─ SQLite (optional local mirror/offline dev) — currently absent, planned below

Knowledge/RAG
 ├─ ingest → chunk → embed → ai_knowledge_chunks
 └─ retrieve: lexical fallback + embedding similarity (cosine)
```

**Design decisions**
- One gateway: providers/models/keys/failover live in `services/ai/*`. Public and admin call the same gateway with different system prompts, scopes and tool sets.
- One MCP layer: both assistants call the same tool registry; the **role** claimed by the caller (server-derived, never from the model) decides what is allowed. Public role has *no* write tools registered at all.
- Two memories: `scope='public' | 'admin'` on every memory row plus separate session tables; queries always filter by scope.
- Credentials: DB rows encrypted with `AI_CREDENTIAL_KEY` (or `data/ai-credentials.key` in dev). Adapters merge env keys + decrypted DB keys, deduped.

---

## 4. Staged roadmap

### Stage 0 — Baseline & safety (done)
`tsc` clean, live smoke test, port conflicts removed, voice-intro crash fixed.

### Stage 1 — Security hardening & credential vault (done — see §5)
Auth on uploads, ephemeral JWT secret, rate limits, chat response sanitised, AES-256-GCM credential vault, re-auth, audit log, migration `008`.

### Stage 2 — Real failover (in progress)
- [x] Route every chat adapter through `withKeyRotation` (Gemini, OpenAI-compatible, Cohere).
- [x] Treat 429/quota as rotation triggers, not terminal errors.
- [x] Merge encrypted DB keys into `getProviderKeys`.
- [ ] Per-provider circuit breaker (open after N consecutive failures, half-open probe).
- [ ] Honour `Retry-After`; jittered exponential backoff between attempts.
- [ ] Surface breaker state + last error in the Failover pane.
- **Exit criteria:** kill a key mid-flight → next key serves the request; 429 path rotates; breaker state visible; `GET /api/admin/ai/failover` returns live state.

### Stage 3 — Server-side MCP tool layer
- [ ] `services/mcp/registry.ts`: tool definitions `{ name, description, inputSchema, role: 'public'|'admin', destructive, handler }`.
- [ ] `services/mcp/executor.ts`: validate args (no raw SQL from model), enforce role, run handler, write `ai_audit_logs`.
- [ ] Public role: `list_projects`, `get_project`, `list_skills`, `list_certificates`, `search_knowledge`, `get_profile`, `get_resume_url` — **read-only, no write handlers registered**.
- [ ] Admin role: above + `create/update/delete_project`, `create/update_skill`, `update_profile`, `create_education`, `create_achievement`, `manage_faq`, `ingest_document`.
- [ ] Destructive tools: two-step — first call returns `confirmationToken` + preview diff; execute only on second call with the token, 5-minute TTL.
- [ ] `POST /mcp` JSON-RPC endpoint (admin auth) + in-process transport for chat.
- [ ] Replace the browser `<<<ACTION>>>` executor with server tool calls.
- **Exit criteria:** public cannot invoke a write tool even by crafting a prompt; delete requires confirmation token; every mutation shows up in audit; no destructive browser-side execution remains.

### Stage 4 — Conversation memory split + streaming
- [ ] `ai_conversation_sessions` + `ai_conversation_messages` (server-side), keyed by `scope` + opaque session id.
- [ ] Public sessions: anonymous, TTL, never authorize, never feed admin context.
- [ ] Admin sessions: tied to admin user id.
- [ ] Memory extraction writes `scope`; all retrieval filters by scope.
- [ ] Replace buffered SSE with true token streaming from adapters.
- **Exit criteria:** refreshing the page keeps server-side history per scope; admin context cannot see public rows; streaming delivers first token < 1.5 s on a warm key.

### Stage 5 — Knowledge/RAG
- [ ] `ai_knowledge_sources` (versioned) + `ai_knowledge_chunks` (text, tokens, `embedding` JSON/VARBINARY, hash).
- [ ] Ingest pipeline: extract → chunk (≈800 chars, 15 % overlap) → embed (Gemini `text-embedding-004` or provider fallback) → upsert by content hash (incremental sync).
- [ ] Retrieval: lexical prefilter → cosine similarity → top-k with source citations; fall back to `buildProfessionalContext()` when no chunks.
- [ ] Knowledge pane: sources, chunk counts, last sync, re-index button, retrieval test box.
- **Exit criteria:** asking about an ingested FAQ returns the chunk with a citation; re-ingest of unchanged source creates zero new chunks; deleting a source removes its chunks.

### Stage 6 — Versioned config + prompts (DRAFT→PUBLISH→ROLLBACK)
- [ ] `ai_config_versions` (table shipped in `008`) driven by a service: create draft, validate (schema + provider/key availability), test (dry-run call), publish (atomic swap + archive previous), rollback (clone archived as new draft→publish).
- [ ] Prompts: public + admin system prompts stored as config, versioned, never hardcoded.
- [ ] Configuration History pane: versions, status, author, diff, publish/rollback buttons.
- **Exit criteria:** publish makes the new prompt active for the next request; rollback restores the previous behaviour; history shows both; invalid draft cannot be published.

### Stage 7 — Voice modes & settings
- [ ] Separate `voice_settings` for public vs admin (voice id, speed, language, enabled toggles).
- [ ] Unified `/api/voice/tts` and `/api/voice/stt` with provider abstraction (Gemini, Sarvam, Inworld, Cartesia, ElevenLabs).
- [ ] Text→voice, voice→text, voice→voice flows; no raw audio persistence by default (in-memory only).
- **Exit criteria:** each of the four modes works end-to-end; no audio written to disk; public cannot read admin voice settings.

### Stage 8 — Remaining security & ops
- [ ] Force password change for the seeded `789257` account on first login.
- [ ] Remove `MASTER_ADMIN_CREDENTIALS` reuse from `fallbackData.ts` (fallback auth only if DB is down, and logged).
- [ ] Restrict CORS to `APP_URL`.
- [ ] Trim `/api/database/status` and `/api/ai/status` to non-sensitive fields.
- [ ] Optional SQLite mirror for offline dev (documented, not required for production).
- [ ] Delete/quarantine stale `backend/` + `frontend/` trees.
- **Exit criteria:** security checklist all green; no default secret or passcode in repo.

---

## 5. Shipped in this session (verified)

| Change | Verification |
|---|---|
| `GET/POST/PUT/DELETE /api/admin/ai/credentials*` + `/api/admin/ai/audit` | `401` without token; `200` with token; `403 reauth_required` without password |
| AES-256-GCM vault (`services/ai/credentials.ts`) | DB row starts `v1.…`, plaintext absent, only last-4 suffix stored |
| Master key outside DB | `data/ai-credentials.key` (0600) or `AI_CREDENTIAL_KEY` |
| Masked display | `••••5678` only, never full key |
| Audit log | `ai_audit_logs` rows for add/delete/validate, actor + IP |
| DB keys merged into provider pool | `getProviderKeys()` = env ∪ decrypted DB keys |
| Key rotation on chat path | Gemini/OpenAI-compatible/Cohere routed through `withKeyRotation`; 429/quota rotates |
| "API Keys" pane | Control Center tab with add/validate/rotate/enable/disable/delete + re-auth field + audit list |
| Upload auth + validation | `401` without token; extension/size/PDF magic checks |
| Ephemeral JWT secret | warning logged when `JWT_SECRET` unset; no hardcoded fallback |
| Rate limits on legacy AI/voice | per-IP buckets, bounded map |
| Public chat no longer leaks provider/model | response shape confirmed |

**Migrations:** `008_ai_credentials_audit_config.sql` applied — `ai_provider_credentials`, `ai_audit_logs`, `ai_config_versions` exist in MySQL.

---

## 6. Running the stack

```powershell
# from the project root (C:\...\ssportfoliomine-6bb34-main\ssportfoliomine-6bb34-main)
npm run dev              # backend + Vite via tsx, port 3000
npm run dev:frontend     # Vite only, port 5173
npx tsc --noEmit         # type check
```

Environment (`.env`):

```ini
PORT=3000
NODE_ENV=development
APP_URL=http://localhost:5173
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=********
MYSQL_DATABASE=sagar_portfolio_db
JWT_SECRET=<32+ random chars>     # required in production
AI_CREDENTIAL_KEY=<32-byte base64># required in production; dev falls back to data/ai-credentials.key
GEMINI_API_KEY=...
```

Frontend must be opened at `http://localhost:5173` (Vite binds IPv6).
