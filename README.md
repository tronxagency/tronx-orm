# TronX ORM

Online Reputation Management SaaS for **TRONX — TronX Ai Smart Consultancy** (Hyderabad).
One place to connect every client's Google Business Profile, answer reviews with AI drafts that follow the TRONX house rules, automate replies per location, flag suspected fake reviews, and build any number of custom analytics dashboards and client reports.

> **Live only:** every client, location and review comes from the real Google Business Profile API. There is no demo mode or sample data.

## Features

| Area | What it does |
| --- | --- |
| **Multi-tenant** | Agency → Clients (workspaces) → Locations (GBP locations). Roles: `OWNER`, `MANAGER` (edit), `VIEWER` (read), `CLIENT` (read-only, own workspace only). |
| **Connect Google** | Per-client OAuth with `business.manage`; refresh tokens stored **AES-256-GCM encrypted**; accounts/locations imported via Account Management v1 + Business Information v1; reviews via v4 (`accounts/{a}/locations/{l}/reviews`, `updateReply`). |
| **Review inbox** | All reviews across clients, filters (client, location, rating, replied/unreplied/needs approval, date range, sentiment, text search), reply composer with AI draft, live rule check, save draft, approve & post. |
| **AI replies** | Vercel AI SDK (AI Gateway or OpenAI key). Output is validated against the house rules with one self-correction retry, then falls back to a deterministic template — so drafts always follow the rules even with no AI key. |
| **Automation rules** | Per location: auto-reply on/off, which star ratings auto-post vs need approval, max review age, tone, sign-off, extra AI instructions, hold suspected fakes. Daily cron `/api/cron/sync`. |
| **House rules (defaults)** | 2–4 sentences · guest's first name + something specific · no emojis/discounts/star counts/phone numbers · 1–2★ gentle, never repeat or accept claims · no-comment ratings ask for date, time and bill number · sign-off (e.g. `Team Native South`, Mirabilis formal `Warm regards, Team Mirabilis`). |
| **Suspected fakes** | Heuristic score (no text, 1-review profile, no photo, random name, bursts of low ratings, links, competitor promotion, abuse). Never flags 4–5★. **No automatic reporting** — the team reports manually in Google and marks it here. |
| **Analytics** | Avg rating, volume, response rate, avg response time, rating distribution, sentiment trend, top keywords, client leaderboard, per-location table; any date range; per client / location. |
| **Custom dashboards** | Each user can create, name, duplicate and delete unlimited dashboards; add / remove / reorder / rename widgets (KPI cards ×8 metrics, rating trend, volume, sentiment, distribution, unreplied list, keyword cloud, client leaderboard, location table); scope to selected clients/locations and date range. Saved per user in the DB. |
| **Client reporting** | Public read-only share link per client (`/r/<token>`, can be disabled/rotated), monthly CSV export (per client or agency summary), printable monthly report → "Save as PDF". |
| **Competitors** | Manual competitor tracker per client (placeholder for a Places API sync). |
| **UI** | Responsive, dark/light, "TronX ORM" branding. |

## Tech

Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Prisma 7 (SQLite locally, Postgres in production via driver adapters) · Auth.js v5 (Google + email/password) · Vercel AI SDK · Recharts · Vitest.

```
src/
  app/(app)/…            authenticated pages (overview, dashboards, inbox, analytics, clients, automation, flags, competitors, reports, settings)
  app/r/[token]          public client report
  app/api/cron/sync      daily sync + automation (Vercel Cron)
  app/api/google/*       per-client Google connect OAuth flow
  app/api/reports/export monthly CSV
  app/actions.ts         server actions (all scoped by role/agency/client)
  lib/gbp/               Google Business Profile service layer (google.ts = real API; connections.ts = live location list)
  lib/reply-rules.ts     house rules: prompt, validator, template fallback
  lib/fake-review.ts     fake-review heuristics
  lib/sync.ts            sync → score → apply rules → post
prisma/schema.prisma, prisma/seed.ts
tests/                   unit tests (reply rules, fake heuristics, sentiment)
```

## Run locally

```bash
npm install
cp .env.example .env
# fill AUTH_SECRET (npx auth secret) and TOKEN_ENCRYPTION_KEY (openssl rand -hex 32)
npm run db:setup      # generate client, create SQLite db, bootstrap agency + admin (no sample data)
npm run dev           # http://localhost:3000 → "Enter as agency owner" or "Enter as client"
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

`npm run db:seed` is idempotent: it only creates the agency, owner(s) and admin login if missing.

## Environment variables

See [`.env.example`](.env.example).

| Var | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | `file:./prisma/dev.db` locally, Postgres URL in production |
| `AUTH_SECRET` | yes | Auth.js secret (also signs the Google-connect OAuth state) |
| `AUTH_URL` | prod | Public base URL (used for OAuth redirect URIs) |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | for Google | OAuth client — agency login and client "Connect Google" |
| `AGENCY_OWNER_EMAILS` | recommended | Emails allowed to self-register as OWNER on first Google login; everyone else must be invited in Settings |
| `TOKEN_ENCRYPTION_KEY` | yes | 32-byte key (64 hex chars) for AES-256-GCM refresh-token encryption |
| `AI_GATEWAY_API_KEY` or `OPENAI_API_KEY` | optional | AI drafts; template fallback without it |
| `AI_MODEL` | optional | default `openai/gpt-4o-mini` |
| `CRON_SECRET` | prod | Protects `/api/cron/sync` (Vercel Cron sends it as a Bearer token) |
| `ADMIN_LOGIN_EMAIL` / `ADMIN_PASSWORD_HASH_B64` | yes | email/password agency admin (bcrypt hash only) |

## Google Cloud + Business Profile API setup

1. **Create a project** at <https://console.cloud.google.com/> (e.g. `tronx-orm`), signed in with the agency Google account that manages the client profiles.
2. **Request GBP API access (mandatory).** The Business Profile APIs have **0 quota until Google approves you.** Go to <https://developers.google.com/my-business/content/prereqs> and submit the *GBP API access request* form with the project number. Google expects a verified, active Business Profile (60+ days) and a business website matching the requesting email domain. Approval usually takes a few days to weeks. Check *IAM & Admin → Quotas*: once approved, the quota for the APIs below changes from 0 to 300 QPM.
3. **Enable APIs** (*APIs & Services → Library*):
   - *My Business Account Management API*
   - *My Business Business Information API*
   - *Google My Business API* (v4, used for reviews and replies; only visible or enabled after access approval)
4. **OAuth consent screen** (*Google Auth Platform → Branding / Audience / Data access*): app name *TronX ORM*, support email, authorised domain of your deployment, scopes `openid`, `email`, `profile`, `https://www.googleapis.com/auth/business.manage`.
   - While the app is in **Testing**, add each Google account you'll connect as a *test user*. **Refresh tokens issued in Testing mode expire after 7 days**, so connections will need re-connecting weekly.
   - For production, **publish** the app and complete Google's verification for the sensitive `business.manage` scope (privacy policy URL, homepage, demo video).
5. **Create the OAuth client** (*Credentials → Create credentials → OAuth client ID → Web application*):
   - Authorised JavaScript origins: `http://localhost:3000`, `https://<your-domain>`
   - Authorised redirect URIs (both are needed):
     - `http://localhost:3000/api/auth/callback/google` and `https://<your-domain>/api/auth/callback/google` (agency/client login)
     - `http://localhost:3000/api/google/callback` and `https://<your-domain>/api/google/callback` (per-client "Connect Google Business account")
   - Copy the ID and secret into `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
6. In the app: **Clients → (client) → Connect Google Business account**. Sign in with the Google account that owns or manages that client's profile. Locations are imported with **auto-reply OFF** by default. Review the rules in *Automation* before turning auto-reply on.

> Google doesn't expose a reviewer's total review count through the API, so live-mode fake heuristics rely on the remaining signals (no text, no photo, bursts, links, names and so on).

## Deploy to Vercel (with Postgres)

1. Create a Postgres database, e.g. Neon from the Vercel Marketplace (*Storage → Create → Neon*), and copy its pooled `DATABASE_URL`.
2. Switch Prisma to Postgres once and commit the change:
   ```bash
   npm run db:use-postgres
   DATABASE_URL="postgres://…" npx prisma db push       # creates tables
   ```
3. Import the repo into Vercel (or `vercel link && vercel deploy`). Set env vars: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL=https://<domain>`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AGENCY_OWNER_EMAILS`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, an AI key (optional), `ADMIN_LOGIN_EMAIL`, `ADMIN_PASSWORD_HASH_B64`.
4. Add the production redirect URIs to the Google OAuth client (step 5 above).
5. `vercel.json` schedules `/api/cron/sync` daily at **05:11 UTC (10:41 IST)**. Vercel Hobby allows daily crons; use Pro for more frequent runs.

SQLite can't be used on Vercel because the filesystem is read-only. Use Postgres there.

## Security notes

- Google refresh tokens are encrypted at rest (AES-256-GCM) and never sent to the browser.
- The Google-connect OAuth flow uses an HMAC-signed `state` plus an httpOnly nonce cookie.
- Every server action and API route checks the user's role and agency or client scope. Client users can only read their own workspace.
- Reviews are never reported automatically. Auto-posting only happens for the ratings you tick, and suspected fakes are held by default.
- Never commit `.env`. `.gitignore` excludes it and the local SQLite DB.

## Roadmap ideas

Google Pub/Sub review notifications (real-time instead of a daily cron), Places API competitor sync, scheduled email reports, white-label client portal domains, WhatsApp alerts for 1–2★ reviews.

## Admin onboarding (live)

1. **Admin → Connect Google account** (`/api/google/connect`) and sign in with the Google login that manages the Business Profiles. The app stores an encrypted refresh token on the agency and pulls accounts → locations.
2. **Onboard new client** (`/admin/onboard`): details → pick GBP location(s) (live list, searchable) → reply settings → optional client login (password shown once, never emailed).
3. Or **Import all locations**: one client per unassigned location.
4. **Safety:** auto-reply defaults to OFF everywhere. Imports and syncs only *read* reviews; replies are drafted/posted only for locations whose auto-reply is switched on.
5. Sync: daily 10:41 IST cron (incremental, v4 reviews with pagination) plus **Sync now** / **Re-sync**.
6. **Export clients & logins (XLSX)**: passwords only for logins created or reset in that export.
