# Household Budget

A budget app for your household that runs on your own PC. Plan a budget, record spending, income and savings, see how you are doing on a dashboard, and export everything to Excel.

**Version 2.1** · React 18, Node.js, Express and SQLite

- **Private:** your data is saved in files on your computer. There are no accounts, cloud services or tracking, and the server only accepts connections from the same PC.
- **Simple to install:** it uses the SQLite engine built into Node.js, so there is no database to set up.

![Dashboard with monthly totals and charts comparing budget with spending](docs/screenshots/dashboard.png)

*All screenshots use made-up data.*

## Quick start

You need [Node.js](https://nodejs.org) **22.13 or newer** (check with `node -v`) and an internet connection for the first install.

```bash
git clone https://github.com/agaarafat/budget-app.git
cd budget-app
npm install
npm start
```

Then open **http://localhost:3001**. Press Ctrl+C in the terminal to stop the app.

**Windows:** after downloading the project, you can double-click `start.bat` instead. It gets the latest version of `main`, installs what is needed, starts the app and opens your browser. Without internet, or if you have unfinished code changes, it starts the version you have. To start the code as it is, on any branch, run `start.bat here`. If the page does not load at first, wait for the build to finish and refresh.

## Windows installer

For someone who does not use Git or Node.js, build one file to give them:

```bash
npm install
npm run installer
```

This makes `installer/out/HouseholdBudgetSetup.exe`, for 64-bit Windows 10 and 11. It contains everything the app needs, so nothing is downloaded when it is installed, and it never contains your data. The build downloads Node.js and Inno Setup to `installer/.cache` the first time and checks them; it does not install anything on your PC.

- **Installing:** double-click the file. It does not need an administrator. The file is not signed, so Windows may show "Windows protected your PC": choose **More info**, then **Run anyway**.
- **Using it:** open **Household Budget** from the desktop. It opens in the browser and shows an icon next to the clock. To close the app, right-click the icon and choose **Close Household Budget**.
- **First start:** a general list of categories and items (`server/seed-general.js`), with no prices, accounts or entries.
- **Data:** it is in `%LOCALAPPDATA%\Household Budget\data`, apart from the program. Updating and uninstalling keep it. To back it up, use **Settings → Cloud backup**.
- **Updating:** raise the version in `package.json`, build again and run the new file over the old version.
- **Forgot the password:** open **Reset Household Budget password** in the Start menu.

## Features

| Tab | What you can do |
|---|---|
| **Dashboard** | Switch between monthly and yearly views of income, spending, savings, money left over and the budget gap. Compare budget and spending by month, category and item. See how much you did not have to pay thanks to discounts and waived tax. Every chart can be shown as a table. |
| **Accounts** | Add your checking, savings, credit card, cash and other accounts with a starting amount. Open one to see its statement with a running balance. Transfer money between accounts. |
| **Spending** | Record purchases by category, item, quantity, unit and price. Load the whole monthly or yearly list at once, or add new items and categories as you type. Items not in your budget are marked. Choose the tax charged on each item (in Quebec: GST + QST, GST only, QST only or none) and enter discounts per item or for the whole bill. Under the form, **Return an item** records a refund: choose the slip, then how many you returned, or use **Refund without a slip** when the purchase is not in the app. |
| **Income** | Record income from any source. New sources are remembered. Filter by date, edit and delete. |
| **Savings** | Create goals with a target and an optional date, then add or withdraw money. With a date, the app shows how much to save each month. |
| **Budgets** | Choose the items you plan to buy, with a quantity and price per month or per year. Totals update as you type, and changes save automatically. |
| **Shopping List** | View the monthly, yearly or full list with estimated costs. Tick items as you shop, print the list, and send bought items to the Spending form. |
| **History & Export** | See spending as slips: everything you saved together is one slip that you can expand or collapse. **Display full list** shows every entry instead. Filter by date, period and category, edit or delete entries, and export the filtered range to Excel. |
| **Items & Categories** | Add, rename or remove categories and items, set default quantities, units and prices, and add units. |

### Screenshots

**Accounts:** see what you have and what you owe, and move money between accounts.

![Accounts tab with checking, savings, credit card and cash balances, and the transfer form](docs/screenshots/accounts.png)

**Account statement:** open an account to see what changed its balance.

![Credit card statement with spending, a refund, a payment and a running balance](docs/screenshots/statement.png)

**Budgets:** plan what you expect to buy each month or year.

![Budgets tab listing planned items with monthly and yearly totals](docs/screenshots/budgets.png)

**Shopping List:** tick items as you buy them.

![Shopping list grouped by category with six items ticked](docs/screenshots/shopping-list.png)

**Spending:** record what you bought, here filled in from the shopping list, with GST/QST on taxable items. Returns are recorded underneath.

![Spending form with six purchases, the account and tax, and a return below it](docs/screenshots/spending.png)

**History:** open a slip to see its items. Returns are marked.

![History for one month with two slips open, one of them a return](docs/screenshots/history.png)

**Savings:** follow your progress towards each goal.

![Savings tab with three goals and their progress bars](docs/screenshots/savings.png)

### First steps

1. In **Budgets**, pick the items you want to plan for and enter their prices.
2. Record your income in **Income** and your purchases in **Spending**.
3. Check the **Dashboard** to compare your plan with what you spent.

A new install comes with common household items and suggested quantities, but no prices.

## How the numbers work

- **Left over** = income − spent − saved.
- **Budget gap** = budget − all spending, including items outside your budget.
- **Monthly and yearly items:** a monthly item counts 12 times in the yearly budget. A yearly item counts as 1/12 in the monthly budget, so paying a yearly bill can make that month look over budget. The full-year gap evens it out. If you leave the frequency empty, the item counts once in the year.
- **Sales tax:** Quebec's GST and QST are used unless you choose another province or territory in **Settings → Sales tax**, or enter your own taxes there. Each purchase keeps the taxes it was saved with, so a change only affects new purchases, and editing or returning an older one still uses its own taxes. In a province with one tax, such as Ontario, you only choose whether it applies.
- **GST/QST:** with **GST + QST**, the total is the price before tax plus GST (5%) and QST (9.975%), rounded to the cent. For example, 10 × $100 comes to $1,149.75. Each tax is worked out once on the whole slip, like on a store's bill, so an item can have a cent more or less tax than it would alone. The dashboard, history and Excel export use totals with tax. Item and budget prices are used as you type them, with no tax added.
- **Part of the tax waived:** some products have only one of the two taxes. Choose **GST only** or **QST only** and the other tax counts as waived. The choice is remembered for the next time you buy the item. If the bill has less tax than the form shows and you cannot tell which item it is for, enter the difference in **Other tax waived** at the bottom; it is taken off the QST first. An item with **No tax** does not count as waived tax.
- **Discounts:** a discount is an amount in dollars for the whole row, taken off before tax. A discount on the whole bill is split over its items by price. The item's last price paid stays the price before the discount.
- **Discounts and waived tax on the dashboard:** the total for the month or year, and since your first entry. They are already left out of your spending, so they do not change the money left over. Returning an item takes its share off again.
- **Returns:** the refund is worked out from the price paid, including its discount and the GST/QST charged, and lowers your spending on the refund date, not the purchase date. A month with more refunds than purchases can show negative spending. To change the quantity, price, discount or tax of an item with a return, or to delete it, delete the return first in History.
- **Refund without a slip:** for something bought before you used the app. Enter the full amount you got back, with tax. It lowers your spending and goes to the account you choose, like any return. To change the amount, delete it in History and enter it again.
- **Accounts:** a balance is the starting amount plus income, refunds and transfers in, minus spending and transfers out. The starting amount is what you had at the beginning of the start date, so entries dated earlier do not change the balance. For a credit card you enter what you owe; a transfer to the card pays it down. Once you have an account, new spending, returns and income need one. Only a credit card can go below zero: any other account must have enough money for a payment or transfer. Transfers are never spending or income, and savings goals do not move money between accounts.
- **Outside the budget:** spending on any item that is not in your budget plan. An item you remove from the item list also counts as outside the budget.
- **Last price paid:** this becomes the item's default price when you buy it in its usual unit. The forms and shopping list use it right away.
- **Using savings:** when you pay for something you saved for, record the spending *and* a withdrawal from the goal. Otherwise the money is counted twice.
- **Renaming and removing:** past entries keep the names they were saved with. After a category is renamed, filters and category totals still include its older entries. Removing an item or category hides it and does not delete past entries.
- **Rounding:** amounts are rounded to the cent. Amounts are shown in Canadian dollars.

## Excel export

The workbook has eleven sheets, with live formulas for the main totals:

| Sheet | Contents |
|---|---|
| **Summary** | Income, spending, savings, money left over and budget gap |
| **Entries** | Each purchase and return with its taxes, discount and waived tax, whether it is in the budget, and its current category |
| **By Category** / **By Month** | Spending totals |
| **Item List** | Items with their default quantities, units and prices |
| **Income** / **Savings** | Income, savings activity and goals |
| **Budget Plan** | Planned items with monthly and yearly amounts |
| **Budget vs Actual** | Budget compared with spending for each category |
| **Accounts** / **Transfers** | Each account with its current balance, and transfers between accounts |

## Your data and backups

| File | Contents |
|---|---|
| `data/config.db` | Categories, items, units, budget plan, savings goals, accounts, income sources and user information |
| `data/budget.db` | Spending, income, savings activity and transfers |
| `data/settings.json` | Login (the password is stored scrambled) and cloud backup settings for this PC |

The `data` folder is created the first time you start the app. Git ignores it, so **it is not backed up to GitHub**.

To back up, **stop the app and copy the whole `data` folder**, including any `-wal` and `-shm` files, which can hold recent changes. To restore, stop the app and replace the folder with your copy.

**Automatic backups:** if there is a folder named `budget-data` next to the app's folder with a `backup.bat` in it, `start.bat` runs `backup.bat auto` before starting the app. If you send backups to GitHub, use a separate **private** repository. Never commit your data to a public one.

### Cloud backup (optional)

In **Settings → Cloud backup**, choose OneDrive, Google Drive, Dropbox, this PC's Documents folder or another folder. A backup on the same PC does not help if its disk fails. The app saves dated copies in a `Household Budget Backups` folder there, and the cloud's desktop app uploads them. For Google Drive or Dropbox, install its desktop app and sign in first.

- **Back up automatically** saves a copy when the app starts and a minute or two after a change. **Back up now** saves one right away.
- **Restore** replaces everything in the app with the backup you choose. Your current data is backed up first.
- The newest 10 backups are kept, plus the last one of each day for 60 days. Older ones are removed.
- Backups are not encrypted. The password and the backup settings are not included.

### Password

In **Settings → Username and password**, set a username and password and tick **Password protect this app**. The app then asks for them each time it starts. This keeps others out of the app, but it does not encrypt the files in the `data` folder.

**Forgot the password?** Close the app, run `node scripts/reset-login.mjs` in the app's folder and start it again. Your budget data is kept.

The app is made for use on your own PC. Do not put it on the internet, even with a password.

## Development

```bash
npm run dev      # development mode with live reload, at http://localhost:5173
npm run build    # build the interface into client/dist
npm run serve    # start the server without rebuilding
```

The server uses port 3001. Set the `PORT` environment variable to change it for `npm start` or `npm run serve`; development mode expects 3001. Set `HB_DATA_DIR` to keep the data in another folder.

```
server/
  index.js     API for items and spending; also serves the interface
  finance.js   budgets, income, savings goals and dashboard calculations
  accounts.js  accounts, statements and transfers
  settings.js  login and user information
  backup.js    cloud backup and restore
  db.js        creates and opens the databases
  seed.js      starter categories and items
  seed-general.js starter list of the installed Windows version
  paths.js     where the data is kept
  export.js    Excel workbook
client/src/    React interface, with one file per tab
docs/screenshots/ images used in this README
shared/
  tax.js       sales taxes by province, discounts and totals, used by the server and the interface
scripts/
  update.mjs   gets the latest version of main, used by start.bat
  reset-login.mjs removes a forgotten password
installer/
  build.mjs    builds the Windows installer
  setup.iss    what the installer does
  Launcher.cs  starts the installed app and shows its icon next to the clock
checks/
  verify.mjs   automated checks of calculations and validation
  settings.mjs automated checks of the login, backup and restore
  tax.mjs      automated checks of the sales tax setting
```

### Running the checks

> **Warning:** the checks add test entries. Run them only in a separate copy of the project with no `data` folder, never on your real data.

Start the app in the separate copy, then run this in a second terminal:

```bash
node checks/verify.mjs http://localhost:3001
node checks/settings.mjs http://localhost:3001
node checks/tax.mjs http://localhost:3001
```

## Troubleshooting

- **Port 3001 is already in use:** another copy of the app is probably running. Close its window, or press Ctrl+C in it, then start again.
- **The app does not start:** check that `node -v` shows 22.13 or newer, then run `npm install` again.
- **An update does not appear:** stop the app, start it again and refresh the page.
