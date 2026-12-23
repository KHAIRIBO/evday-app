# evday by khairibo

A personal workspace app — files, notes, an AI assistant, and a calculator in one place. Built as an Expo (React Native) mobile app backed by a Next.js API and a PostgreSQL database. The same server also holds the app's website, where people download the APK, and an admin dashboard to control the app and its users.

> **Status:** active development. Auth, files, notes, the AI assistant, weather, and analytics are wired to a real backend and database — no mock data. Document scanning is real OCR text-extraction (not edge-detection/perspective correction — see [Known limitations](#known-limitations)), and Google Drive integration is planned, not built.

![evday app preview — sign-in, Touch ID, email verification, home, calculator, files, and AI chat screens](docs/screenshots/app-preview.png)

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Monorepo structure](#monorepo-structure)
- [Prerequisites](#prerequisites)
- [Getting started](#getting-started)
  - [1. Clone and install](#1-clone-and-install)
  - [2. Configure environment variables](#2-configure-environment-variables)
  - [3. Set up the database](#3-set-up-the-database)
  - [4. Run the server](#4-run-the-server)
  - [5. Run the mobile app](#5-run-the-mobile-app)
- [Website](#website)
- [Admin dashboard](#admin-dashboard)
- [Put it online](#put-it-online)
- [Environment variables](#environment-variables)
- [Available scripts](#available-scripts)
- [API reference](#api-reference)
- [Security](#security)
- [Known limitations](#known-limitations)
- [License](#license)

---

## Features

**Auth**
- Passwordless sign-in — a 6-digit code emailed to you, no password to manage. Codes are cryptographically random, hashed at rest, rate-limited (60s cooldown, 5/hour cap), and never logged.
- Local app lock: 4-digit passcode and biometrics (Face ID / Touch ID / fingerprint), independent of the server session.
- Sessions persist securely on-device (refresh token in the OS keychain via `expo-secure-store`); the access token stays in memory only.

**Files**
- Upload documents, photos, and videos from your device's library, or capture a photo directly (which also saves it to your camera roll).
- A real in-app viewer — photos render inline, videos and audio play with native controls, not just a share-sheet hand-off.
- Record audio notes with the device microphone.
- "Scan" captures a photo and runs it through OCR (Claude vision, or an OpenRouter model that accepts images) for real text extraction.
- Folders, favorites, and search.

**Notes, Calculator, AI Assistant**
- Notes you can search, pin, and archive.
- A fully functional calculator.
- A streaming AI chat assistant, backed by a pluggable provider (Anthropic, OpenRouter, or a self-hosted OpenAI-compatible gateway).

**Home**
- Real-time storage/activity analytics (week/month/year).
- A weather card using your device's actual location (with manual fallback and offline caching) — no hardcoded city.
- An activity feed of what you've actually done in the app.

**Profile**
- Editable display name, real storage usage, change passcode, sign out (revokes the session server-side).

**Website and admin dashboard**
- A [website](#website) with the APK to download and a QR code that opens it on a phone.
- A [dashboard](#admin-dashboard) for the owner: users, storage limits, sign-ups, maintenance mode, announcements, features on and off. The app on every phone follows it within a minute.

---

## Tech stack

| Layer | Technology |
|---|---|
| Mobile | [Expo](https://expo.dev) (SDK 57) / React Native, Expo Router, React Query, Zustand |
| Backend | [Next.js](https://nextjs.org) (App Router, Route Handlers) |
| Database | [PostgreSQL](https://www.postgresql.org), for example a free one at [Aiven](https://aiven.io/free-postgresql-database). It also holds the uploaded files |
| Validation | [Zod](https://zod.dev) — one shared schema package used by both the API and the mobile client |
| Auth | Custom passwordless email-code flow + JWT (`jose`) |
| AI | Anthropic Claude / OpenRouter / self-hosted OpenAI-compatible gateway (pluggable) |
| Email | Nodemailer (SMTP) or Resend |
| Rate limiting & caching | Upstash Redis |
| Package manager | pnpm workspaces |

## Architecture

One PostgreSQL database holds everything:

```text
Expo mobile app
  │ HTTPS + application JWT
  ▼
Next.js API (/api)
  │ SQL over TLS
  ▼
PostgreSQL
  ├── users, sessions, codes        who has an account and is signed in
  ├── folders, files, file_parts    files and what is in them
  ├── notes
  ├── conversations, messages       the assistant
  ├── activity                      for the home screen
  └── app_settings, admin_log       the dashboard
```

The mobile app never receives the database's address or password. It talks to
the Next.js API, which verifies the application JWT with `requireUser()` and
asks the database only for rows that belong to that user.

Uploaded files are stored in parts of 2 MB. The app sends each part on its own,
so a lost connection costs one part instead of the whole upload. To open a file
it asks for a link, which works for an hour.

The tables are described in [`apps/api/database`](apps/api/database). To change
one later, add a new file there: `pnpm db:setup` runs every file once.

## Monorepo structure

```
evday-app/
├── apps/
│   ├── mobile/          # Expo / React Native app
│   │   ├── src/app/     # Expo Router screens (file-based routing)
│   │   ├── src/api/     # Typed fetch clients for the backend
│   │   ├── src/features/# Camera, upload, recording, file actions, etc.
│   │   └── src/stores/  # Zustand session store
│   └── api/              # Next.js backend
│       ├── app/page.tsx  # The website
│       ├── app/admin/    # The admin dashboard
│       ├── app/api/      # Route handlers (REST-ish JSON API)
│       ├── database/     # The tables, as SQL files
│       ├── public/       # evday.apk, the file the website offers
│       ├── scripts/      # pnpm db:setup
│       ├── lib/          # Database, auth, email, limits, files
│       └── providers/    # AI providers
└── packages/
    └── shared/            # Zod schemas + types shared by both apps
```

## Prerequisites

- [Node.js](https://nodejs.org) 20+
- [pnpm](https://pnpm.io) 9+ (`corepack enable` is the easiest way to get it)
- A PostgreSQL database. The [free plan at Aiven](https://aiven.io/free-postgresql-database) is enough
- The [Expo Go](https://expo.dev/go) app on your phone, or an Android/iOS simulator, to run the mobile app
- API keys for whichever optional integrations you want working (AI provider, OpenWeather, SMTP) — the app runs without them, those features just return a clear "not configured" error instead of the account not working at all

## Getting started

### 1. Clone and install

```bash
git clone https://github.com/KHAIRIBO/evday-app.git
cd evday-app
pnpm install
```

### 2. Configure environment variables

Each app has its own `.env.example` — copy it to `.env` and fill in real values. **Never commit `.env` files** (see [Security](#security)).

```bash
cp apps/api/.env.example apps/api/.env
cp apps/mobile/.env.example apps/mobile/.env
```

Leave the database values, `JWT_SECRET` and `ADMIN_EMAILS` in `apps/api/.env` empty: the next step fills them in. Everything else (AI provider, email, weather) is optional and degrades gracefully. See [Environment variables](#environment-variables) for the full reference.

### 3. Set up the database

Create a PostgreSQL database, for example in the [Aiven console](https://console.aiven.io). When it says **Running**, copy its **Service URI** and run:

```bash
pnpm db:setup
```

It asks for that address and then:

1. connects, and keeps the certificate of the database's host, so the server can check every time that it talks to the right one;
2. runs the files in [`apps/api/database`](apps/api/database) that the database doesn't have yet;
3. writes `DATABASE_URL`, `DATABASE_CA`, `JWT_SECRET` and `ADMIN_EMAILS` into `apps/api/.env`. Other lines stay as they are, except `NODE_ENV`: it becomes a comment, because Next.js sets it itself.

Run it again after pulling new files for the database, or when its password has changed. What is already there stays as it is.

> **“Maximum 10 queries allowed per execution”?** That is the limit of the query editor on Aiven's website. Nothing has to be pasted there: `pnpm db:setup` creates all tables.

### 4. Run the server

```bash
pnpm api
```

| Address | What it is |
|---|---|
| `http://localhost:3000` | The website |
| `http://localhost:3000/admin` | The dashboard |
| `http://localhost:3000/api/health` | Answers when the server is up |

Phones on the same Wi-Fi use the computer's address instead of `localhost`, for example `http://192.168.1.20:3000`.

### 5. Run the mobile app

```bash
pnpm mobile
```

Scan the QR code with Expo Go (Android) or the Camera app (iOS), or press `a` / `i` in the terminal for an emulator/simulator.

> **“The server can’t reach its database”?** Aiven switches a free database off when nobody has used it for a while. Open the [console](https://console.aiven.io), choose the database and press **Power on**. Nothing in it is lost.

> **Testing on a physical device?** Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to your computer's **LAN IP**, not `localhost` — on a real device, `localhost` refers to the phone itself, which has nothing listening on port 3000. Find your IP with `ipconfig` (Windows) or `ifconfig`/`ip addr` (macOS/Linux), and make sure your phone and computer are on the same Wi-Fi network. Restart `pnpm mobile` after changing it (`EXPO_PUBLIC_*` variables are baked in at bundle time).

## Website

The first page of the server: what the app does, the download button, how to install it and what happens to people's files. On a computer it also shows a QR code that opens the page on a phone.

The button offers `apps/api/public/evday.apk`. To publish a new version of the app, raise `version` and `android.versionCode` in `apps/mobile/app.json`, build the APK, replace that file, write the same two numbers in `apps/api/public/evday.json` and restart (or rebuild) the server. Leave `android.package` as it is: with another one, Android installs a second app instead of updating the first. Phones with a lower `build` then show “New version ready” with a download button; under App control you can switch that off, make the update required and write what’s new. Without the file, the page says that there is no download yet.

## Admin dashboard

Open `/admin` and sign in with an address from `ADMIN_EMAILS` and the code sent to it. There is no other way in: other addresses never get a code, and app accounts don't open it.

| Page | What you can do there |
|---|---|
| Overview | See users, storage and questions to the assistant, with the last 30 days |
| Users | Search, change someone's storage limit, sign them out everywhere, block them, delete the account |
| App control | Close sign-ups, turn on maintenance mode, switch the assistant and Scan on or off, tell people to update, show an announcement in the app, set limits and the contact address |
| Database | See the tables and how much room they take |
| History | See every change made in the dashboard |

It shows counts and dates, never the names or contents of people's files, notes and chats. The app asks `GET /api/app` when it opens and every minute after that, so a change needs no new version. The server enforces every switch as well, also for older versions of the app.

## Put it online

The server runs on [Vercel](https://vercel.com) as it is. The app then also works away from your Wi-Fi.

1. Run `pnpm db:setup`, so that `apps/api/.env` is complete. Fill in `KP_SMTP_*` or `RESEND_API_KEY` as well: without one of them, an online server can't send sign-in codes.
2. On Vercel, import this repository and set **Root Directory** to `apps/api`.
3. Under **Environment Variables**, press **Add New**, choose **Import .env**, pick `apps/api/.env` and save.
4. Deploy. For a project that is already deployed, open **Deployments** and choose **Redeploy** in the menu of the newest one: settings only apply to new deployments.
5. Open `/admin` on the new address. If a setting is missing, the page names it.
6. The app has the server's address built in. Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to the new `https://` address, build the APK again and replace `apps/api/public/evday.apk`.

From then on, every push to `main` updates the website.

[`apps/api/vercel.json`](apps/api/vercel.json) makes the server run in Frankfurt, because every request asks the database something and that is quick only when both are close together. Is your database outside Europe? Put the nearest [region](https://vercel.com/docs/regions) there.

## Environment variables

Full, commented references live in [`apps/api/.env.example`](apps/api/.env.example) and [`apps/mobile/.env.example`](apps/mobile/.env.example) — that's the source of truth. Summary:

**`apps/api/.env`** (server only — never exposed to the client)

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | The address of the PostgreSQL database, with its password |
| `DATABASE_CA` | Recommended | The certificate of the database's host as base64. With it, the server checks that it talks to the right database. `pnpm db:setup` fills it in |
| `JWT_SECRET` | Yes | Signs this app's own session tokens |
| `ADMIN_EMAILS` | For the dashboard | Who may open `/admin`; several addresses are separated by commas |
| `AI_PROVIDER` + one of `ANTHROPIC_API_KEY` / `OPENROUTER_API_KEY` / `OMNIROUTE_*` | For AI chat | Picks and configures the AI backend |
| `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY` | For document scan (OCR) and photos attached in the assistant | Used independently of `AI_PROVIDER`; Anthropic is preferred when both are set |
| `OPENROUTER_VISION_MODEL` | No | OpenRouter model that reads photos. Defaults to `openrouter/free`; free models may keep what they receive, so choose a paid one for private papers |
| `KP_SMTP_*` or `RESEND_API_KEY` | For real emails | Sends verification codes (falls back to a console log outside production) |
| `OPENWEATHER_API_KEY` | For the weather card | Free tier at openweathermap.org |
| `UPSTASH_REDIS_REST_URL/TOKEN` | Recommended | Rate limiting & weather caching |

**`apps/mobile/.env`** (public — bundled into the app)

| Variable | Required | Purpose |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | Yes | Base URL of the API this app talks to |

## Available scripts

Run from the repo root:

| Command | Description |
|---|---|
| `pnpm mobile` | Start the Expo dev server |
| `pnpm mobile:web` / `pnpm mobile:android` / `pnpm mobile:ios` | Start on a specific platform |
| `pnpm api` | Start the server: API, website and dashboard |
| `pnpm db:setup` | Connect the server to its database and create the tables that are missing |
| `pnpm lint` | Lint every package in the workspace |

## API reference

All routes are under `apps/api/app/api/`, mounted at `/api/*`. Every route that isn't `auth/*`, `app` or `health` requires a `Bearer` access token, except a file's `/content`, which takes the token in its link.

| Route | Purpose |
|---|---|
| `POST /api/auth/register`, `/login` | Request a sign-in code (idempotent — creates the account if it doesn't exist) |
| `POST /api/auth/verify-email` | Redeem a code for an access + refresh token pair |
| `POST /api/auth/refresh`, `/logout` | Session management |
| `POST /api/files/uploads`, then `PUT …/uploads/[id]/[part]` for each part, then `POST /api/files` | Upload a file. `DELETE …/uploads/[id]` gives up |
| `GET /api/files`, `GET/PATCH/DELETE /api/files/[id]` | List, search, read, rename, move, delete |
| `GET /api/files/[id]/signed-url` | A link to `/api/files/[id]/content` that works for an hour |
| `GET/POST /api/folders`, `/api/folders/[id]` | Folder CRUD |
| `GET/POST /api/notes`, `/api/notes/[id]` | Note CRUD |
| `POST /api/ocr/process` | Run OCR on an uploaded image |
| `GET/POST /api/assistant/conversations`, `.../messages` | AI chat, with streaming responses |
| `GET /api/analytics/summary` | Storage/file/AI usage stats |
| `GET /api/activity` | Recent activity log |
| `GET /api/weather` | Weather by lat/lon or city, server-side cached |
| `GET /api/profile`, `PATCH /api/profile` | Profile read/update |
| `GET /api/app` | What the owner set in the dashboard: maintenance, announcement, sign-ups, features |
| `GET /api/health` | Liveness check |

## Security

This repository is audited to be safe to publish publicly:

- No `.env` file, API key, database password, or connection string is tracked by git, in the current tree **or** anywhere in git history.
- All secrets are read from environment variables at runtime (`process.env.*`) — there are no hardcoded fallback credentials anywhere in the source.
- `.gitignore` blocks every `.env*` variant (except `.env.example`, which contains placeholders only) plus common credential file types (`*.pem`, `*.key`, `*.crt`, mobile signing files).

If you fork or clone this repo and configure it with real credentials, remember:
- Never commit your `.env` files.
- If a real secret is *ever* accidentally committed, removing it in a later commit **does not undo the exposure** — it's still visible in git history to anyone who cloned the repo before, and to anyone who digs through history after. Rotate/revoke the credential immediately at its source (your database host, your email provider, your AI provider, etc.), then remove it from history if the repo is or was public.
- Treat `DATABASE_URL` like a root password: whoever has it can read and change everything. It belongs only in `apps/api/.env` and in your host's settings, never in the mobile app or any client-exposed code.

## Known limitations

Documented honestly rather than left for you to discover:

- **Document "scanning"** captures a photo and runs OCR text extraction on it (Claude vision, or an OpenRouter model that accepts images) — there's no page-edge detection or perspective correction. Expo has no built-in document scanner, and the real community options require a custom native build (EAS dev client), not Expo Go.
- **Google Drive integration** isn't built yet; only the names of its settings are reserved.
- **Files are kept in the database.** That needs no second service, but it suits a small group of people. Aiven's free plan has 1 GB, so the standard limits are 100 MB for each new user and 500 MB for everyone together. Both can be changed under **App control**.
- **In-app file preview** supports images, video, and audio. Other file types (PDFs, spreadsheets, etc.) fall back to "open with another app" rather than an in-app renderer.
- The AI provider registry currently implements Anthropic, OpenRouter, and a self-hosted OpenAI-compatible gateway ("OmniRoute"); OpenAI and Gemini are placeholders for future work.

## License

[MIT](LICENSE)
