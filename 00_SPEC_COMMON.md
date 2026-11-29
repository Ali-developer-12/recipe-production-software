# 00 — GSN PAINT: PROJECT SPEC (give this file to the agent with EVERY phase file)

New, clean repository. **Company: GSN Paint.** A small factory app: raw **Items** → products in **Items All** (with particulars + per-kg formula, all on ONE page) → **Production** (scaling + print). Built as React + Express + SQLite now, wrapped in Electron later (not in this task).

The UI must look like an OLD legacy program the owner uses (red/cream menu, khaki Oracle-Forms-style screens, grey/white grids, plain print sheet) — but **clean**: no clutter, no extra features.

---

## 1. Hard rules (read twice)
1. **Do exactly what is in this spec. Do NOT add anything extra:** no stock/inventory, no purchase/sales/accounts/reports, no dashboards, no charts, no dark mode, no multi-language, no user management, no settings page, no extra screens, no placeholder/"coming soon" menu entries, no UI component library (MUI, Bootstrap, Tailwind, Ant …), no TypeScript, no state-management library, no ORM. If something is unclear, take the default written here and list it under "Assumptions" in the report — do not invent features.
2. **"Done" means visible and working.** After each phase: start the app with the documented command, open it in a real browser (Playwright/Chromium), click through the screens, and save screenshots to `/screenshots/phaseN_*.png`. Unit tests alone are not proof. Never write "implemented" for something you did not see running; if part is missing, start the report with `PARTIAL` and list it.
3. **Windows-friendly and Electron-ready:** use `path.join`, no bash-only scripts (use Node scripts / cross-platform npm packages), no absolute paths, no hard-coded ports, API base URL is relative (`/api`).
4. **No Electron, no exe, no installer in this task.** Only keep the code ready for it (section 4).
5. Plain JavaScript (ES modules). Keep the code small, readable and commented where logic is not obvious.
6. Install everything yourself (`npm install`), commit nothing secret. The repo must run from a fresh clone with: `npm install` then `npm run dev`.

## 2. Tech stack (fixed — use only these)
- **Client:** React 18 + Vite (`@vitejs/plugin-react`), plain CSS files (CSS variables for the theme). No router needed — use a simple `screen` state in `App.jsx` (menu → screen → back to menu). No other runtime dependency.
- **Server:** Node 18+ , Express 4, `better-sqlite3`, `bcryptjs`, `jsonwebtoken`, `dotenv`, `decimal.js`. (`cors` only if really needed in dev; prefer the Vite proxy.)
- **Dev/test tools:** `concurrently` (run client+server), `node:test` (server unit tests, built in), `playwright` (dev only, for screenshots / end-to-end script).
- **DB:** SQLite file via better-sqlite3 (synchronous, `PRAGMA foreign_keys = ON`, WAL mode).

## 3. Repository layout
```
gsn-paint/
  package.json            # root scripts: dev, build, start, test, e2e
  .env.example            # committed (no real secrets)
  .env                    # created from .env.example by the agent, NOT committed
  .gitignore
  README.md               # how to run, default login, rules (1 gallon = 100 kg)
  data/                   # SQLite file lives here (ignored by git, keep .gitkeep)
  docs/phases/            # these spec files
  screenshots/            # proof screenshots (commit them)
  server/
    package.json (or root)  index.js  app.js  db.js  auth.js
    migrations/001_init.sql ...     # numbered, idempotent runner with schema_version table
    routes/ (auth.js items.js products.js production.js)
    lib/ calc.js  prodNo.js
    test/ *.test.js
  client/
    package.json  vite.config.js  index.html
    src/ main.jsx App.jsx config.js menuConfig.js api.js
         theme.css  components/ (legacy UI kit)  screens/ (Items, ItemsAll, Production)
```
Root `package.json` scripts: `dev` (server + client together), `build` (client build), `start` (server serving `client/dist`, production-like), `test` (server tests), `e2e` (Playwright screenshots script). Use npm workspaces or simple separate installs — whichever is simplest, but `npm install` at the root must be enough.

### `.env.example`
```
COMPANY_NAME=GSN Paint
PORT=4000
DB_PATH=./data/gsn.sqlite
JWT_SECRET=change-me-long-random-string
ADMIN_USERNAME=admin
ADMIN_PASSWORD=gsn123
```
(`ADMIN_*` are used **only to seed the first user** when the users table is empty. After that the password lives hashed in the DB.)

### `.gitignore` (at least)
```
node_modules/
.env
data/*.sqlite
data/*.sqlite-wal
data/*.sqlite-shm
data/backups/
client/dist/
dist/
*.log
.DS_Store
```

## 4. Electron-ready (just structure, no Electron code)
- `server/app.js` exports `createApp({ dbPath })`; `server/index.js` exports `startServer({ port, dbPath, staticDir })` and also starts itself when run directly. Reads `PORT`, `DB_PATH` from env.
- In production mode the server serves `client/dist` (SPA fallback) so Electron can later open `http://localhost:PORT`.
- DB path and port are configurable, never hard-coded. The DB directory is created if missing.
- The client only talks to `/api/...` (Vite dev proxy → server).

## 5. Database (SQLite, migrations)
Migration runner: reads `server/migrations/NNN_name.sql` in order, records applied numbers in `schema_version`, safe to run on every start (runs only new ones, each in a transaction). Take a copy of the DB file into `data/backups/` before applying a pending migration to an existing DB.

Tables (names fixed):
```
users(id PK, username UNIQUE, password_hash)
items(id PK, name TEXT UNIQUE COLLATE NOCASE, code TEXT UNIQUE COLLATE NOCASE, price REAL NOT NULL DEFAULT 0)
products(id PK, name TEXT UNIQUE COLLATE NOCASE)
particulars(id PK, product_id FK→products ON DELETE CASCADE, sr INTEGER, type TEXT NULL, f_code TEXT, valid INTEGER DEFAULT 1, UNIQUE(product_id, sr))
formula_lines(id PK, particular_id FK→particulars ON DELETE CASCADE, item_id FK→items ON DELETE RESTRICT, value_per_kg REAL NOT NULL, line_order INTEGER, UNIQUE(particular_id, item_id))
productions(id PK, prod_no TEXT UNIQUE, prod_date TEXT, product_id INTEGER NULL (FK→products ON DELETE SET NULL), product_name TEXT, particular_id INTEGER NULL (FK ON DELETE SET NULL), shade TEXT NULL, quantity REAL, unit TEXT CHECK(unit IN ('KG','GALLON')), created_at TEXT)
production_lines(id PK, production_id FK→productions ON DELETE CASCADE, item_name TEXT, qty REAL, line_order INTEGER)
```
- A product **without real particulars** owns one hidden *default particular* (`type NULL`, `sr 1`) created lazily when the user opens/saves its formula. A product that has real particulars (type not NULL) ignores the default one.
- `f_code` = `<product_id>-<sr>` (e.g. `3-2`).
- `production_lines` + `product_name` + `shade` are **snapshots**: changing/deleting formulas, items or products later never changes saved productions.

## 6. Auth
- **App login screen first** (cream/crimson legacy style): fields Username, Password, button Login. Default **username `admin`, password `gsn123`** (seeded hashed with bcrypt). Wrong login → classic message box "Invalid username or password".
- Server returns a JWT (expiry 12 h, secret from `.env`); all `/api` routes except login require it. Token kept in memory (+ sessionStorage); a **Logout** entry is NOT added to the menu — closing/Exit returns to the login screen.
- **Items All is protected again by a password popup every time it is opened:** the user re-enters the admin password (`gsn123`); `POST /api/unlock` verifies it and returns a short-lived (30 min) unlock token that the Items All endpoints require (header `X-Unlock`). Popup: title `WINDOW1`, label *Enter Password*, masked box, buttons **Ok / Cancel / Change Password**. Change Password = old + new + confirm (min 4 chars) → changes the admin password (used by both login and the Items All gate). Verified on the **server**.
- The **Items** page and **Production** need only the normal login.

## 7. Theme (legacy look, clean)
CSS variables (tune by eye to the description; these are starting values):
```
--cream:#E9E0C6   --crimson:#B3132F   --khaki:#DAD8C0   --cell-white:#FFFFFF
--cell-grey:#C8C8C8  --grid-line:#6B6B5A  --select-blue:#2A4FA8  --teal:#2E9C95  --text:#111
Fonts: UI = Tahoma/Arial 13px; menu bars Arial 14px; header band italic bold serif (Georgia/Times).
```
### 7.1 Main menu screen (home, after login)
- Whole screen cream background. Title/top strip text: `GSN Paint`.
- A **full-width crimson header band** near the top with **italic bold serif white text, right-aligned: `GSN Paint`** (value from `COMPANY_NAME`).
- Below it a **vertical stack of horizontal crimson bars** on the left edge, each ≈ 22 px tall, 3 px gap, **white text, left-aligned**. The **right edge of the bars forms a smooth concave arc "("**: top bars longest (~320 px), shrinking toward the middle (~267 px), growing again toward the bottom (~293 px). Compute widths from a curve over the bar index (`width = minW + (maxW-minW) * ((i-mid)/mid)^2`, handle few bars gracefully). Hover = bold text. Large empty cream area to the right.
- **Menu entries (only these, in this order):** `Production`, `Setup`, `Exit`.
  `Setup` opens a flyout of crimson bars (same arc style) to its right: `Items All`, `Items`. Flyout closes on outside click / Esc.
  Entries come from `client/src/menuConfig.js` (an array) so more can be added later by editing one file.
- Bottom status line (small, left): `Record: 1/1` style hint is NOT needed on the menu — show `GSN Paint` only. (Do not add fake data.)
- `Exit` returns to the login screen.

### 7.2 Child screens (Items, Items All, Production)
Full window area, khaki background, a thin **title strip** at the top: `GSN Paint - [Items]` (screen name in brackets) with a red **✕ Close** button at the right that returns to the menu. Under it a **toolbar** of flat icon buttons (inline SVG, tooltip on hover): **Insert (new), Save, Delete, First, Prev, Next, Last, Print (Production only)** + **Find** where specified. Only buttons that work are shown. No fake Oracle menu bar (Action/Edit/Query…) — it is NOT built.
- Block captions: small **white label box with bold dark text** (`ITEM LIST`, `PARTICULARS`, `FORMULA`). Production uses **teal** captions (`Production`, `Material`).
- Grids: thin dark grid lines, bold centred header row, **white cells = editable, grey (#C8C8C8) = read-only/calculated**, a narrow grey row-selector column on the left, selected row = blue (`--select-blue`) with white text, vertical scrollbar, always show a few empty white rows at the bottom of a grid.
- Inputs: white box, 1 px dark border; bold label on the left.
- **Find popup (lookup):** modal, title = field name, `Find:` box pre-filled `%`, list below, buttons **Find / OK / Cancel**; typing filters; double-click or OK selects; Esc cancels. Lookup fields have a small `...` button.
- **Message box:** modal, title **Forms**, icon (info / warning / question), text, **OK** (confirmation boxes: **Yes / No**). Success text: `Transaction complete: N records applied and saved.`
- Keyboard: Tab/Enter next cell, Esc closes popups, Ctrl+S saves.
- Target window 1280×720 and 1920×1080; no page-level horizontal scrolling.

### 7.3 Login screen
Cream background, crimson header band with `GSN Paint`, a small centered khaki panel: Username, Password, **Login** button. Nothing else.

## 8. Business rules
- **Items** = raw materials. Fields: Name, Code, Price. Nothing else (no unit, no stock).
- **Items All** = finished products. Product → particulars (Type: WHITE, DARK GREY …) → each particular has its **own formula for 1 KG**.
- **Formula row:** material (picked from Items via Find popup) + **Value** (how much of that material goes into **1 KG** of the finished particular; just a number, no unit) + Rate (= item price, grey) + Cost Value (= Value × Rate, grey). Footer: sum of Value, sum of Cost. Duplicate material in one formula is rejected. If sum of Value ≠ 1.000 (±0.001) show a warning (not a block).
- **Production calculation — factory rule: 1 GALLON = 100 KG**
```
qty_in_kg = quantity              if unit == KG
qty_in_kg = quantity * 100        if unit == GALLON
line_qty  = value_per_kg * qty_in_kg
total     = sum(line_qty)
```
  Use `decimal.js`; display 3 decimals; examples (must be unit tests): 0.296 × 5 KG = 1.480 · 0.296 × 2 GALLON = 59.200 · formula summing 1.000 × 1 GALLON → total 100.000 · quantity 0 → "Enter quantity".
- **No stock handling anywhere** (not for items, not for products, not on production).

## 9. Seed data (dev only, via a script `npm run seed`, NOT run automatically)
Items: WATER, STAR, SODA-P, R-CMC, BR 4 N (any prices). Product `AAM GUTKA` with particulars WHITE and DARK GREY with different formulas (each summing 1.000), plus one product with no particulars and a formula. Used for screenshots/e2e.

## 10. Report format (end of every phase — short)
1. `DONE` or `PARTIAL` (+ what is missing) — first line.
2. How to run + click path to each screen.
3. Files created/changed.
4. Screenshot file names.
5. Tests run and result.
6. Assumptions made (anything not literally in the spec).
