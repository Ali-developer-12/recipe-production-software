# PHASE 1 — Repo foundation, login, legacy menu, UI kit, DB, and the Items page
(Read `00_SPEC_COMMON.md` fully first. It is the law; this file is the task list.)

## Goal
From an empty folder, create the complete working skeleton of GSN Paint and finish the first real screen (**Items**). After this phase the owner can: `npm install` → `npm run dev` → see the login → log in (`admin` / `gsn123`) → see the red/cream legacy menu → Setup → Items → add / edit / delete items.

## Tasks
1. **Repo setup** per spec sections 2–4: folders, root `package.json` scripts (`dev`, `build`, `start`, `test`, `e2e`, `seed`), `.env.example`, `.env` (copied, not committed), `.gitignore` (spec contents), `data/.gitkeep`, `README.md` (run steps, default login, "1 gallon = 100 kg" rule, how to add a menu entry in `menuConfig.js`), `git init` and a first commit (message: "Phase 1: foundation").
2. **Server:** Express app (`createApp`, `startServer`), SQLite connection (`db.js`, WAL, foreign keys), **migration runner** + `001_init.sql` creating **all tables from spec section 5** (even those used in later phases), automatic DB backup copy before pending migrations on an existing DB, seed first user from `.env` (bcrypt hash), `auth.js` (JWT middleware), routes: `POST /api/login`, `POST /api/unlock`, `POST /api/change-password` (unlock + change are fully used in Phase 2 but implement + test them here), Items CRUD.
3. **Items API** (`/api/items`, login required): `GET ?search=`, `POST`, `PUT /:id`, `DELETE /:id`. Server-side validation: name & code required, unique (case-insensitive), price ≥ 0 (numeric, max 3 decimals). Delete is refused with a clear message if the item is used in any formula (`Item is used in formula of <product> / <type>`).
4. **Client shell:** `App.jsx` screen state (login → menu → screen), `api.js` (fetch wrapper adding the token, relative `/api`), `config.js` (company name from `/api/config` → `{companyName}` so the UI shows `GSN Paint`), `menuConfig.js`.
5. **Login screen** (spec 7.3) and error message box on wrong credentials.
6. **Main menu** (spec 7.1): header band, crimson stripe-bars with the **concave arc**, entries `Production`, `Setup` (flyout: `Items All`, `Items`), `Exit`. `Production` and `Items All` entries open a temporary plain khaki screen titled with their name until Phases 2–3 (title strip + ✕ Close only). Exit → login.
7. **Legacy UI kit** in `client/src/components/` (spec 7.2): `TitleStrip`, `Toolbar` (inline SVG icons, tooltips, disabled states), `BlockCaption`, `LegacyGrid` (editable white / read-only grey cells, row selector, selected row highlight, empty filler rows, keyboard Tab/Enter, cell types text/number/checkbox/lookup), `FindPopup`, `MessageBox` (info/warning/question, OK or Yes/No), `PasswordDialog` (UI used in Phase 2), plus `theme.css` with the variables. Build them generic enough to be reused in Phases 2–3 — but do not build anything not used.
8. **Items screen** (`GSN Paint - [Items]`): one block caption **ITEM LIST** and one `LegacyGrid` with columns `ID` (grey), `Name`, `Code`, `Price` — **only these**. Toolbar: Insert, Save, Delete (Yes/No confirm), First/Prev/Next/Last (move selection), **Find** (Find popup by name/code). Save shows `Transaction complete: N records applied and saved.`; validation errors via message box. No password on this screen.
9. **Tests (`node --test`)**: login ok/wrong, JWT required, unlock + change-password (hash stored, old password stops working, new works), items validation (empty, duplicate name, duplicate code with different case, negative price), delete-blocked-when-used (insert a formula line directly in the test), migrations run twice without error.
10. **Seed script** `npm run seed` (spec section 9) — only the items part is needed now, but build the whole script skeleton so later phases just extend it.

## Do NOT
Add stock, extra menu entries, a settings page, a router library, a UI library, TypeScript, dark mode, or any page not listed. Do not start Items All or Production logic yet.

## Acceptance — show it, don't claim it
Run `npm install` on a clean clone, then `npm run dev`. Screenshots in `/screenshots`:
- `phase1_login.png`
- `phase1_menu.png` — header band, bars with the visible concave arc, only Production / Setup / Exit
- `phase1_setup_flyout.png` — Items All, Items
- `phase1_items.png` — grid with 5 seeded items, one row selected
- `phase1_items_validation.png` — a duplicate-code message box
- `phase1_find_popup.png`
Also: `npm test` passes, second app start runs no migrations, `.env` and `data/*.sqlite` are not tracked by git (`git status` clean after use). Report per spec section 10.
