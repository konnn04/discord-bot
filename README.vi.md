# FoxyBot — Discord Bot & Web Dashboard Quản Trị

<div align="center">
  <p><strong>Bot Discord đa năng, hiện đại kết hợp Web Dashboard thời gian thực, xây dựng với NestJS, React 19, Vite và Prisma (PostgreSQL).</strong></p>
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
    <a href="CLAUDE.md"><strong>Hướng Dẫn Kiến Trúc</strong></a>
  </p>
</div>

---

## 📖 Giới Thiệu Tổng Quan

**FoxyBot** là một hệ sinh thái Discord bot toàn diện được tổ chức theo mô hình **pnpm monorepo**. Dự án kết hợp giữa backend hiệu năng cao sử dụng **NestJS 11** và giao diện quản trị hiện đại, mượt mà bằng **React 19 + Vite 7**.

Kiến trúc bot được thiết kế theo mô hình **Action Pattern** (tách biệt hoàn toàn tầng logic nghiệp vụ khỏi tầng kích hoạt). Nhờ đó, một hành động (như phát nhạc, đổi tên kênh voice, tra cứu giftcode, tìm kiếm ký ức) có thể được gọi linh hoạt từ **Slash Command Discord**, **AI Chatbot Function Calling**, hoặc **REST API của Web Dashboard**.

---

## ✨ Tính Năng Nổi Bật

### 🤖 1. Trợ Lý AI Chatbot, Bộ Nhớ Hybrid RAG & Hệ Thống Công Cụ Sáng Tạo
- **Hỗ trợ đa nền tảng LLM**: Tích hợp sẵn **Google Gemini**, **DeepSeek**, và **AgentRouter / OpenRouter** (hỗ trợ API chuẩn OpenAI) với API key, base URL, model và **tính cách (Persona)** tùy biến theo từng server.
- **Hệ thống Tool Calling chuẩn RBAC 4 cấp (`BaseAiTool`)**: Phân quyền chi tiết cho từng công cụ (`off`, `everyone`, `admin`, `role`) với ngữ cảnh xác thực cứng `TrustedToolContext` và bộ thực thi tuần tự nhiều lượt (`ToolExecutionEngine`).
- **Bộ công cụ AI đa năng**:
  - **Web & Tri thức**: Tìm kiếm web trực tiếp (`web_search` qua Brave Search API), đọc nội dung trang web (`read_web_page`) và tự tra cứu hướng dẫn bot (`get_bot_help`).
  - **Sáng tạo nội dung & Media**: Tạo ảnh AI (`generate_image` qua Pollinations Flux), vẽ đồ họa vector xuất PNG (`draw_svg` bằng `sharp` có lọc XSS/SSRF), tổng hợp nhạc 8-bit NES nhiều track (`generate_chiptune` — `pulse1`, `pulse2`, `triangle`, trống `noise` xuất file WAV), tạo file (`create_file`) và đóng gói nhiều file kèm tài nguyên thành `.zip` (`create_zip`).
  - **Tác vụ Server**: Phát nhạc, tra cứu XP/bảng xếp hạng, tra giftcode, quản lý kênh thoại và kiểm duyệt.
- **Hàng đợi tác vụ nặng & Quick-Reply / Follow-up**: Giới hạn đồng thời tối đa 2 tác vụ nặng/server, tự động phản hồi nhanh `⏳` theo ngôn ngữ người dùng và tự xóa khi tin nhắn kết quả được gửi.
- **Bộ nhớ Hybrid RAG trên PostgreSQL (`GuildMemory` + `pgvector`)**: Tự động trích xuất dữ kiện (`remember`), lưu vector ngữ nghĩa (`EmbeddingService`), truy xuất kết hợp vector + từ khóa + độ quan trọng + độ mới, hỗ trợ nút **Đồng bộ RAG** một chạm trên Dashboard.
- **Giao thức JSON chuẩn hóa & Nút bấm thực thi (`tool_button`)**: Hợp đồng request/response thống nhất (`ai-protocol.types.ts`) kèm đầy đủ ngữ cảnh tin nhắn reply (`replyAttach`), cơ chế tự sửa JSON lỗi và nút bấm Discord (`tool_button`) thực thi công cụ trực tiếp theo quyền người bấm.
- **Thị giác máy tính & System Prompt tiếng Anh**: Tự động nén ảnh đính kèm qua `sharp` để tối ưu token; prompt hệ thống viết bằng tiếng Anh trong `prompts/*.md` giúp AI bám sát luật tốt hơn trong khi vẫn trả lời tự nhiên theo ngôn ngữ của người dùng.

### 🎁 2. Hệ Thống Giftcode Đa Tựa Game Thống Nhất
- **Lịch quét tập trung toàn cục**: Một cronjob duy nhất điều phối đồng thời cả 2 nguồn thu thập:
  - **HoYoverse API** (`michosgc`): Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Honkai Impact 3rd, Tears of Themis.
  - **Web Scraper Crawler** (`giftcode-crawler`): Wuthering Waves, Neverness to Everness (NTE), Arknights, Endfield, Where Winds Meet.
- **Thông báo thông minh**: Tùy chỉnh nhận thông báo theo từng server với 2 chế độ: tag 1 role chung (`common`) hoặc tag role riêng cho từng game (`perGame`).
- **Chống trùng lặp & Nhật ký Crawl (`GiftcodeCrawlLog`)**: Bảng đệm hash (`GiftcodeCache`) loại bỏ thông báo trùng, đồng thời lưu lịch sử cào dữ liệu xem trực tiếp và chạy tay ngay từ Web Dashboard.

### 🎵 3. Âm Nhạc Chất Lượng Cao & Phòng Thoại
- **Phát nhạc đa nền tảng**: Tìm kiếm và phát trực tiếp từ Spotify (mặc định, tự động fallback YouTube) và YouTube qua music server tự host; hỗ trợ bật/tắt theo server, chọn nguồn ưu tiên và tùy chọn `0` phút để bot không tự rời kênh.
- **Điều khiển toàn diện**: Phát, tạm dừng, tiếp tục, bỏ qua bài, xem danh sách chờ, lặp bài, xáo trộn, chỉnh âm lượng và xóa bài khỏi hàng đợi.
- **Lời bài hát đồng bộ & Gợi ý nhạc**: Tìm lời bài hát thời gian thực qua [LRCLIB](https://lrclib.net/) và đề xuất nhạc dựa trên lịch sử nghe của người dùng.
- **Giọng đọc Text-to-Speech (TTS)**: Phát giọng nói tiếng Việt và đa ngôn ngữ tự nhiên trong kênh đàm thoại bằng `edge-tts-universal`.
- **Trình phát nhạc Web trực quan**: Giao diện Web Player thời gian thực trên Dashboard, đồng bộ 2 chiều với Discord qua **Socket.IO**.

### 📊 4. Hệ Thống Cày Cấp (XP) & Role Rank Tự Động
- **Bộ đệm gom nhóm RAM (`XpBufferService`)**: Gom điểm XP chat/voice kèm chống spam cooldown (tối thiểu 60 giây) và xả vào PostgreSQL bằng Prisma `$transaction` mỗi 30 giây.
- **Thông báo lên cấp linh hoạt & Role Rank**: Hỗ trợ 3 chế độ thông báo lên cấp (`off`, `channel`, `dm`) và tự động cấp Role Discord không cộng dồn theo mốc Level (tích hợp gọn trong tab XP).
- **Thẻ Canvas chuyên nghiệp**: Tạo ảnh thẻ Rank Card và thẻ Chào mừng (Welcome Card) ngay trên backend bằng `@napi-rs/canvas`.

### 🖥️ 5. Web Dashboard Thời Gian Thực (`apps/web`)
- Xây dựng với **React 19**, **Vite 7**, **Tailwind CSS v4**, và **shadcn/ui**.
- **Đăng nhập Discord OAuth2**: Quản lý phiên an toàn với JWT.
- **Tổng quan Server, Thành viên & Hộp thoại xác nhận toàn cục**: Biểu đồ online thời gian thực, thao tác quản trị thành viên (Kick, Timeout, Gỡ Timeout) có hộp thoại nhập lý do, chọn thời lượng và thông báo toast.
- **Studio Cài Đặt 8 Tab Khoa Học** (`Chung`, `Chào mừng`, `XP`, `Âm nhạc`, `Coding`, `Game`, `AI`, `Debug`):
  - **Welcome & Leave Designer**: Bố cục 2 cột vừa chỉnh vừa xem trước trực tiếp thẻ Canvas, tin nhắn Welcome DM, Leave và Embed.
  - **AI Studio 4 Tab Con**: Kết nối & Model (kèm tùy chọn Brave Search API key), Tính cách & Tham số, Công cụ phân quyền 5 nhóm và quản lý Ký ức RAG kèm nút Đồng bộ RAG.
  - **Trung tâm Game & Giftcode**: Chọn game, gán role ping, xem nhật ký `GiftcodeCrawlLog` và nút chạy quét ngay.
  - **Hệ thống Debug Log trên RAM**: Tab Debug cho từng server và trang Global Debug (`/admin/debug`) với chế độ xem Thẻ / Raw Log, copy/tải file `.log` và tự động bắn cảnh báo lỗi về kênh Discord (có giới hạn tần suất).

### 📅 6. Điểm Danh Buổi Họp & Báo Cáo Công Khai
- Ghi nhận thời gian ra/vào voice của từng thành viên trong buổi họp.
- Tạo đường dẫn báo cáo web công khai đẹp mắt tại `/meetings/:id`.

### 🌐 7. Social, Hiện Diện & Tiện Ích Lập Trình Viên
- **Public Presence API**: API chuẩn tương thích Lanyard giúp bạn nhúng trạng thái Discord, bài hát Spotify đang nghe lên Portfolio cá nhân.
- **Theo dõi hoạt động (Stalker)**: Đăng ký nhận thông báo khi bạn bè online, vào voice, chơi game (kèm lệnh `/optout` bảo vệ quyền riêng tư).
- **LeetCode & Lịch chiếu Anime**: Tự động thông báo câu hỏi LeetCode hàng ngày, lịch thi đấu contest và thông báo tập anime mới qua tin nhắn riêng (DM).
- **Lời thú tội ẩn danh (Confession)**: Nhắn tin ẩn danh vào kênh chung kèm nhật ký đối soát cho quản trị viên ngăn chặn hành vi quấy rối.

---

## 📁 Cấu Trúc Thư Mục Monorepo

```
discord-bot/
├── apps/
│   ├── api/                      # Backend NestJS 11 & Discord bot
│   │   ├── prisma/               # Schema PostgreSQL & Prisma client
│   │   └── src/
│   │       ├── main.ts           # Khởi động ứng dụng & tài liệu Swagger
│   │       └── modules/
│   │           ├── auth/         # Xác thực Discord OAuth2 & JWT
│   │           ├── debug/        # Ring-buffer Debug Log trên RAM & cảnh báo kênh Discord
│   │           ├── discord/      # Trọng tâm bot: actions, chatbot (+ tools/RAG), commands, events, music
│   │           ├── giftcode/     # Dịch vụ thông báo giftcode tập trung
│   │           ├── giftcode-crawler/ # Crawler cào giftcode cho game ngoài HoYoverse
│   │           ├── guilds/       # REST API quản lý server, cài đặt & ký ức RAG
│   │           ├── meetings/     # Theo dõi buổi họp voice & xuất báo cáo
│   │           ├── michosgc/     # Lịch quét giftcode tập trung toàn cục & HoYoverse poller
│   │           ├── presence/     # Public Presence API hiển thị lên portfolio
│   │           ├── prisma/       # Prisma database service
│   │           ├── settings/     # Hệ thống cài đặt bộ nhớ đệm In-Memory
│   │           └── xp/           # Buffer gom nhóm XP & tính toán bảng xếp hạng
│   └── web/                      # Giao diện Web Dashboard React 19 + Vite 7
│       └── src/
│           ├── components/       # shadcn/ui components, confirm dialog, debug log viewer
│           ├── hooks/            # Hooks tải dữ liệu & kết nối socket
│           ├── pages/            # Trang quản trị, 8 tab cài đặt, global debug, web music, báo cáo
│           ├── routes/           # Định nghĩa router React Router 7
│           └── stores/           # Zustand stores (gồm global confirm store)
├── packages/
│   └── shared/                   # Kiểu dữ liệu, schema cài đặt và hằng số dùng chung
│       └── src/
│           ├── constants/        # chatbot-default.ts & cấu hình mặc định dùng chung
│           └── types/            # settings.types.ts, ai-protocol.types.ts, discord.types.ts, music.types.ts
├── Dockerfile                    # File build container Docker production
├── docker-compose.yml            # Khởi chạy toàn bộ hệ thống (API, Web, pgvector/pg16, Redis)
└── .env.example                  # File mẫu biến môi trường
```

---

## 🚀 Hướng Dẫn Cài Đặt & Khởi Chạy

### Yêu cầu hệ thống
- **Node.js**: `v20.0.0` trở lên
- **pnpm**: `v10.0.0` trở lên
- **PostgreSQL**: `v16` trở lên (hỗ trợ `pgvector`; đã cấu hình sẵn `pgvector/pgvector:pg16` trong Docker Compose)
- **Discord Bot Token**: Tạo ứng dụng tại [Discord Developer Portal](https://discord.com/developers/applications) và bật đủ 3 Privileged Gateway Intents (Message Content, Server Members, Presence).

### 1. Clone mã nguồn và cài đặt dependencies
```bash
git clone https://github.com/yourusername/discord-bot.git
cd discord-bot
pnpm install
```

### 2. Thiết lập biến môi trường
Sao chép `.env.example` thành `.env` tại thư mục gốc:
```bash
cp .env.example .env
```
Điền các giá trị quan trọng:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/discord_bot?schema=public"
DISCORD_TOKEN="your_discord_bot_token"
DISCORD_CLIENT_ID="your_discord_client_id"
DISCORD_CLIENT_SECRET="your_discord_client_secret"
JWT_SECRET="your_random_jwt_secret"
GEMINI_API_KEY="your_gemini_api_key"
SEARCH_BRAVE_API_KEY="" # Tùy chọn — bật công cụ `web_search` cho AI (có thể cấu hình riêng từng server)
```

### 3. Đồng bộ cơ sở dữ liệu
```bash
pnpm db:generate
pnpm db:push
```

### 4. Khởi chạy ứng dụng
```bash
# Chạy đồng thời cả API và Web Dashboard ở chế độ dev
pnpm dev

# Hoặc khởi chạy riêng lẻ:
pnpm dev:api   # Chạy NestJS API & Discord Bot tại http://localhost:3000
pnpm dev:web   # Chạy Web Dashboard tại http://localhost:5173
```

- **Tài liệu Swagger API**: Truy cập tại `http://localhost:3000/api/docs`
- **Web Dashboard**: Truy cập tại `http://localhost:5173`

---

## 🐳 Triển Khai Với Docker

Khởi chạy trọn bộ dịch vụ (Backend, Frontend, PostgreSQL, Redis) với một câu lệnh:
```bash
docker-compose up -d --build
```

---

## 🎮 Tổng Hợp Lệnh Slash Commands

| Chuyên mục | Các lệnh chính | Mô tả |
|---|---|---|
| **Chung (Common)** | `/help`, `/ping`, `/avatar`, `/userinfo`, `/guildinfo`, `/qr`, `/remind` | Lệnh tiện ích, hẹn giờ, tạo QR, xem thông tin |
| **Giftcode** | `/giftcode`, `/giftcode_other` | Tra cứu giftcode game HoYoverse và các game cào tự động |
| **Âm nhạc (Music)** | `/play`, `/pause`, `/skip`, `/stop`, `/queue`, `/np`, `/lyrics`, `/recommend` | Hệ thống nghe nhạc hoàn chỉnh từ YouTube & Spotify |
| **Giọng nói (TTS)** | `/speak`, `/stop-speak` | Đọc văn bản trong kênh thoại bằng giọng AI tự nhiên |
| **Cày cấp (XP)** | `/rank`, `/leaderboard` | Xem thẻ cấp độ cá nhân dạng ảnh Canvas và bảng xếp hạng |
| **Cảm xúc (Emote)**| `/e_hug`, `/e_pat`, `/e_kiss`, `/e_slap`, `/e_punch`, `/e_cry` | Gửi ảnh động anime tương tác qua nekos.best |
| **Cuộc họp (Meeting)**| `/start-tracking`, `/end-tracking` | Bắt đầu/kết thúc điểm danh buổi họp voice và xuất link web |
| **Cài đặt (Settings)**| `/welcome_setting`, `/setting_rolerank`, `/setting_voicetag`,... | Cấu hình các tính năng trực tiếp trong Discord |
| **Ẩn danh (Confession)**| `/confess`, `/config_confession`, `/confession_logs` | Gửi tâm sự ẩn danh kèm nhật ký kiểm duyệt |
| **Theo dõi (Stalk)** | `/stalk`, `/my_stalk`, `/optout` | Đăng ký theo dõi trạng thái bạn bè kèm lệnh từ chối |
| **Hiện diện (Presence)**| `/my_presence`, `/my_github`, `/my_leetcode` | Cấu hình trạng thái public hiển thị lên portfolio cá nhân |

---

## 📜 Nguồn & Thư Viện Tham Khảo

- [discord.js](https://discord.js.org/) & [@discordjs/voice](https://github.com/discordjs/voice) — Kết nối Discord Gateway & Voice streaming
- [Google Gemini](https://ai.google.dev/) / [DeepSeek](https://deepseek.com/) / [OpenRouter](https://openrouter.ai/) — Các mô hình AI LLM
- [Brave Search API](https://brave.com/search/api/) — Tìm kiếm web trực tiếp cho công cụ `web_search` của AI
- [Pollinations.ai](https://pollinations.ai/) — Tạo ảnh AI đa nhà cung cấp (`generate_image`)
- [nekos.best](https://nekos.best/) — API hình ảnh & GIF anime
- [hoyo-codes](https://docs.hb.seria.moe/) bởi Seria — API giftcode game HoYoverse
- [LRCLIB](https://lrclib.net/) — Dữ liệu lời bài hát đồng bộ
- [Edge TTS](https://github.com/rany2/edge-tts) — Chuyển đổi văn bản thành giọng nói

---

## 📄 Giấy Phép

Dự án được phát hành theo giấy phép **MIT License** — xem chi tiết tại file [LICENSE](LICENSE).
