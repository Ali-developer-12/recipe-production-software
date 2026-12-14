# GSN Paint

## Run

1. `npm install`
2. Copy `.env.example` to `.env`
3. Development: `npm run dev`
4. Production-like build: `npm run build`, then `npm start`
5. Tests: `npm test`
6. Browser acceptance: `npm run e2e`

Open the Vite URL shown during development. Default login: `admin` / `gsn123`.
Production: no password · Items All & Factory Items: 1122 · login: admin / gsn123.
Factory Items and Items All use protected lists with modal forms; product formulas are edited in a costing window.
Production shows material quantities only. Print preview and printed sheets intentionally contain no prices.
Customers is available from Setup → Customers. It stores customer name, city, phone, address and opening balance.
Opening balances use Dr/Cr display: positive means the customer owes us (Dr); negative means advance paid (Cr).
Issue Voucher is available from the main menu. It stores goods issued to customers with optional rates, voucher snapshots, and A4 print preview.
Customer Receipts is available from Accounts → Customer Receipts. Receipts reduce customer balances; Dr means the customer owes us.
Customer Ledger is available from General Reports → Customer Ledger. It combines opening balance, vouchers and receipts, running balances and goods issued.
Voucher numbering uses YYMM + sequence; receipt numbering uses R + YYMM + sequence. Optional voucher rates do not affect stock.
Keyboard shortcuts: Ctrl+S saves where supported, Ctrl+N creates, Ctrl+P prints, arrows navigate fields/rows, F2/Enter edits, Delete removes with confirmation, Esc closes.

## Database and factory rule

SQLite is stored at `DB_PATH` (default `./data/gsn.sqlite`). The data and backup folders are ignored by Git.
The factory rule is: **1 gallon = 100 kg**.

## Menu entries

Edit `client/src/menuConfig.js` to add or change menu entries.

## Desktop app (Electron)

Run `npm run electron:dev` to build the client and launch the desktop app. Run `npm run dist` to create the Windows x64 NSIS installer at `dist\GSN-Paint-Setup-1.0.1.exe`. The installer is unsigned, so Windows SmartScreen may require **More info → Run anyway**.

Installer version: **1.0.1**.
Install over the old version; existing user data stays in place.
Keyboard shortcuts: Enter, ↑/↓, Ctrl+S, Ctrl+N, Ctrl+P, F4, and Esc.

The database and automatic backups are stored under `%APPDATA%\GSN Paint\data` (`gsn.sqlite` and `backups`). Back up the application by copying that folder. The default login is `admin` / `gsn123`.

`better-sqlite3` is a native module. The `postdist` script rebuilds it for Node after electron-builder packages it for Electron, so `npm test` and `npm run dev` remain usable.
