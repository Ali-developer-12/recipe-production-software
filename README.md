# GSN Paint

## Run

1. `npm install`
2. Copy `.env.example` to `.env`
3. Development: `npm run dev`
4. Production-like build: `npm run build`, then `npm start`
5. Tests: `npm test`
6. Browser acceptance: `npm run e2e`

Open the Vite URL shown during development. Default login: `admin` / `gsn123`.
Items All uses the admin password as its unlock password.
Items and Items All use read-only lists with modal forms; product formulas are edited in a costing window.
Production shows material rates and costs on screen. Print preview and printed sheets intentionally contain no prices.

## Database and factory rule

SQLite is stored at `DB_PATH` (default `./data/gsn.sqlite`). The data and backup folders are ignored by Git.
The factory rule is: **1 gallon = 100 kg**.

## Menu entries

Edit `client/src/menuConfig.js` to add or change menu entries.

## Electron notes

A future Electron main process can call `startServer({ port, dbPath, staticDir })` from `server/index.js`.
The server then serves `client/dist` and the API at `/api`.
`better-sqlite3` is a native module, so Electron builds require matching Node/Electron ABI handling with `electron-rebuild`.
Store the database under Electron's `app.getPath('userData')` directory rather than the application installation folder.
