# FICE Web

Website for the **FICE student council** — public information about the
council's activity (departments, events, fundraisers, partners) plus forms to
**apply as a partner** or **join the council**. All visual content is managed by
admins through a **Telegram Mini App**, backed by a NestJS API.

| Layer | Technology |
|-------|-----------|
| **Public site** (`client/web`) | Next.js |
| **Admin panel** (`client/admin`) | Next.js + Telegram Mini App SDK |
| **API + bot** (`server`) | NestJS, grammY |
| **Database** | PostgreSQL |
| **ORM** | Prisma |
| **Language** | TypeScript |

---

## Table of Contents

- [Architecture](#architecture)
- [Quick Start (Docker)](#quick-start-docker)
- [Local Development](#local-development)
  - [Server](#server)
  - [Public web client](#public-web-client)
  - [Admin Telegram Mini App](#admin-telegram-mini-app)
- [Environment Variables](#environment-variables)
- [Production Deploy](#production-deploy)
- [API Overview](#api-overview)
- [Database & Prisma](#database--prisma)
- [Project Structure](#project-structure)
- [Links](#links)

---

## Architecture

```
                 ┌──────────────┐         ┌──────────────┐
   public users  │  web (3002)  │         │ admin (3000) │  council admins
                 │  Next.js     │         │ Telegram MA  │
                 └──────┬───────┘         └──────┬───────┘
                        │  GET (public)          │  GET + write (x-telegram-init-data)
                        ▼                        ▼
                     ┌───────────────────────────────┐
                     │        server (3001)          │
                     │   NestJS REST API + bot       │
                     └───────────────┬───────────────┘
                                     │ Prisma
                                     ▼
                          ┌────────────────────┐
                          │  PostgreSQL (5433) │
                          └────────────────────┘
```

- **Ingress:** in production a Caddy container (compose profile `prod`) is the
  only thing published to the internet (ports 80/443, automatic HTTPS). It
  routes `/admin*` to the admin container (served under the Next.js basePath
  `/admin`) and everything else to the public site. Postgres, the API and both
  Next.js servers listen on `127.0.0.1` only.
- **Reads are public**, so the website can render content without auth.
- **Writes are admin-only**: the admin panel runs as a Telegram Mini App and
  sends the signed `initData` in the `x-telegram-init-data` header. The API
  verifies the signature **and** that the user is a member of the admin Telegram
  group (`ADMIN_GROUP_CHAT_ID`) — so only people in that group can change content.
  `GET /auth/me` tells the frontend who the caller is and whether they are an admin.

---

## Quick Start (Docker)

Create a root `.env` with at least the database password (see
[`.env.example`](.env.example)). If you already have a local `fice_pg_data`
volume from before this variable existed, its password is `postgres`:

```bash
echo POSTGRES_PASSWORD=postgres > .env
```

Then bring up the **entire stack** (database, API with migrations, both
frontends) with one command:

```bash
docker compose up --build
```

| Service | URL |
|---------|-----|
| Public web | http://localhost:3002 |
| Admin panel | http://localhost:3000/admin |
| API | http://localhost:3001 |
| API docs (Scalar) | http://localhost:3001/api/docs |
| PostgreSQL | localhost:5433 |

All ports are bound to `127.0.0.1`. Database migrations are applied before the
new API starts (see [Migrations on deploy](#migrations-on-deploy)), so the schema
is always in sync. The
Telegram bots are optional locally: without their tokens they are skipped. Use
separate dev bots; never run a laptop stack with the production tokens.

> **Testing writes locally?** Admin endpoints require Telegram auth by default.
> To open them up for development, start with `AUTH_DISABLED=true`:
> ```bash
> AUTH_DISABLED=true docker compose up --build
> ```

Stop everything (data is kept in a named volume):

```bash
docker compose down
```

---

## Local Development

You can run only the database in Docker and everything else on your host.

Start just PostgreSQL:

```bash
docker compose up -d postgres
```

### Server

```bash
cd server
cp .env.example .env      # then edit if needed
npm install
npx prisma migrate dev    # apply migrations + generate the client
npm run start:dev         # watch mode on http://localhost:3001
```

Interactive API reference: http://localhost:3001/api/docs

### Public web client

```bash
cd client/web
npm install
npm run dev               # http://localhost:3000
```

### Admin Telegram Mini App

The admin panel must be served over HTTPS for Telegram, so use an **ngrok**
tunnel in development.

```bash
cd client/admin
npm install
ngrok http 3000           # in a separate terminal; copy the https URL
npm run dev               # http://localhost:3000/admin
```

The admin is served under the basePath `/admin`, so point the bot at
`https://<tunnel-host>/admin` via `MINI_APP_URL` (in `server/.env`, or the root
`.env` when the server runs in Docker) and add the tunnel host to `NGROK_HOST`
(read by `client/admin/next.config.ts` as `allowedDevOrigins`). Send `/start`
to your bot — it replies with a button that opens the admin panel.

---

## Environment Variables

With Docker, every variable comes from the root `.env`; the full annotated list
is in [`.env.example`](.env.example). When the API runs on the host it reads
`server/.env` instead (see [`server/.env.example`](server/.env.example)).

"Prod" means the server refuses to start without the variable when
`APP_ENV=production`.

| Variable | Required | Production value / description |
|----------|----------|-------------|
| `POSTGRES_PASSWORD` | always | Superuser password; compose builds `DATABASE_URL` from it. Applied only when the volume is first created |
| `APP_ENV` | prod | `production`: startup checks, no `AUTH_DISABLED`, no `/api/docs`, seed blocked |
| `COMPOSE_PROFILES` | prod | `prod` (adds the Caddy ingress) |
| `TELEGRAM_BOT_TOKEN` | prod | Admin bot token from [@BotFather](https://t.me/BotFather) |
| `USER_BOT_TOKEN` | prod | Student bot token; must differ from `TELEGRAM_BOT_TOKEN` |
| `USER_BOT_USERNAME` | prod | Student bot username without `@`; also baked into the web image |
| `ADMIN_GROUP_CHAT_ID` | prod | Numeric id of the admin group; the admin bot must be a member |
| `MINI_APP_URL` | prod | `https://fice-sc.kpi.ua/admin` |
| `USER_MINI_APP_URL` | prod | `https://fice-sc.kpi.ua/app` |
| `PUBLIC_WEB_URL` | prod | `https://fice-sc.kpi.ua` |
| `CORS_ORIGIN` | prod | `https://fice-sc.kpi.ua` |
| `USER_MINI_APP_NAME` | no (`app`) | Short name of the student Mini App in @BotFather |
| `INTERVIEW_BOT_TOKEN` | no | Interview booking bot (a third bot); opens `${PUBLIC_WEB_URL}/interview` |
| `MERCH_BOT_TOKEN` | no | Merch shop bot (a fourth bot); opens `${PUBLIC_WEB_URL}/merch-app`. Setting it takes the bot over at once |
| `MERCH_OWNER_IDS` | no | Ids allowed to run `/bind_admin_chat`, comma-separated; empty means nobody |
| `GOOGLE_MERCH_SPREADSHEET_ID` | no | Spreadsheet mirrored with merch orders; share it with the service account |
| `GOOGLE_SHARI_SPREADSHEET_ID` | no | Spreadsheet with teacher names and personal shari links (first tab, every 30 s); keep it private, share it with the service account |
| `GOOGLE_BONUS_SPREADSHEET_ID` | no | Spreadsheet the additional points applications are mirrored to (first tab, every 30 s); share it with the service account as an editor |
| `TELEGRAM_CHANNEL_ID` | no | Channel for announcements (bot must be admin) |
| `PARTNERSHIP_CHAT_ID` | no | Chat for partner applications (`chatId/threadId` for a topic) |
| `MEDIA_POST_CHAT_ID` | no | Media chat topic (`chatId/threadId`) for `/post`, `/site`, `/queue`; see [Публікації](#публікації) |
| `PARTNERSHIP_HEAD_TG`, `COUNCIL_HEAD_TG` | no | Usernames pinged on partner applications |
| `AUTH_DISABLED` | no (`false`) | `true` bypasses admin auth — **dev only**, refused in production |
| `DATABASE_URL`, `PORT`, `UPLOAD_DIR` | host only | Set by compose in Docker; needed in `server/.env` on the host |
| `ALLOW_DESTRUCTIVE_SEED` | no | `1` lets `npm run db:seed` wipe a dev database |

## Production Deploy

On the VM, fill the root `.env` with the production values above
(`APP_ENV=production`, `COMPOSE_PROFILES=prod`, a strong `POSTGRES_PASSWORD`
set before the very first `up`). Point the `fice-sc.kpi.ua` A record at the VM.
Build images one at a time, then start the stack:

```bash
docker compose build server
docker compose build web
docker compose build admin
docker compose up -d
docker compose exec server npm run db:seed:departments
```

`db:seed:departments` makes sure every department page of the website
(`projects`, `media`, `partnerships`, `merch`, `education`, `applicants`) has a
department linked to it by slug. It links a department that still has the
page's default name, creates only the missing ones and never renames or deletes
anything, so running it again is safe. It does not create «Президія»: the
presidium is managed in the admin's «Президія» tab. `GET /health` on the API
reports the polling state of every bot and returns 503 while one is restarting.

### Migrations on deploy

Later deploys stay `git pull && docker compose up -d --build`. Migrations run in
two places:

1. **While the server image is built.** If Postgres is reachable on
   `127.0.0.1:5433`, the build applies pending migrations
   (`server/scripts/migrate-gate.sh`, password passed as a build secret, never
   stored in the image). If a migration fails, the build fails, compose stops
   before touching any container, and the running API and bots keep serving the
   old version. Fix the migration, mark the failed one with
   `docker compose run --rm migrate npx prisma migrate resolve --rolled-back <name>`
   if Prisma asks for it, and deploy again.
2. **In the one-shot `migrate` service**, which `server` waits for. This covers
   the first start, when the database is not running yet during the build.

Take a database backup before deploying a change that contains migrations.

### Images

Uploaded JPEG and PNG images are resized (1920 px for admin uploads, 3200 px
for receipts and costume photos) and stripped of EXIF data on upload, one image
at a time. This uses sharp when the CPU supports it. On a CPU without
x86-64-v2 sharp cannot load: the server logs one warning and falls back to a
slower pure-JavaScript encoder. The fallback stores images over 25 megapixels,
and WebP files, as they are. Anything over 50 megapixels is rejected in both
modes. The web app's `/_next/image` also needs sharp; without it, it serves the
original file, so static images in `client/web/public` are kept small.

Admins can also upload GIFs and MP4/WEBM videos (news covers) up to 50 MB;
they are stored as they are. Other admin uploads stay limited to 5 MB.

`POST /upload/public` (receipts, costume photos and files attached to
registration answers) takes photos (JPG, PNG, WEBP), PDF and Word (DOC, DOCX)
up to 10 MB and videos (MP4, MOV, WEBM) up to 50 MB. Each file's content must
match its type's signature. SVG, HTML and other types are always refused, and
Word documents are served as downloads like PDFs. Each IP may upload 120 files
a minute and keep at most 1 GB of uploads that no confirmed registration uses
yet. A file stops counting once a registration confirmed in the bot or the
Mini App attaches it; a website registration that waits for its confirmation
does not.

Both Next.js apps buffer `/api-proxy` request bodies up to
`proxyClientMaxBodySize` in their `next.config.ts` and cut off anything
longer, so the setting must stay above the 50 MB limit.

An event can ask for files: a «Файл» question lists the allowed types and how
many files fit (1–10), with at most 3 such questions per event. The answer
stores the files' links and names as JSON, and the registrations sheet shows
them as one clickable link per file. Public uploads that nothing in the
database uses are deleted a day later. A website registration still waiting
for its confirmation in the bot keeps its files from being deleted, but they
keep counting towards the quota.

To shrink uploads that were stored before this processing existed, back up the
uploads volume and run:

```bash
docker compose exec server npm run uploads:reencode
```

It re-encodes oversized JPEG and PNG files in place, keeping their names and
URLs, and keeps the original when the new file would not be smaller. Add
`-- --dry-run` to only list the files it would change.

### Мерч

The merch shop. Anyone can browse `/merch` on the public site without logging in;
the same screens run as a Telegram Mini App at `/merch-app`, opened from
@merch_ficebot. To order on the site a buyer links Telegram through a one-time
deep link, because status updates reach them through the bot. Payment is manual:
the buyer pays, attaches a receipt, and an admin checks it by eye on the order
card in the bound admin chat. Stock, prices and order rules are in
`server/src/modules/merch/merch-rules.ts`.

| Variable | Meaning |
|---|---|
| `MERCH_BOT_TOKEN` | The bot's token. Without it the server still boots, `/health` shows `"merch":"disabled"` and `/merch` stays read-only |
| `MERCH_OWNER_IDS` | Telegram ids allowed to run `/bind_admin_chat`, comma-separated. Empty means nobody |
| `GOOGLE_MERCH_SPREADSHEET_ID` | Optional mirror of orders. Share the sheet with the service account |

**Setting `MERCH_BOT_TOKEN` takes the bot over at once: the first start deletes
the old webhook. Never put the real token on a laptop.** Outside production the
bot refuses to poll as `merch_ficebot`. For local runs use a made-up token and
`MERCH_BOT_API_ROOT` pointing at `server/scripts/fake-telegram.ts`; that variable
is refused in production and is not in compose.

Admins work in the Mini App: `/admin` in the bot opens the panel, and
`📦 Управління товарами` opens products, templates, categories, tags, groups and
pickup slots. The panel itself keeps the Monobank jar, card number, welcome text,
DayF toggle and broadcast. Anyone who is an administrator of the bound chat is a
shop admin; `/setthreads` picks the forum topics for orders and support.

Moving the old shop in, repeatable and safe to rerun. Without `--apply` it is a
dry run that only prints a report:

```bash
read -rs OLD_DB; read -rs OLD_TOKEN   # typed, so they stay out of shell history and .env
docker compose run --rm --no-deps \
  -e OLD_MERCH_DATABASE_URL="$OLD_DB" -e OLD_MERCH_BOT_TOKEN="$OLD_TOKEN" \
  server npx ts-node --transpile-only scripts/import-merch.ts
# read the report, then the same line with --apply
unset OLD_DB OLD_TOKEN
```

The order of the whole move, rollback included, is in `ops/merch-cutover.md`.

### Шари

Teachers' bonuses for students (FICE birthday). Three pages on the public site:

- `/shari/t/<token>`: a teacher's personal link. The token is the login, so
  send each link only to its teacher; the presidium can issue a new one.
- `/shari`: starostas and the presidium sign in with the Telegram Login Widget
  of the user bot. In @BotFather run `/setdomain` for `USER_BOT_USERNAME` and
  set `fice-sc.kpi.ua`, or the widget shows "Bot domain invalid". The presidium
  (department members with a presidium role and a Telegram tag) sees every
  group, imports data and downloads the Excel. On the «Доступ» tab it can give
  the same admin to someone outside the presidium by @tag (bound to the account
  on first sign-in); only the presidium manages that list.
- `/shari/check/<id>`: where a certificate's QR code leads.

A presidium tag only counts for an account that is also in the admin group
(`ADMIN_GROUP_CHAT_ID`, checked by Telegram id), here and in the interview bot:
anyone could register a tag its owner renamed away from. The presidium sees a ⚠
on shari a teacher gave a group they don't teach by the campus schedule, which
is also what shari added through someone else's teacher link look like, and the
Excel has a «Студенти» sheet with how many shari each student got.

Teachers come from the campus CSV (`fiot_teachers.py`), starostas and student
lists are pasted as "група ⇥ @тег" / "група ⇥ ПІБ" rows on the Імпорт tab.
That is personal data: it lives only in the database, never in the repository.

Elective disciplines come from the dean's office workbook of choices (.xlsx
with the columns Course, Semestr, Group, Student), uploaded as it is on the
same tab. Only odd (autumn) semesters are kept, and of each choice only the
discipline, group and full name. The workbook names no teachers: a discipline
of a teacher's schedule is an elective for them when students of their own
groups chose it. The import reports how the list meets the schedule (electives
nobody teaches, shari already given on them per group), and the Excel lists
each teacher's electives. On an elective the teacher gives shari for the whole
discipline and writes the recipients on their own page, name and group,
suggested from the students of their groups (and of groups no teacher of it
has by the schedule); the certificates are ready at once. Starostas don't see
these shari: their certificates are the teacher's and the admins' to download.

Certificates are PNGs rendered by the web app (`/shari/certificate/<award id>`,
`next/og`: satori and resvg in WebAssembly, so not dependent on sharp or the
CPU) from `client/web/assets/shari/`: the council's template background
(reduced to 16 colours to keep each file about 1 MB) and Liberation Sans, which
has Arial's metrics and is licensed under the SIL Open Font License 1.1. With
the fonts in the repository, every certificate looks exactly the same. Their QR
code points to `PUBLIC_WEB_URL/shari/check/<award id>`, and the award ids are
random. So a certificate made in an image editor, or one whose name was changed,
fails the check, even though the template and this code are public.

### Додаткові бали

Applications for additional points for the council's lists to the dean's office.

- `/bonus`: the public form (full name, group, Telegram tag, the roles the
  student ticks (starosta or deputy, curator, each with its group; council
  member with departments), 1–20 points, the reasoning, optional certificates
  as photo/PDF/Word uploads). Only FICE groups are accepted.
- `/bonus/admin`: the presidium (same sign-in and admin-group rule as on
  `/shari`) and the people it lets in on the «Доступ» tab, who get everything
  but that list; meant for a computer screen. A new application's reasoning
  and points can be edited before the decision, and the list has quick copy
  buttons for the full name and the reasoning, for the dean's database.
  Points are scored by parts: the presidium sets the starosta (up to 7),
  deputy (5), curator (10, prefilled) and other help; each department ticked
  is scored by its head (the head with a Telegram tag in the site admin, or a
  deputy the presidium adds for that department on «Доступ»), who sees only
  their department's applicants. Applicants mix departments up, so a head can
  send an application on to the department meant, one it isn't in yet (their
  points for it go with it). An approved application's points are the sum,
  at most 20. «Заявки» is the review queue: the text
  and files of each application, the points to confirm, a comment, and a warning
  when the same person applied twice (J / K move through the list). «Список
  балів» holds the confirmed points by group, plus points the presidium adds
  itself, each marked «не внесено / внесено / проблема» for the dean's database.
  Points marked as entered are locked until the mark is taken off. The switch
  on top opens or closes the form.
- With `GOOGLE_BONUS_SPREADSHEET_ID` set, students' applications are mirrored
  into the first tab of that spreadsheet every 30 s (the first pass after a
  start writes all of them), with roles, status, points and file links; the
  status and dean's database cells are painted by their value. Rows
  keep their places, so the team can add its own columns to the right. The
  «Google Таблиця» button on `/bonus/admin` opens it.

### Публікації

Posts for the Telegram channel and the site, made from one topic of the media
chat (`MEDIA_POST_CHAT_ID`). The admin bot must be an admin of that chat, or it
won't see the answers people type during a dialog.

- `/post` (channel) or `/site` (a news item), sent as a reply to a ready post.
  The bot asks for a title and category (site only), when to publish (now, or
  a Kyiv date and time) and the button: none, registration for one of our
  upcoming events (through the student bot) or any link. It then shows a
  summary to confirm. A post is text plus at most one photo, video or GIF;
  albums are refused, since Telegram can't put a button under an album.
  Formatting is kept; the site shows only bold, italic, underline,
  strikethrough and links.
- Access: the media department head (by the tag in Департаменти) and the
  presidium (tag + admin group) always have it and grant it to others in the
  admin panel → Публікації. Anyone else gets "send for approval": the bot pings
  everyone with access, and one click there publishes or rejects the post.
- `/queue` lists the scheduled posts. People with access change the time,
  button or text (and title and category of a news item), publish one now or
  take it off the queue. The admin panel → Публікації has the same queue and a
  composer with a publish time; a news item can also be scheduled by its
  publish date in Новини.
- Posts already in the channel: `/queue` → Опубліковані (and "Уже в каналі" in
  the admin panel) list the last 10. The bot edits their text and button right
  in the channel; media and time stay as they are. Published news items are
  edited in Новини.
- The server sends a due channel post within 30 seconds and reports the result
  under the source post. A scheduled news item is a news item with a future
  date: the site doesn't show it until then.

Bots can only download files up to 20 MB, so `/site` refuses bigger covers.

---

## API Overview

All resources live at the API root and follow standard REST conventions. `GET`
is public; `POST`/`PATCH`/`PUT`/`DELETE` require admin auth unless noted.

| Resource | Base path | Notes |
|----------|-----------|-------|
| Health | `GET /health` | Liveness check plus bot polling state; 503 while a bot is restarting |
| Auth | `GET /auth/me` | Current Telegram user + `isAdmin` flag |
| Facts & results | `/facts` | Computed activity stats + admin overrides and captions (`PUT /facts/notes/:key`) |
| News | `/news` | `GET /news/stats?from&to` — published news per category (admin); archive with `PATCH /news/:id` `{archived}`, list it with `?archived=true` (admin) |
| Events | `/event` | Includes details & partners; partner links via `/event/:id/partners` |
| Event details | `/event-details` | Money raised, charity, visitors |
| Fundraisers | `/fundraiser` | Filter by `?status=ACTIVE\|CLOSED` |
| Partners | `/partner` | Public application via `POST /partner/apply`; approve via `PATCH /partner/:id/approve` |
| Departments | `/department` | Links head, details, members |
| Department heads | `/department-head` | |
| Department details | `/department-details` | |
| Department members | `/department-member` | Assign via `/department-member/:id/assignments` |
| Join applications | `/applicant` | Public submit via `POST /applicant`; listing is admin-only |
| Admin users | `/user` | Admin-only |
| Uploads | `POST /upload` | Upload an image, GIF or MP4/WEBM video (admin) → returns `{ url }`; files served at `/uploads/...`. `POST /upload/public` takes receipts and answer files without auth |
| Interviews | `/interview` | Interview bot mini-app; auth by the interview bot's init data, roles from the DB |
| Шари | `/shari` | Teachers call with their personal link token (`x-shari-token`), starostas and the presidium with Telegram Login Widget data (`x-telegram-login`); `GET /shari/check/:id` is public |
| Додаткові бали | `/bonus` | Public `POST /bonus` (throttled); `/bonus/admin/*` for the presidium by Telegram Login Widget data (`x-telegram-login`) |
| Мерч | `/merch` | Public catalog; customers by the merch bot's init data or `x-merch-token`; admin routes for admins of the bound chat |

The **facts & results** section is computed from the database (events held,
money raised, charity amount, visitors reached, partners, departments, members)
and an admin can pin any value via `PUT /facts/overrides/:key`.

List endpoints (news, events, fundraisers, partners, applications) are paginated
with `?page` and `?limit`, returning `{ items, total, page, limit, totalPages }`.
Public form submissions (`/applicant`, `/partner/apply`) are rate-limited.

Full, interactive documentation — rendered with **Scalar** — is served at
**`/api/docs`** (not in production).

---

## Database & Prisma

The schema lives in [`server/prisma/schema.prisma`](server/prisma/schema.prisma)
and uses the `@prisma/adapter-pg` driver adapter. All commands run from `server/`:

| Command | Description |
|---------|-------------|
| `npx prisma migrate dev --name <name>` | Create & apply a migration (development) |
| `npx prisma migrate deploy` | Apply pending migrations (production / CI) |
| `npx prisma generate` | Regenerate the TypeScript client |
| `npx prisma studio` | Open the database GUI |
| `ALLOW_DESTRUCTIVE_SEED=1 npm run db:seed` | **Wipe** the database and fill it with sample data (dev only; refused when `APP_ENV=production`) |
| `npm run db:seed:departments` | Link or create the departments of the website pages; safe on production |
| `npm run uploads:reencode` | Shrink oversized uploaded images in place (add `-- --dry-run` to only list them) |

Typical workflow: edit `schema.prisma` → `migrate dev` → use the generated client
through `PrismaService` in your NestJS services.

---

## Project Structure

```
fice-web
├── client/
│   ├── web/                  # Public Next.js site
│   └── admin/                # Admin Telegram Mini App (Next.js)
├── server/                   # NestJS API + Telegram bot
│   ├── prisma/               # Schema & migrations
│   └── src/
│       ├── auth/             # Telegram admin guard + @Admin() decorator
│       ├── bot/              # grammY Telegram bot
│       ├── common/           # Prisma exception filter
│       ├── database/         # Global PrismaModule / PrismaService
│       └── modules/          # Feature modules (event, fundraiser, department, ...)
├── tools/
│   └── people-wall-export/   # Local GramJS tool: exports chat members for the people walls
├── Caddyfile                 # TLS ingress config (compose profile `prod`)
├── .env.example              # Every compose variable, with production values
└── docker-compose.yml        # Full stack: postgres + server + admin + web (+ caddy)
```

---

## Links

- [Design (Figma)](https://www.figma.com/design/6PNDP1PeSVTXkwWkBtbtdw/)
- [NestJS](https://docs.nestjs.com) · [Next.js](https://nextjs.org/docs) · [Prisma](https://www.prisma.io/docs)
- [Telegram Mini Apps](https://core.telegram.org/bots/webapps)
