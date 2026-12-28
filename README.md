# Household Budget v1.0 (local)

React + Node + SQLite app that runs on your own PC. Nothing goes to the internet.

## Run it

Requires Node 22.13 or newer (`node -v`). It uses the SQLite engine built into Node, so nothing needs compiling.

```bash
git clone https://github.com/agaarafat/budget-app.git
cd budget-app
npm install          # first time only
npm start            # builds the UI and starts the app
```

Open **http://localhost:3001**.

Windows: you can also double-click `start.bat`.

For development with hot reload: `npm run dev`, then open http://localhost:5173.

## What it does

| Tab | Purpose |
|---|---|
| **Dashboard** | Switch between **Monthly** and **Yearly**. Tiles for Income, Spent (with the part outside your budget), Saved, Left over and the **budget gap**. **Budget vs expenses** shows your monthly budget next to what you actually spent each month, the gap for the month, the gap for the full year, and your pace so far this year. Also: income/spending/savings by month, left over each month, budget vs spent per category and per item, spending outside the budget, savings goals, top items, income by source. Every chart has **Show table**. |
| **Spending** | Pick date and period, then add rows: Category → Item → Qty → Unit → Price/unit. Totals calculate as you type. **Other…** in the Item list lets you type a new item, which is saved for next time; **+ New category…** does the same for categories. **Load monthly / yearly list** pre-fills the whole list. The last price you pay for an item becomes its default. |
| **Income** | Record salary, Uber, rent received, benefits, etc. New sources are remembered. Filter by date, edit, delete. |
| **Savings** | Create goals (e.g. Kurban, Zakat, vacation) with a target and optional date. Add or withdraw money; the app shows progress and how much to save per month to reach the target on time. |
| **Budgets** | Your customised budget. Pick items from your list (**Add from item list…** for many at once, or **+ Add item**, with **Other…** for a new item) and set the planned quantity, price and whether it is per month or per year. Monthly and yearly totals update as you type; changes save automatically. Items you buy that are not in the budget are counted as **outside the budget**, and the Spending form marks them. |
| **Shopping List** | The monthly, yearly or full item list grouped by category, with estimated cost. Tick items while shopping (ticks are remembered), **Print** a clean paper copy, then **Record bought items** to send them to the Spending form pre-filled. |
| **History & Export** | Filter spending by date, period, category; edit or delete rows. **Export to Excel** downloads the filtered range. |
| **Items & Categories** | Add, rename or remove categories and items; set default qty/unit/price and monthly/yearly frequency; add units. |

## Excel export

Sheets: **Summary** (income, spent, saved, left over, savings rate), **Entries**, **By Category**, **By Month**, **Item List**, **Income**, **Savings** (contributions + goal status), **Budget Plan** (your chosen items with monthly and yearly amounts) and **Budget vs Actual** (budget for the period vs spent per category, spending outside the budget, and the gap; negative gaps in red). The Summary sheet shows the monthly and yearly budget gap. Entries have an **In budget** column, and a **Current category** column that follows category renames (the summary sheets group by it). Totals are live Excel formulas.

## Where data is stored

```
data/config.db   categories, items, units, your budget plan, savings goals, income sources   (configuration)
data/budget.db   spending entries, income, savings contributions                     (what you enter)
```

Back up by copying the `data` folder. Deleting `config.db` resets the item list to the starter list on next start. Removing a category or item only hides it from the form; past entries keep their names.

## Project layout

```
server/
  index.js    Express API + serves the built UI
  db.js       opens both SQLite files, creates tables, seeds defaults
  seed.js     the starting categories/items
  finance.js  budgets, income, savings goals, dashboard API
  export.js   Excel workbook builder (exceljs)
checks/verify.mjs  automated math and validation checks (run against a fresh data folder)
client/
  src/App.jsx, Dashboard.jsx (recharts), EntryForm.jsx, Income.jsx, Savings.jsx,
      Budgets.jsx, Shopping.jsx, History.jsx, Settings.jsx, api.js, styles.css
```

## Starting item list

A new install starts with common household categories and items, with suggested quantities but no prices. The first price you pay for an item in its usual unit becomes its default. You can also set prices, and add, rename or remove items, in **Items & Categories**.

## Things to know

- **Saving for something, then paying for it.** If you put money into a savings goal (e.g. Vacation) and later pay for the trip, record the spending *and* a **Withdraw** from the goal. Otherwise the money counts twice: once as saved and once as spent.
- **Yearly bills in the monthly view.** The monthly budget spreads yearly items over 12 months. A yearly bill paid in one month makes that month look over budget; the full-year gap evens it out.
- **Last price paid** becomes an item's default only when you buy it in its usual unit. A monthly electricity bill doesn't replace the yearly electricity amount.
- **Spending rows need a quantity and a price above 0**, so loading the monthly list and saving it before entering prices is refused, with the item named.
- **Savings withdrawals** can't take a goal below $0.
- **Rounding:** every row is rounded to the cent. Monthly budget amounts are split to the cent so items and categories always add up to the total. Excel uses the same rounding.
