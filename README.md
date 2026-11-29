# GSN Paint

Legacy-style paint recipe foundation. Requirements are in `00_SPEC_COMMON.md` and `docs/phases/PHASE_1_Foundation_Login_Menu_Items.md`.

## Run
1. `npm install`
2. Copy `.env.example` to `.env` (defaults: admin / gsn123).
3. `npm run dev`, then open the Vite URL shown in the terminal.

Login → Setup → Items. Factory rule for production: 1 gallon = 100 kg. Add menu entries in `client/src/menuConfig.js`.
