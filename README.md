# Trefnu

> _Trefnu_ — Welsh for "to organise".

A calm, phone-first personal organiser PWA. This first version ships only the
**Capture** feature: a single screen with a big text box to jot a thought, task
or note and save it with one tap. Saved items appear below, newest first, each
with its time and a delete button. Data lives in Supabase and syncs live across
devices.

Built with **React + Vite**, **Supabase**, and a real **service worker** so it's
installable to your home screen and your already-loaded items stay viewable
offline.

---

## What's inside

- **Capture screen** — large textarea, one-tap **Save** (or `⌘/Ctrl + Enter`).
- **List** — newest first, friendly timestamps ("Today, 16:57"), per-item delete.
- **Sync** — Supabase Postgres + realtime; a capture on one device appears on the
  others.
- **Offline** — the app shell is precached and your last-loaded list is kept in
  `localStorage`, so opening the app offline still shows your items. (Saving new
  items needs a connection.)
- **Installable PWA** — web manifest, generated icons, auto-updating service
  worker.

---

## 1. Set up Supabase (do this once)

You said your Supabase project is `afon-analytics's Project`. Note: it was
**paused/inactive** when I checked — open the
[Supabase dashboard](https://supabase.com/dashboard) and **restore/unpause it**
first, otherwise the app can't connect.

### a) Create the `captures` table

Open **Supabase Dashboard → SQL Editor → New query**, paste this, and run it:

```sql
-- Trefnu: captures table
create table if not exists public.captures (
  id         uuid        primary key default gen_random_uuid(),
  text       text        not null,
  created_at timestamptz not null default now()
);

-- Keep the newest-first list fast.
create index if not exists captures_created_at_idx
  on public.captures (created_at desc);

-- Row Level Security is on, with a single open policy.
-- This is a single-user app with no login yet, so the public "anon" key is
-- allowed full access. See the security note below before deploying publicly.
alter table public.captures enable row level security;

create policy "Open access to captures"
  on public.captures
  for all
  to anon
  using (true)
  with check (true);

-- Enable realtime sync across devices for this table.
alter publication supabase_realtime add table public.captures;
```

### b) Grab your API keys

In **Project Settings → API**, copy:

- **Project URL** → `VITE_SUPABASE_URL`
- the **anon / public (publishable)** key → `VITE_SUPABASE_ANON_KEY`

> **Security note.** Because there's no login yet, the policy above lets anyone
> with your project URL + anon key read and write `captures`. The anon key ships
> inside the frontend bundle, so treat any deployed URL as effectively public.
> For private personal use, keep the deployed URL to yourself (or don't deploy
> publicly) until we add accounts/login in a later step — at which point we'll
> tighten the policy to `auth.uid()`.

---

## 2. Run it locally

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
#    then edit .env and paste your Project URL + anon key

# 3. Start the dev server
npm run dev
```

Open the printed URL on your computer, or on your phone (same Wi-Fi) to feel the
phone-first layout.

> The service worker is disabled in `npm run dev` (so you don't fight caching
> while developing). To test the **real** PWA / offline behaviour, build and
> preview — see below.

---

## 3. Test the PWA (offline + install)

```bash
npm run build     # generates dist/ incl. service worker + manifest
npm run preview   # serves the production build locally
```

Then in the browser:

- **Install:** Chrome/Edge show an install icon in the address bar; on iOS
  Safari use **Share → Add to Home Screen**.
- **Offline:** load the app once, then turn off the network (or use DevTools →
  Network → Offline) and reload — your already-loaded captures still appear.

---

## 4. Deploy (optional)

Any static host works (Vercel, Netlify, Cloudflare Pages, etc.):

- Build command: `npm run build`
- Output directory: `dist`
- Set the two `VITE_SUPABASE_*` environment variables in the host's dashboard.

(Re-read the security note above before putting the URL anywhere public.)

---

## Project structure

```
.
├── index.html               # app shell + PWA/iOS meta tags
├── vite.config.js           # Vite + vite-plugin-pwa (manifest, SW, caching)
├── .env.example             # copy to .env and fill in Supabase keys
├── scripts/
│   └── generate-icons.mjs   # regenerates PNG icons (npm run icons)
├── public/
│   └── icons/               # app icons (svg + generated pngs)
└── src/
    ├── main.jsx             # entry point, registers the service worker
    ├── App.jsx              # the Capture screen (form + list + delete + sync)
    ├── supabaseClient.js    # Supabase client from env vars
    └── index.css            # calm, mobile-first styling (incl. dark mode)
```

## Scripts

| Command           | What it does                                  |
| ----------------- | --------------------------------------------- |
| `npm run dev`     | Dev server (service worker off)               |
| `npm run build`   | Production build into `dist/` (PWA assets)    |
| `npm run preview` | Serve the production build locally            |
| `npm run icons`   | Regenerate the PNG icons from the script      |

---

## What's next (not built yet)

Accounts/login, then the rest of the organiser (tasks, notes, scheduling…). The
code is structured so Capture stays a self-contained screen as more get added.
