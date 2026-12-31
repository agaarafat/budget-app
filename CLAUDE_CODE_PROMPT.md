# Prompt for Claude Code

Use this if you want Claude Code to extend the app on your PC. Open a terminal in the `budget-app` folder, run `claude`, and paste:

---

This folder is a local household budget app: Node + Express backend in `server/`, React 18 + Vite frontend in `client/`, Excel export with exceljs, charts with recharts. Uses Node's built-in `node:sqlite` (no native modules — keep it that way so it installs on Windows without build tools). Read README.md first.

Ground rules:
- It must stay fully local; no cloud services or external APIs.
- Two SQLite files in `data/`: `config.db` (categories, items, units, budgets, goals, accounts, income sources) and `budget.db` (entries, income, contributions, transfers). Keep that split. Never drop or recreate tables that hold data; add new columns with `ALTER TABLE ... ADD COLUMN` guarded by a check of `PRAGMA table_info`, and add new starter items through `MIGRATIONS` in `server/seed.js` (each runs once).
- Entries store a snapshot of category and item names, so history survives renames. Keep it that way.
- Removing categories or items is a soft delete (`active = 0`).
- Run `npm run build` and start the server to verify every change, then test the affected API endpoints with curl.

Task: <describe what you want, for example:>
- Add a "Copy last month" button on the Spending tab that loads the previous month's rows with their prices.
- Add CSV import for bank statements, mapping rows to categories.
- Add recurring income (e.g. salary on the 1st) that is added automatically each month.
- Add a password login before hosting it online.
- Version 2: add accounts (chequing, savings, credit card, cash) with opening balances, transfers, and an account on every transaction.

After any change, run the checks: start the server on a fresh `data` folder and run `node checks/verify.mjs http://localhost:3001` (all checks must pass).
