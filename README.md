# FoxyBot — Discord Bot & Web Dashboard

<div align="center">
  <p><strong>A feature-rich, modular Discord bot and real-time Web Dashboard built with NestJS, React 19, Vite, and Prisma (PostgreSQL).</strong></p>
  <p>
    <a href="https://nestjs.com/"><img src="https://img.shields.io/badge/NestJS-11.x-E0234E?logo=nestjs&logoColor=white" alt="NestJS" /></a>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19.x-61DAFB?logo=react&logoColor=black" alt="React" /></a>
    <a href="https://vitejs.dev/"><img src="https://img.shields.io/badge/Vite-7.x-646CFF?logo=vite&logoColor=white" alt="Vite" /></a>
    <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/TailwindCSS-v4.x-38B2AC?logo=tailwind-css&logoColor=white" alt="TailwindCSS" /></a>
    <a href="https://www.prisma.io/"><img src="https://img.shields.io/badge/Prisma-7.x-2D3748?logo=prisma&logoColor=white" alt="Prisma" /></a>
    <a href="https://discord.js.org/"><img src="https://img.shields.io/badge/discord.js-14.x-5865F2?logo=discord&logoColor=white" alt="Discord.js" /></a>
    <a href="https://pnpm.io/"><img src="https://img.shields.io/badge/pnpm-workspaces-F69220?logo=pnpm&logoColor=white" alt="pnpm" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License" /></a>
  </p>
  <p>
    <a href="README.md"><strong>English</strong></a> •
    <a href="README.vi.md"><strong>Tiếng Việt</strong></a> •
    <a href="PROJECT_PROMPT.md"><strong>Project Prompt</strong></a> •
    <a href="CLAUDE.md"><strong>Architecture Guide</strong></a>
  </p>
</div>

---

## 📖 Overview

**FoxyBot** is an enterprise-grade Discord bot ecosystem organized as a clean **pnpm monorepo**. It pairs a high-throughput **NestJS 11** backend with an intuitive **React 19 + Vite 7** administrative dashboard. 

The bot is designed around a presentation-agnostic **Action Pattern**, allowing business logic (music playback, server moderation, giftcode lookups, memory search) to be executed interchangeably by **Discord Slash Commands**, **AI Chatbot Function Calls**, or the **Web Dashboard REST API**.

---

## ✨ Key Features

### 🤖 1. AI Chatbot, Hybrid RAG Memory & Creative Tool Engine
- **Multi-Provider LLM Integration**: Connects to **Google Gemini**, **DeepSeek**, and **AgentRouter / OpenRouter** (OpenAI-compatible models) with per-guild custom API keys, base URLs, models, and customizable **Persona**.
- **Class-Based 4-Level RBAC Tool Engine (`BaseAiTool`)**: Granular per-guild tool permissions (`off`, `everyone`, `admin`, `role`) enforced via hard-injected `TrustedToolContext` and a sequential FIFO multi-turn execution engine (`ToolExecutionEngine`).
- **Rich AI Tool Suite**:
  - **Web & Knowledge**: Live web search (`web_search` via Brave Search API), web page reader (`read_web_page`), and bot self-documentation (`get_bot_help`).
  - **Creative & Media Generation**: AI image generation (`generate_image` via Pollinations Flux), vector-to-PNG drawing (`draw_svg` via `sharp` with XSS/SSRF sanitization), multi-track 8-bit NES chiptune synthesizer (`generate_chiptune` — `pulse1`, `pulse2`, `triangle`, `noise` drums exported as WAV), single-file export (`create_file`), and multi-file ZIP bundler (`create_zip` with generated asset bundling).
  - **Server Actions**: Music playback, XP/leaderboard lookup, giftcode lookup, voice channel management, and moderation.
- **Per-Guild Heavy Task Queue & Quick-Reply/Follow-up**: Rate-limited heavy-task queue (max 2 concurrent per guild) that sends an immediate localized `⏳` quick reply and automatically deletes it once the final follow-up is delivered.
- **PostgreSQL Hybrid RAG Memory (`GuildMemory` + `pgvector`)**: Extracts facts during conversations (`remember`), stores semantic embeddings (`EmbeddingService`), retrieves memories via hybrid vector + keyword + importance + recency scoring, and supports one-click RAG backfill from the Dashboard.
- **Structured JSON I/O & Executable `tool_button`**: Unified request/response schema (`ai-protocol.types.ts`) with full reply context (`replyAttach`), resilient JSON repair, and clickable Discord buttons (`tool_button`) that trigger authorized tools on click.
- **Vision & English System Prompts**: Automatic image attachment inspection with `sharp` pre-compression and modular English system prompts (`prompts/*.md`) that respond naturally in the user's language.

### 🎁 2. Unified Multi-Game Giftcode Engine
- **Unified Global Scheduler**: A single cron pipeline drives both retrieval engines:
  - **HoYoverse API** (`michosgc`): Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Honkai Impact 3rd, Tears of Themis.
  - **Web Scraper Crawler** (`giftcode-crawler`): Wuthering Waves, Neverness to Everness (NTE), Arknights, Endfield, Where Winds Meet.
- **Smart Role Notifications**: Configure notifications per guild with either a shared role tag (`common`) or dedicated role tags per game (`perGame`).
- **Deduplication & Crawl Audit Logs**: Hash-based cache (`GiftcodeCache`) eliminates duplicate pings, while `GiftcodeCrawlLog` records crawl history viewable and triggerable on demand from the Web Dashboard.

### 🎵 3. High-Fidelity Music & Voice Streaming
- **Multi-Source Playback**: Streams from Spotify (default, with YouTube fallback) and YouTube through a self-hosted custom music server, with per-guild enable/disable gate, preferred API selection, and `0`-minute never-auto-leave support.
- **Full Playback Controls**: Play, pause, resume, skip, queue reordering, loop modes, volume adjustments, and song removal.
- **Synced Lyrics & Recommendations**: Real-time lyrics fetching powered by [LRCLIB](https://lrclib.net/) and smart music recommendations based on listening history.
- **Text-to-Speech (TTS)**: Natural voice synthesis in voice channels powered by `edge-tts-universal`.
- **Interactive Web Player**: Real-time music controller on the Web Dashboard synchronized via **Socket.IO**.

### 📊 4. Leveling (XP) & Role Rank System
- **In-Memory Batching (`XpBufferService`)**: Accumulates voice and text XP in memory with configurable anti-spam cooldowns (min 60s), flushing to PostgreSQL via `$transaction` every 30 seconds for peak database performance.
- **Flexible Level-Up Alerts & Role Rank**: Supports 3 level-up notification modes (`off`, `channel`, `dm`) and automatically assigns non-stacking Discord roles at configured level milestones (unified in the XP settings tab).
- **Canvas Visuals**: High-performance backend image rendering for Rank Cards and Welcome Cards using `@napi-rs/canvas`.

### 🖥️ 5. Real-Time Web Dashboard (`apps/web`)
- Built with **React 19**, **Vite 7**, **Tailwind CSS v4**, and **shadcn/ui**.
- **Discord OAuth2 Authentication**: Secure JWT-based session management.
- **Server Overview, Members & Global Confirm Dialogs**: Real-time analytics, online member graphs, and safe member moderation (Kick, Timeout, Remove Timeout) with reason inputs, duration pickers, and toast feedback.
- **Reorganized 8-Tab Settings Studio** (`General`, `Welcome`, `XP`, `Music`, `Coding`, `Game`, `AI`, `Debug`):
  - **Welcome & Leave Designer**: 2-column editor with live preview for Welcome Cards, Welcome DM, Leave messages, and Embed builders.
  - **4-Subtab AI Studio**: Connection & Model (including optional Brave Search API key), Persona & Parameters, 5-group RBAC Tool Permissions, and RAG Memory Manager with one-click embedding backfill.
  - **Game & Giftcode Hub**: Enable individual games, map ping roles, inspect `GiftcodeCrawlLog`, and trigger manual crawls.
  - **In-Memory Debug Log Console**: Per-guild Debug tab and Global Debug console (`/admin/debug`) with Card / Raw Log views, copy/download `.log`, and rate-limited Discord error channel alerts.

### 📅 6. Meetings Tracking & Public Reports
- Track attendance for voice meetings with join/leave timelines.
- Generates beautiful public web reports accessible at `/meetings/:id`.

### 🌐 7. Social, Presence & Developer Tools
- **Public Presence API**: A Lanyard-compatible REST API allowing users to display their live Discord status, Spotify tracks, and activity on personal portfolio sites.
- **Stalker Activity Tracker**: Subscribe to member events (online, voice, games, messages) with complete privacy opt-out (`/optout`).
- **LeetCode & Anime Trackers**: Daily LeetCode challenges, contest reminders, and anime broadcast schedules with DM alerts.
- **Anonymous Confessions**: Safe confession channels with admin audit logs (`ConfessionLog`) for abuse prevention.

---

## 📁 Repository Structure

```
discord-bot/
├── apps/
│   ├── api/                      # NestJS 11 backend & Discord bot
│   │   ├── prisma/               # PostgreSQL schema & Prisma client
│   │   └── src/
│   │       ├── main.ts           # Server bootstrap & Swagger documentation
│   │       └── modules/
│   │           ├── auth/         # Discord OAuth2 & JWT authentication
│   │           ├── debug/        # In-memory ring-buffer logs & Discord error alerts
│   │           ├── discord/      # Bot core: actions, chatbot (+ tools/RAG), commands, events, music
│   │           ├── giftcode/     # Unified giftcode notification service
│   │           ├── giftcode-crawler/ # Scraper for non-HoYoverse games
│   │           ├── guilds/       # Guild REST API, settings & memory endpoints
│   │           ├── meetings/     # Voice meeting session tracking & report API
│   │           ├── michosgc/     # Unified global giftcode scheduler & HoYoverse poller
│   │           ├── presence/     # Lanyard-compatible public presence API
│   │           ├── prisma/       # Prisma database service
│   │           ├── settings/     # In-memory cached settings manager
│   │           └── xp/           # XP batching buffer & leaderboard calculator
│   └── web/                      # React 19 + Vite 7 admin dashboard
│       └── src/
│           ├── components/       # shadcn/ui components, confirm dialog, debug log viewer
│           ├── hooks/            # Data-fetching & state hooks
│           ├── pages/            # Admin, 8-tab settings, global debug, music player, reports
│           ├── routes/           # React Router 7 route definitions
│           └── stores/           # Zustand stores (including global confirm store)
├── packages/
│   └── shared/                   # Shared TypeScript types, schemas & constants
│       └── src/
│           ├── constants/        # chatbot-default.ts & shared defaults
│           └── types/            # settings.types.ts, ai-protocol.types.ts, discord.types.ts, music.types.ts
├── Dockerfile                    # Multi-stage production container build
├── docker-compose.yml            # Full production stack (API, Web, pgvector/pg16, Redis)
└── .env.example                  # Environment configuration template
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js**: `v20.0.0` or higher
- **pnpm**: `v10.0.0` or higher
- **PostgreSQL**: `v16` or higher (with `pgvector` support; `pgvector/pgvector:pg16` is preconfigured in Docker Compose)
- **Discord Bot Token**: Create an application at the [Discord Developer Portal](https://discord.com/developers/applications) with all Privileged Intents enabled (Message Content, Server Members, Presence).

### 1. Clone and Install Dependencies
```bash
git clone https://github.com/yourusername/discord-bot.git
cd discord-bot
pnpm install
```

### 2. Environment Configuration
Copy `.env.example` to `.env` in the repository root:
```bash
cp .env.example .env
```
Fill in the essential variables:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/discord_bot?schema=public"
DISCORD_TOKEN="your_discord_bot_token"
DISCORD_CLIENT_ID="your_discord_client_id"
DISCORD_CLIENT_SECRET="your_discord_client_secret"
JWT_SECRET="your_random_jwt_secret"
GEMINI_API_KEY="your_gemini_api_key"
SEARCH_BRAVE_API_KEY="" # Optional — enables AI `web_search` tool (can also be set per guild)
```

### 3. Initialize the Database
```bash
pnpm db:generate
pnpm db:push
```

### 4. Run the Project
```bash
# Start both Backend and Web Dashboard concurrently in dev mode
pnpm dev

# Or start individually:
pnpm dev:api   # Starts NestJS API & Discord Bot on http://localhost:3000
pnpm dev:web   # Starts Vite Dashboard on http://localhost:5173
```

- **Interactive Swagger Documentation**: Available at `http://localhost:3000/api/docs`
- **Web Dashboard**: Available at `http://localhost:5173`

---

## 🐳 Running with Docker

Deploy the complete stack (Backend, Frontend, PostgreSQL, Redis) with a single command:
```bash
docker-compose up -d --build
```

---

## 🎮 Slash Commands Overview

| Category | Key Commands | Description |
|---|---|---|
| **Common** | `/help`, `/ping`, `/avatar`, `/userinfo`, `/guildinfo`, `/qr`, `/remind` | Utility commands & server information |
| **Giftcode** | `/giftcode`, `/giftcode_other` | Tra cứu giftcode game HoYoverse & game khác |
| **Music** | `/play`, `/pause`, `/skip`, `/stop`, `/queue`, `/np`, `/lyrics`, `/recommend` | Full-featured music streaming |
| **TTS** | `/speak`, `/stop-speak` | Text-to-speech voice synthesis in voice channels |
| **XP & Leveling**| `/rank`, `/leaderboard` | View member card rank and guild leaderboards |
| **Emote** | `/e_hug`, `/e_pat`, `/e_kiss`, `/e_slap`, `/e_punch`, `/e_cry` | Anime reaction GIFs via nekos.best |
| **Meeting** | `/start-tracking`, `/end-tracking` | Record voice meetings and generate web reports |
| **Settings** | `/welcome_setting`, `/setting_rolerank`, `/setting_voicetag`, etc. | Per-guild configuration management |
| **Confession** | `/confess`, `/config_confession`, `/confession_logs` | Anonymous confession system with moderation |
| **Stalk** | `/stalk`, `/my_stalk`, `/optout` | User activity notifications with privacy controls |
| **Presence** | `/my_presence`, `/my_github`, `/my_leetcode` | Public portfolio presence settings |

---

## 📜 Credits & Third-Party APIs

- [discord.js](https://discord.js.org/) & [@discordjs/voice](https://github.com/discordjs/voice) — Discord API & voice streaming
- [Google Gemini API](https://ai.google.dev/) / [DeepSeek](https://deepseek.com/) / [OpenRouter](https://openrouter.ai/) — AI Chatbot LLMs
- [Brave Search API](https://brave.com/search/api/) — Live web search for the AI `web_search` tool
- [Pollinations.ai](https://pollinations.ai/) — Provider-agnostic AI image generation (`generate_image`)
- [nekos.best](https://nekos.best/) — Anime-style reaction media
- [hoyo-codes](https://docs.hb.seria.moe/) by Seria — HoYoverse giftcode API
- [LRCLIB](https://lrclib.net/) — Synchronized lyrics database
- [Edge TTS](https://github.com/rany2/edge-tts) — High-quality text-to-speech audio

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
