# FoxyBot — Discord Bot & Web Dashboard Architecture & AI Instructions

Welcome to the **FoxyBot** repository. This project is a modern, high-performance monorepo managed by `pnpm workspaces`.
Follow these core architectural rules, design patterns, and conventions when generating code, navigating, or assisting with this codebase.

---

## 🏗️ Repository & Workspace Structure

```
discord-bot/
├── apps/
│   ├── api/                  # NestJS 11 backend & Discord bot logic
│   │   ├── prisma/           # Prisma ORM schema & migrations (PostgreSQL)
│   │   └── src/
│   │       ├── main.ts       # Application entrypoint & Swagger setup
│   │       └── modules/
│   │           ├── auth/     # Discord OAuth2 & JWT session management
│   │           ├── debug/    # In-memory ring-buffer logs, exception filter & Discord alerts
│   │           ├── discord/  # Bot core (commands, events, actions, chatbot + tools, music)
│   │           ├── giftcode/ # Unified giftcode notification dispatcher
│   │           ├── giftcode-crawler/ # Web scraper for non-HoYoverse games
│   │           ├── guilds/   # Server management, settings & memory REST endpoints
│   │           ├── meetings/ # Voice meeting tracking & public reports
│   │           ├── michosgc/ # Unified global giftcode scheduler & HoYoverse API poller
│   │           ├── presence/ # Lanyard-compatible public presence REST API
│   │           ├── prisma/   # PrismaService database client
│   │           ├── settings/ # In-memory caching & persistence for settings
│   │           └── xp/       # XP tracking buffer & leaderboard calculations
│   └── web/                  # React 19 + Vite 7 frontend dashboard
│       └── src/
│           ├── components/   # UI components (shadcn/ui, layout, confirm-dialog, debug viewer)
│           ├── hooks/        # Custom React hooks
│           ├── lib/          # Utilities, API client, route definitions
│           ├── pages/        # Dashboard, 8-tab settings studio, global debug, music, reports
│           ├── routes/       # React Router 7 route definitions
│           └── stores/       # Zustand stores (including global confirm.store.ts)
├── packages/
│   └── shared/               # Shared types, interfaces, schemas, and constants
│       └── src/
│           ├── constants/    # chatbot-default.ts, shared defaults
│           └── types/        # settings.types.ts, ai-protocol.types.ts, discord.types.ts, api.types.ts, music.types.ts
├── Dockerfile                # Multi-stage production container build
├── docker-compose.yml        # Production stack (API, Web, pgvector/pg16, Redis)
└── docker-compose.local.yml  # Local dev helper services (pgvector/pg16, Redis)
```

---

## 💡 Core Principles & Architectural Patterns

### 1. Types & Shared Package (`packages/shared`)
- **Single Source of Truth**: All types, interfaces, enums, and constants shared between the backend (`apps/api`) and frontend (`apps/web`) **MUST** reside in `packages/shared/src/types`.
- **Never duplicate types** across `apps/api` and `apps/web`.
- Use the `shared` path mapping (e.g., `import type { GuildSettings, LlmProviderType } from 'shared/src/types/settings.types'`).
- When adding or modifying shared types, ensure `pnpm --filter shared build` compiles successfully.

### 2. Database & Persistence (Prisma + PostgreSQL / `pgvector`)
- Prisma is strictly located inside `apps/api/prisma/schema.prisma`.
- Database engine: **PostgreSQL 16** with `pgvector` (`pgvector/pgvector:pg16` in Docker Compose).
- Guild and Global settings are stored as structured `JSONB` in the `Guild` and `GlobalSetting` models, never as local filesystem files.
- Dedicated relational models are used for:
  - `User`, `GuildMember`, `GuildMemberXp` (XP & Leaderboard history per month/year)
  - `GuildMemory` (per-guild Hybrid RAG long-term memory with `category`, `entityId`, `importance`, `accessCount`, `lastAccessedAt`, and `embedding Float[]`)
  - `MeetingReport` (voice meeting session attendance)
  - `MusicHistory` (playback logs for user recommendations)
  - `GiftcodeCache` (hash-based deduplication) & `GiftcodeCrawlLog` (crawl execution audit history)
  - `PublicPresence`, `OnlinePresenceLog` (presence snapshots)
  - `StalkerSubscription`, `StalkerOptOut` (social activity tracking)
  - `AnimeTrack`, `AnimeEpisodeNotified` (anime broadcast schedules)
  - `ConfessionConfig`, `ConfessionLog` (anonymous confessions)

### 3. Action Pattern (Presentation-Agnostic Business Logic)
To maintain clean separation of concerns and avoid code duplication:
- Core business operations are encapsulated as **Actions** in `apps/api/src/modules/discord/actions/` (e.g. music playback, voice channel operations, member management, giftcode lookups, memory search).
- Every action accepts a normalized `ActionContext` (`guild`, `actor`, `client`, `deps`, `voiceChannel`, `textChannelId`) and returns an `ActionResult<T>` (`{ ok, message, data }`).
- **Slash Commands** (`commands/`) and **AI Chatbot Tools** (`chatbot/tools/`) invoke the exact same action handlers, with AI-specific tools extending `BaseAiTool`.
- Chatbot tool schemas (`ToolSchema`) are co-located with their corresponding actions or `BaseAiTool` classes.

### 4. Settings System: Hybrid In-Memory + PostgreSQL
- High-frequency Discord events require zero-latency configuration access.
- `GuildSettingsService` and `GlobalSettingsService` load settings into in-memory `Map` caches on startup and invalidate/update them on mutations.
- Reads during message handling, voice tracking, and command execution are **synchronous in-memory lookups**.
- Mutations asynchronously persist to PostgreSQL `JSONB` and update the local memory cache.

### 5. XP & Leveling: In-Memory Batch Buffer
- Voice states and message events generate high-frequency XP events.
- `XpBufferService` accumulates XP increments in an in-memory buffer.
- A scheduled cron job flushes all accumulated increments in bulk every 30 seconds using a Prisma `$transaction`, minimizing database contention.
- Role Rank automatically awards non-stacking Discord roles when members cross configured level thresholds.
- Dynamic rank cards and welcome cards are rendered on the backend using `@napi-rs/canvas`.

### 6. AI Chatbot, Hybrid RAG & Tool Execution Architecture
- **Multi-Provider LLM Integration**:
  - Google Gemini (`gemini-flash-lite-latest`, etc.), DeepSeek (`deepseek-chat`), and AgentRouter / OpenRouter (OpenAI-compatible endpoints).
  - Per-guild custom API key, base URL, model, Brave Search API key (`chatbot.braveApiKey` -> `SEARCH_BRAVE_API_KEY`), numeric parameters, and customizable **Persona** (`packages/shared/src/constants/chatbot-default.ts`).
- **Class-Based `BaseAiTool` & 2-Layer 4-Level RBAC**:
  - All AI tools inherit from `BaseAiTool` (`chatbot/tools/base-ai-tool.ts`) and are registered in `AiToolRegistry` (`chatbot/tools/tool-registry.ts`).
  - Per-guild `chatbot.toolPermissions` supports 4 access levels: `off`, `everyone`, `admin`, `role` (replacing legacy `allowedTools`).
  - Enforced at 2 layers: prompt/tool filtering before LLM invocation AND runtime authorization inside `BaseAiTool` using hard-injected `TrustedToolContext`.
  - Includes creative & utility tools: `web_search` (Brave), `read_web_page`, `generate_image` (Pollinations Flux), `draw_svg` (`sharp` SVG->PNG with XSS/SSRF sanitization), `generate_chiptune` (multi-track NES APU WAV synthesizer), `create_file`, `create_zip` (pure TS PKZIP with generated asset bundling), `get_bot_help`, `get_xp_rank`, `get_leaderboard`, and action-backed tools.
- **Sequential Execution Engine & Heavy Task Queue**:
  - `ToolExecutionEngine` runs multi-turn tool calls in a sequential FIFO queue (max 3 rounds by default).
  - `HeavyTaskQueue` (`chatbot/heavy-task.queue.ts`) caps concurrent heavy tools (`isHeavy = true`) to 2 per guild and drives the Quick-Reply / Follow-up UX (sends a localized `⏳` quick reply and auto-deletes it when the final follow-up is sent).
- **Structured I/O, Resilient JSON Repair & Executable `tool_button`**:
  - Unified request/response contract in `packages/shared/src/types/ai-protocol.types.ts` (`AiChatRequestPayload` with `sender`, `attachments`, `replyAttach`, `chatHistory`; `AiChatResponsePayload` with `reply[]`, `files[]`, `actions[]`, `ref[]`, `funcalled[]`, `remember[]`).
  - `ResponseDispatcher` repairs common LLM JSON glitches before rendering and auto-converts `.svg` outputs to PNG.
  - `ai-button.registry.ts` + `interaction-create.event.ts` handle clickable `tool_button` actions with clicker RBAC checks.
- **PostgreSQL Hybrid RAG Memory (`GuildMemory` + `EmbeddingService`)**:
  - `EmbeddingService` computes vector embeddings; `MemoryService.retrieveRagMemories` combines vector similarity, keyword matching, importance, and recency.
  - Backfill endpoint: `POST /guilds/:id/memories/backfill-embeddings`.
- **Vision & English System Prompts**:
  - Automatic image attachment inspection (`readImages`) with `sharp` pre-compression (`compressImages`).
  - System prompts in `apps/api/src/modules/discord/chatbot/prompts/*.md` and `AI_OUTPUT_SCHEMA_INSTRUCTION` are authored in **English** for stronger instruction adherence while instructing the model to reply in the user's language.

### 7. Unified Multi-Game Giftcode Engine
- **Unified Global Scheduler**: A single global cronjob in `michosgc.service.ts` drives both the **HoYoverse API Poller** (`michosgc`: Genshin, HSR, HI3, ZZZ, ToT) and the **Web Scraper Crawler** (`giftcode-crawler`: Wuthering Waves, NTE, Arknights, Endfield, Where Winds Meet).
- **Unified Dispatcher** (`giftcode`): Single notification pipeline per guild. Supports common role ping (`mode: 'common'`) or game-specific role ping (`mode: 'perGame'`).
- **Deduplication & Audit Logs**: `GiftcodeCache` prevents duplicate alerts across restarts; `GiftcodeCrawlLog` stores crawl history exposed via `GET /guilds/:id/giftcode/logs` and `POST /guilds/:id/giftcode/crawl-now`.

### 8. Frontend Architecture (`apps/web`)
- Built with **React 19**, **Vite 7**, and **Tailwind CSS v4**.
- UI component primitives based on **shadcn/ui** and **Radix UI**.
- State management: **Zustand** for local client state (including global confirm/alert dialog store `stores/confirm.store.ts` + `components/shared/confirm-dialog.tsx`), **TanStack Query v5** for server cache & mutations.
- Reorganized **8-tab Settings Studio** (`general`, `welcome`, `xp`, `music`, `coding`, `game`, `ai`, `debug`) with 2-column Welcome DM/Leave preview, 4-subtab progressive-disclosure AI Studio, and legacy route redirects.
- Real-time updates via **Socket.IO client** (used in the interactive Music Web Player).
- Discord OAuth2 session with JWT authentication (`AuthGuard`).

### 9. In-Memory Debug Log System (`modules/debug`)
- `DebugLogService` maintains an in-memory ring buffer (default 500, max 5000 entries) with per-guild and global toggles.
- `DebugExceptionFilter` captures uncaught exceptions into the ring buffer and forwards rate-limited (5s) error alerts to a configured Discord error channel.
- Exposed in the Web Dashboard via per-guild Settings Debug tab and the Global Debug console (`/admin/debug`) with Card / Raw Log views and copy/download `.log` support.

---

## 🚀 Running & Developing the Project

### Development
```bash
# Run both API and Web concurrently
pnpm dev

# Run API with live web build watch
pnpm dev-b

# Run individual workspaces
pnpm dev:api
pnpm dev:web
```

### Database & Prisma
```bash
# Generate Prisma client
pnpm db:generate

# Push schema changes to database
pnpm db:push

# Launch Prisma Studio GUI
pnpm db:studio
```

### Building & Testing
```bash
# Build all workspaces (shared -> api -> web)
pnpm build

# Build shared package only
pnpm --filter shared build

# Run backend unit tests
pnpm --filter api test
```

### API Documentation
- Interactive Swagger UI: `http://localhost:3000/api/docs`

---

## 📋 Coding Conventions & Guidelines

1. **Strict TypeScript**: Never use `any` unless strictly required for third-party Discord RPC payloads where ESLint rules have been explicitly tuned.
2. **Prettier & Formatting**: Keep files formatted according to the project's Prettier configuration.
3. **No Code Edits via Shell Scripts**: Never use bash `cat`, `sed`, or `awk` to overwrite code files. Always use designated IDE editing tools (`replace_file_content`, `multi_replace_file_content`, `write_to_file`).
4. **Preserve Comments**: Maintain documentation integrity, existing docstrings, and comments unless explicitly directed to modify them.
5. **Environment Configuration**: Keep `.env.example` in sync whenever new configuration keys are introduced.
