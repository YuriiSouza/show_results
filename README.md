# Dashboard HUB — Operations Dashboard for Last-Mile Logistics Hubs

A cross-platform app (Windows, Linux and Android) that turns the daily operation of a last-mile parcel
hub into dashboards, shift reports and tools for the shop floor. It was built for, and is used every day at, a
Shopee Xpress (SPX) last-mile hub in Brazil. It now supports several hubs from a single install.

> 🇧🇷 The full user manual, in Portuguese, is in [docs/MANUAL.pt-BR.md](docs/MANUAL.pt-BR.md).
> Release steps are in [DEPLOY.md](DEPLOY.md).

---

## The problem

A last-mile hub receives, sorts and dispatches tens of thousands of parcels a day over three shifts. Before this app:

- KPIs (volume, headcount, productivity, inventory aging, returns, transport) were typed into **one spreadsheet per
  month**. Building a chart or comparing periods meant opening several files by hand.
- **Shift reports** were written by hand every shift, copying numbers from many places.
- Questions like *"who received this missing parcel?"*, *"which route had more errors?"* or *"will we finish receiving
  before the trucks leave?"* took manual lookups, one parcel at a time, in the carrier's web system.
- Floor allocation (who works at which station, at what time) lived on paper or in chat messages.

## What the app does

| Area | What it gives the team |
|---|---|
| **KPI dashboards** | Receiving, headcount & productivity (PHD), inventory aging, returns, transport and HSE, with any date range, targets (✓/⚠), tables behind every chart, light/dark theme and a **TV mode** for the hub's screens. |
| **Daily KPI entry** | A form that replaces the monthly spreadsheets. Fields come **pre-filled with suggestions** computed from the other modules (e.g. receiving split by shift window, damages per origin). The analyst confirms and saves. |
| **Shift reports** | Mid-shift and closing reports for each shift, plus a daily report. They are filled automatically from saved data. Every field stays editable, shows where its value came from, and keeps who changed it. Includes a small receiving-by-hour chart. |
| **Receiving by hour** | Pulls hourly productivity from the carrier's dashboard, then projects the pace and the **estimated finish time** of the shift. Shows per-operator productivity and history. |
| **Floor map** | Who works where, per shift, with a timeline of changes. It also does automatic rotation (each person in a different role than the last 10 days), break planning and drag-and-drop audit boards. Two people editing at once are merged per slot instead of overwriting each other. |
| **Floor errors** | A full-screen **kiosk mode** for operators to log sorting and labeling errors with a barcode scanner. The responsible person is worked out in the background from the floor map and the carrier's tracking events. Leaving the kiosk needs a leader password, and the kiosk comes back after a restart. |
| **Missing-parcel investigation** | Imports the hub's count report, filters it, then queries the tracking of each parcel. For each one it finds the operator, the last assignment task, cage and driver, and outputs a ready-to-paste daily report. |
| **Management audit** | Imports the per-shift route audit CSVs and turns them into indicators by aisle, operator, hour and validation time. Only the computed summary is stored, not the raw rows. |
| **Regional panels** | Analysts copy a whole tab of the regional spreadsheet (Ctrl+A, Ctrl+C) and paste it into the app. The app recognises the panel (Parcel Sweeper, wrong route, leftover, check and idle time, LM productivity, auto add, dispatch ops clock, inventory aging > 24 h and the **HSE panel**). It finds each hub by code or station name and saves that hub's numbers in its own sheet. Each hub sees its own numbers; the consolidated view shows all hubs side by side, plus the HSE panel (SPI, DDS, workplace exercise, active care, safety walk, OPAs). |
| **Damages** | Registration with a barcode scanner, automatic owner lookup, follow-up workflow (open → in analysis → done) and a dashboard. |
| **Multi-hub & access control** | A central sheet lists hubs, users and data files. Users sign in with Google and register themselves. A leader then grants access per hub with a role hierarchy (Admin > Manager > Site lead > Lead > Quality > Analyst). Admins get a **consolidated view** of all hubs. |
| **Guided tour** | A step-by-step walkthrough of every screen (the **?** button), shown automatically on first use. |

## How it works

```
 ┌──────────────────────────┐        Google sign-in (OAuth 2.0, per user)
 │  Desktop app (Electron)  │ ───────────────────────────────────────────┐
 │  Android app (Capacitor) │                                            ▼
 │                          │                              ┌─────────────────────────┐
 │  same HTML/CSS/JS UI     │ ◀──── read / batched write ──▶│  Google Sheets API      │
 │  offline write queue     │                              │  • Central sheet        │
 │  local cache             │                              │    (hubs, users, files) │
 └────────────┬─────────────┘                              │  • One data sheet per   │
              │ user's own session, rate-limited           │    hub per year         │
              ▼                                            └─────────────────────────┘
      Carrier web system (tracking, productivity)
```

- **No backend server.** Each device talks directly to the Google Sheets API on behalf of the signed-in user. Access is
  controlled by who the sheets are shared with, plus the role check inside the app. Nothing runs on a public URL.
- **Google Sheets as the database.** The data is append-only: every save is a new row, and the newest row per key wins.
  This gives an audit trail ("typed by … at …") and makes it simple to merge edits from different people.
- **Same UI everywhere.** The screens are plain HTML/CSS/JavaScript. Electron (desktop) and Capacitor (Android) each
  provide a small native bridge with the same interface (`electron/preload.js` ↔ `js/mobile-api.js`).
- **Built for unstable connections.** Saves go to a local queue and are sent in batches when the network comes back.
  Closed months are cached on the device, and re-reads are throttled to stay inside the API quota.
- **Safety rails.** Legacy spreadsheets are on a hard read-only list in both bridges, so a bug can never write to
  them. OAuth refresh tokens are encrypted with the OS keychain (`safeStorage`) on desktop and the Android Keystore
  on mobile. The carrier session the user pastes is kept in memory only, never on disk or in logs.
- **Observability.** Every Sheets and carrier call is timed, and failures or slow calls go to a daily log. The log is
  synced to a `Logs` tab that admins can read in the app.
- **Auto-update.** Pushing a version tag runs a GitHub Actions build that publishes the Windows installer and portable
  exe. Installed apps show an update dialog. The Android app checks the same release for a newer APK.

## Tech stack

- **Electron** (desktop) and **Capacitor** (Android/iOS), sharing one UI written in **vanilla JavaScript** with no
  frontend framework
- **Chart.js** for charts, with hand-drawn SVG for the small report charts
- **Google Sheets API** with **OAuth 2.0** (desktop loopback flow with PKCE, and Custom Tabs with a reverse-scheme redirect on Android)
- **electron-builder** + **electron-updater**, with **GitHub Actions** for release builds
- **Node's built-in test runner** for unit tests of the business rules (parcel tracking rules, access control, KPI model)
- **k6** with a mock of the Sheets API to load-test the quota limits (100 vs 1,000 users opening the app at shift change)

## Getting started

### Use the app

1. Download the latest installer from [Releases](../../releases): `…-Windows-Instalador.exe` installs the app, and
   `…-Windows-Portatil.exe` runs without installing (useful on PCs without admin rights).
2. Open it and click **Sign in with Google**. On first sign-in you are registered as a new user. Choose your role
   and wait for a lead to give you access to your hub.
3. With no spreadsheet configured, the app opens in **demo mode** with fictional data, so you can explore every screen.
4. Click **?** on any screen for the guided tour.

### Run from source

Requires Node.js 20+.

```bash
npm install
```

```bash
npm start
```

```bash
npm test
```

To sign in with Google, create `google-oauth.local.json` from `google-oauth.example.json` with your own OAuth client.
It is git-ignored and must never be committed.

### Build

```bash
npm run dist:win
```

```bash
npm run dist:linux
```

```bash
npm run mobile:android
```

The last command builds the web bundle, syncs it into the Android project and opens Android Studio to build the APK.

## Project structure

```
electron/        main process: window, Google auth, Sheets access, read-only guard, logs, auto-update
js/app.js        app shell: navigation, filters, refresh, TV mode, startup
js/central.js    multi-hub: users, roles, hubs, access rules
js/base.js       per-hub data sheet: append-only storage, offline queue, batched writes
js/model.js      KPI model (series per area, targets, derived metrics such as PHD)
js/lanc.js       daily KPI entry with suggestions
js/reports.js    shift reports
js/receb.js      receiving by hour and finish-time forecast
js/piso.js       floor map, rotation, breaks, floor errors, kiosk mode
js/parcel*.js    missing-parcel investigation (rules in parcel-core.js, fully unit-tested)
js/audit.js      management audit import and analysis
js/regional*.js  pasted regional panels and HSE panel (parsing in regional-core.js, fully unit-tested)
js/consol.js     consolidated view of all hubs
js/avarias.js    damages
js/admin.js      users & hubs admin screen
js/tour.js       guided tour
js/mobile-api.js Capacitor bridge (same interface as the Electron preload)
test/            unit tests       loadtest/   k6 load test + Sheets API mock
```

## About

Designed and built by **Yuri Peixoto de Souza**, who works in logistics operations at the hub. It started as a way to
stop rebuilding charts by hand every day. Over time it grew into the tool the hub's analysts, leads and operators use
every shift, shaped by their feedback.
