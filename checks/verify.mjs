// Independent math + validation check for the budget app. Usage: node verify.mjs http://localhost:3001
import { spreadBill, entryAmounts } from '../shared/tax.js';
const B = process.argv[2] + '/api', J = { 'content-type': 'application/json' };
const call = async (m, u, b) => { const r = await fetch(B + u, { method: m, headers: J, body: b ? JSON.stringify(b) : undefined }); return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) }; };
const must = async (m, u, b) => { const r = await call(m, u, b); if (!r.ok) throw new Error(`${m} ${u} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const cents = (n) => Math.round((n + Number.EPSILON) * 100);       // compare in integer cents
let fails = 0; const check = (name, got, want) => { const ok = cents(got) === cents(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: got ${got} want ${+want.toFixed(2)}`); };
const expectErr = async (name, m, u, b) => { const r = await call(m, u, b); const ok = !r.ok; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  rejects ${name}${ok ? ' — "' + r.body.error + '"' : ''}`); };

const cfg = await must('GET', '/config');
const cat = (n) => cfg.categories.find((c) => c.name === n);
const item = (n) => { const i = cfg.items.find((x) => x.name === n); if (!i) throw new Error('missing item ' + n); return i; };

// ---- duplicates in the item list ----
const seen = {}; let dup = 0;
for (const i of cfg.items) { const k = i.name.toLowerCase(); if (seen[k]) { dup++; console.log('DUPLICATE item name:', i.name); } seen[k] = 1; }
console.log(`${dup ? 'FAIL' : 'PASS'}  no duplicate item names across ${cfg.items.length} items in ${cfg.categories.length} categories`); if (dup) fails++;
const units = cfg.units.map((u) => u.toLowerCase()); const dupUnit = ['pack'].filter((u) => units.includes(u) && units.includes('pkt'));
console.log(`${dupUnit.length ? 'FAIL' : 'PASS'}  no duplicate units (${cfg.units.join(', ')})`); if (dupUnit.length) fails++;

// ---- budget plan with awkward numbers ----
const plan = [
  { n: 'Beef', q: 1.5, p: 14.33, f: 'monthly' },             // 21.495 -> 21.50 / month
  { n: 'Milk', q: 4, p: 5.49, f: 'monthly' },                // 21.96
  { n: "Driver's License", q: 1, p: 100, f: 'yearly' },      // 8.3333.. / month
  { n: 'Electricity', q: 1, p: 1000, f: 'yearly' },
  { n: 'Kitchen Tissues', q: 1, p: 25, f: 'yearly' },
  { n: 'Home Rent / Expenses', q: 12, p: 1000, f: 'yearly' },
  { n: 'Winter Boots', q: 3, p: 40.01, f: '' },               // no frequency: counted once in the year
];
await must('POST', '/budget-items', { rows: plan.map((x) => ({ item_id: item(x.n).id, quantity: x.q, unit_price: x.p, frequency: x.f })) });
const yearly = plan.reduce((s, x) => { const a = cents(x.q * x.p) / 100; return s + (x.f === 'monthly' ? a * 12 : a); }, 0);
const bi = await must('GET', '/budget-items');
const boots = bi.find((b) => b.item_name === 'Winter Boots');
check('an empty frequency stays empty', boots.frequency === '' ? 1 : 0, 1);
const boots2 = (await must('PUT', `/budget-items/${boots.id}`, { ...boots, note: 'x' })).find((b) => b.id === boots.id);
check('an empty frequency stays empty after an edit', boots2.frequency === '' ? 1 : 0, 1);
check('yearly budget (API sum)', bi.reduce((s, b) => s + b.yearlyExact, 0), yearly);

// ---- spending: Feb and Mar, with an outside-budget item and decimal qty ----
const spend = [
  { d: '2027-02-03', n: 'Beef', q: 1.5, p: 14.33 }, { d: '2027-02-03', n: 'Milk', q: 4, p: 5.49 },
  { d: '2027-02-10', n: 'Diapers', q: 2, p: 41.99 },                                    // outside budget
  { d: '2027-02-20', n: 'Electricity', q: 1, p: 160.37, u: 'month' },                   // different unit
  { d: '2027-03-01', n: 'Home Rent / Expenses', q: 1, p: 1000, u: 'month' },
  { d: '2027-03-05', n: 'Beef', q: 0.75, p: 15.99 },                                    // 11.9925 -> 11.99
];
await must('PUT', `/items/${item('Electricity').id}`, { default_price: 1000 }); // starter list has no prices
for (const s of spend) {
  const it = item(s.n);
  await must('POST', '/entries', { entry_date: s.d, period: 'monthly', rows: [{ category_id: it.category_id, item_id: it.id, quantity: s.q, unit: s.u ?? it.default_unit, unit_price: s.p }] });
}
const rowTotal = (s) => cents(s.q * s.p) / 100;
const feb = spend.filter((s) => s.d.startsWith('2027-02')).reduce((a, s) => a + rowTotal(s), 0);
const mar = spend.filter((s) => s.d.startsWith('2027-03')).reduce((a, s) => a + rowTotal(s), 0);
const outsideFeb = rowTotal(spend[2]);

// ---- income and savings ----
await must('POST', '/income', { rows: [{ income_date: '2027-02-01', source: 'Salary', amount: 5000 }, { income_date: '2027-02-28', source: 'Uber', amount: 612.45 }] });
await must('POST', '/goals', { name: 'Test Goal', target: 900, target_date: '2027-12-31' });
const goal = (await must('GET', '/goals')).find((g) => g.name === 'Test Goal');
await must('POST', '/contributions', { goal_id: goal.id, contrib_date: '2027-02-02', amount: 150 });
await must('POST', '/contributions', { goal_id: goal.id, contrib_date: '2027-02-15', amount: -40 });
await expectErr('withdrawing more than the goal holds', 'POST', '/contributions', { goal_id: goal.id, contrib_date: '2027-02-16', amount: -500 });

// ---- dashboard: February ----
const d = await must('GET', '/dashboard?year=2027&month=2');
check('Feb income', d.totals.income, 5612.45);
check('Feb spent', d.totals.spent, feb);
check('Feb saved (150 - 40)', d.totals.saved, 110);
check('Feb left over', d.totals.net, 5612.45 - feb - 110);
check('Feb outside-budget spend', d.totals.outsideSpent, outsideFeb);
check('Feb budgeted + outside = spent', d.totals.budgetedSpent + d.totals.outsideSpent, d.totals.spent);
check('monthly budget = yearly / 12', d.gaps.monthlyBudget, yearly / 12);
check('Feb gap = monthly budget - all expenses', d.gaps.month.gap, yearly / 12 - feb);
check('yearly budget', d.gaps.yearlyBudget, yearly);
check('year gap = yearly budget - Feb+Mar', d.gaps.year.gap, yearly - feb - mar);
check('12 × monthly budget ≈ yearly budget (within 6¢)', Math.abs(d.gaps.monthlyBudget * 12 - d.gaps.yearlyBudget) <= 0.06 ? 0 : 1, 0);
check('sum of category budgets = monthly budget', d.categories.reduce((s, c) => s + c.budget, 0), d.gaps.monthlyBudget);
check('sum of item monthly budgets = monthly budget', (await must('GET', '/budget-items')).reduce((s, b) => s + b.monthly, 0), d.gaps.monthlyBudget);
const y = await must('GET', '/dashboard?year=2027');
check('year view spent', y.totals.spent, feb + mar);
check('year view: sum of months spent', y.months.reduce((s, m) => s + m.spent, 0), feb + mar);
check('year view: category budgets sum to yearly', y.categories.reduce((s, c) => s + c.budget, 0), yearly);

// ---- validation ----
const beef = item('Beef');
await expectErr('price 0 on a spending row', 'POST', '/entries', { entry_date: '2027-02-03', rows: [{ category_id: beef.category_id, item_id: beef.id, quantity: 1, unit_price: 0 }] });
await expectErr('quantity 0 on a spending row', 'POST', '/entries', { entry_date: '2027-02-03', rows: [{ category_id: beef.category_id, item_id: beef.id, quantity: 0, unit_price: 5 }] });
const e1 = (await must('GET', '/entries?from=2027-02-01&to=2027-02-28'))[0];
await expectErr('editing a row to price "abc"', 'PUT', `/entries/${e1.id}`, { unit_price: 'abc' });
await expectErr('editing a row to a bad date', 'PUT', `/entries/${e1.id}`, { entry_date: '2027-13' });
await expectErr('an invalid item frequency', 'PUT', `/items/${beef.id}`, { frequency: 'weekly' });
await expectErr('income of $0', 'POST', '/income', { rows: [{ income_date: '2027-02-01', source: 'Salary', amount: 0 }] });

// ---- last price paid: same unit updates, different unit does not ----
const cfg2 = await must('GET', '/config');
const it2 = (n) => cfg2.items.find((x) => x.name === n);
check('Beef default price updated to last paid (15.99)', it2('Beef').default_price, 15.99);
check('Electricity yearly default kept (monthly bill did not overwrite)', it2('Electricity').default_price, 1000);

// ---- rename a category: budgeted spending must still add up ----
await must('PUT', `/categories/${cat('Meat & Poultry').id}`, { name: 'Meat' });
const d2 = await must('GET', '/dashboard?year=2027&month=2');
check('after rename: budgeted + outside = spent', d2.totals.budgetedSpent + d2.totals.outsideSpent, d2.totals.spent);
check('after rename: Meat category still shows Beef spend', (d2.categories.find((c) => c.name === 'Meat') || {}).spent ?? -1, rowTotal(spend[0]));
await must('PUT', `/categories/${cat('Meat & Poultry').id}`, { name: 'Meat & Poultry' });

// ---- slips: everything saved together is one slip ----
const slipRow = (n, p) => ({ category_id: item(n).category_id, item_id: item(n).id, quantity: 1, unit: 'each', unit_price: p });
await must('POST', '/entries', { entry_date: '2028-01-05', period: 'monthly', rows: [slipRow('Bread', 3), slipRow('Salmon', 9), slipRow('Oil', 7)] });
await must('POST', '/entries', { entry_date: '2028-01-05', period: 'monthly', rows: [slipRow('Bread', 4)] });
const slipRows = await must('GET', '/entries?from=2028-01-01&to=2028-01-31');
const slipIds = [...new Set(slipRows.map((r) => r.slip_id))];
check('two saves on one day make two slips', slipIds.length, 2);
check('first slip holds its 3 entries', slipRows.filter((r) => r.slip_id === slipIds[0]).length, 3);
const fishOnly = await must('GET', '/entries?from=2028-01-01&to=2028-01-31&category=Fish');
check('filtered slip still reports its full size', fishOnly[0].slip_items, 3);

// ---- GST/QST: 5% + 9.975%, each rounded to the cent ----
const taxRow = (q, p, taxable) => ({ category_id: item('Toys').category_id, item_id: item('Toys').id, quantity: q, unit: item('Toys').default_unit, unit_price: p, taxable });
await must('POST', '/entries', { entry_date: '2029-01-05', period: 'monthly', rows: [taxRow(10, 100, true), taxRow(10, 100, false)] });
for (const r of [taxRow(1, 20, true), taxRow(3, 0.1, true)]) await must('POST', '/entries', { entry_date: '2029-01-05', period: 'monthly', rows: [r] });
const taxed = await must('GET', '/entries?from=2029-01-01&to=2029-01-31');
check('10 x 100 with GST/QST', taxed[0].total, 1149.75);
check('10 x 100 without GST/QST', taxed[1].total, 1000);
check('exact half cent of QST rounds up (20 + 1.00 + 2.00)', taxed[2].total, 23);
check('small amount (0.30 + 0.02 + 0.03)', taxed[3].total, 0.35);
check('dashboard spending includes the tax', (await must('GET', '/dashboard?year=2029&month=1')).totals.spent, 2173.1);
check('last price paid stays before tax', (await must('GET', '/config')).items.find((x) => x.name === 'Toys').default_price, 0.1);
check('editing price keeps the tax', (await must('PUT', `/entries/${taxed[0].id}`, { unit_price: 200 })).total, 2299.5);
check('unticking removes the tax', (await must('PUT', `/entries/${taxed[0].id}`, { taxable: false })).total, 2000);
check('ticking adds the tax', (await must('PUT', `/entries/${taxed[0].id}`, { taxable: true, unit_price: 100 })).total, 1149.75);

// ---- returns: money back on the refund date, linked to the purchase ----
const buy = async (d, rows) => { await must('POST', '/entries', { entry_date: d, period: 'monthly', rows }); return must('GET', `/entries?from=${d}&to=${d}`); };
const spentIn = async (y, m) => (await must('GET', `/dashboard?year=${y}&month=${m}`)).totals;
const give = (e, quantity, d) => ({ return_date: d, slip_id: e.slip_id, rows: [{ entry_id: e.id, quantity }] });
const [b1, b2] = await buy('2030-01-10', [taxRow(10, 100, true), taxRow(3, 0.1, true)]);
check('refund of 4 of 10 x 100 with tax', (await must('POST', '/returns', give(b1, 4, '2030-02-05'))).refund, 459.9);
check('purchase month is unchanged', (await spentIn(2030, 1)).spent, 1150.1);
const feb30 = await spentIn(2030, 2);
check('refund month goes down', feb30.spent, -459.9);
check('refund month: budgeted + outside = spent', feb30.budgetedSpent + feb30.outsideSpent, feb30.spent);
await expectErr('returning more than is left', 'POST', '/returns', give(b1, 7, '2030-02-06'));
await expectErr('a refund before the purchase', 'POST', '/returns', give(b1, 1, '2030-01-09'));
await expectErr('an item from another slip', 'POST', '/returns', { ...give(b1, 1, '2030-02-06'), slip_id: -1 });
await expectErr('the same item twice', 'POST', '/returns', { ...give(b1, 1, '2030-02-06'), rows: [{ entry_id: b1.id, quantity: 4 }, { entry_id: b1.id, quantity: 4 }] });
await expectErr('a return of 0', 'POST', '/returns', give(b1, 0, '2030-02-06'));
await expectErr('changing the price of a returned purchase', 'PUT', `/entries/${b1.id}`, { unit_price: 50 });
await expectErr('deleting a returned purchase', 'DELETE', `/entries/${b1.id}`);
check('returning the rest gives back exactly the rest', (await must('POST', '/returns', give(b1, 6, '2030-02-07'))).refund, 1149.75 - 459.9);
let back = 0; for (let i = 0; i < 3; i++) back += (await must('POST', '/returns', give(b2, 1, '2030-02-08'))).refund;
check('three single returns add up to what was paid', back, 0.35);
check('everything returned: the year nets to 0', (await must('GET', '/dashboard?year=2030')).totals.spent, 0);
const ret = (await must('GET', '/entries?from=2030-02-05&to=2030-02-05'))[0];
await expectErr('returning a return', 'POST', '/returns', give(ret, 1, '2030-02-09'));
check('editing a return keeps its amount', (await must('PUT', `/entries/${ret.id}`, { note: 'store credit', quantity: 9 })).total, -459.9);
await must('DELETE', `/entries/${ret.id}`);
check('deleting a return makes the items returnable again', 10 - (await must('GET', '/entries?from=2030-01-10&to=2030-01-10'))[0].returned_qty, 4);

// ---- discounts and partly waived tax ----
const [dia, off, hand] = await buy('2032-01-10', [taxRow(1, 41.99, 2), { ...taxRow(1, 100, 1), discount: 20 }, { ...taxRow(1, 100, 1), tax_waived: 5 }]);
check('GST only: 41.99 + 2.10', dia.total, 44.09);
check('GST only: the QST counts as waived', dia.tax_saved, 4.19);
check('QST only: 100 + 9.98', (await buy('2032-02-10', [taxRow(1, 100, 3)]))[0].total, 109.98);
check('a discount comes off before tax (80 + 4 + 7.98)', off.total, 91.98);
check('a discount is not waived tax', off.tax_saved, 0);
check('waived tax comes off the tax (114.98 - 5)', hand.total, 109.98);
check('last price paid stays before the discount', (await must('GET', '/config')).items.find((x) => x.name === 'Toys').default_price, 100);
check('the tax choice is remembered', (await must('GET', '/config')).items.find((x) => x.name === 'Toys').default_tax, 3);
const jan32 = (await must('GET', '/dashboard?year=2032&month=1')).totals;
check('dashboard: discounts', jan32.discount, 20);
check('dashboard: tax waived', jan32.taxWaived, 9.19);
check('dashboard: spending is what was paid', jan32.spent, 44.09 + 91.98 + 109.98);
check('dashboard: added up for the year', jan32.notPaidYear, 20 + 9.19 + 5);
check('editing the price keeps the discount (180 + 9 + 17.95, a cent less so the bill adds up)', (await must('PUT', `/entries/${off.id}`, { unit_price: 200 })).total, 206.95);
await expectErr('a discount above the price', 'POST', '/entries', { entry_date: '2032-01-11', rows: [{ ...taxRow(1, 10, 0), discount: 10.01 }] });
await expectErr('a negative discount', 'POST', '/entries', { entry_date: '2032-01-11', rows: [{ ...taxRow(1, 10, 0), discount: -1 }] });
await expectErr('waiving more than the tax', 'POST', '/entries', { entry_date: '2032-01-11', rows: [{ ...taxRow(1, 100, 2), tax_waived: 5.01 }] });
const [part] = await buy('2033-01-10', [{ ...taxRow(3, 10, 2), discount: 1, tax_waived: 0.5 }]);
check('discount, GST only and waived tax together (29 + 1.45 - 0.50)', part.total, 29.95);
let back3 = (await must('POST', '/returns', give(part, 1, '2033-02-01'))).refund;
await expectErr('changing the discount of a returned purchase', 'PUT', `/entries/${part.id}`, { discount: 2 });
for (let i = 0; i < 2; i++) back3 += (await must('POST', '/returns', give(part, 1, '2033-02-01'))).refund;
check('returns of a discounted item add up to what was paid', back3, 29.95);
const y33 = (await must('GET', '/dashboard?year=2033')).totals;
check('everything returned: discounts net to 0', y33.discount, 0);
check('everything returned: waived tax nets to 0', y33.taxWaived, 0);
const bill = spreadBill([taxRow(1, 33.33, 1), taxRow(1, 33.33, 0), { ...taxRow(1, 33.34, 2), discount: 3.34 }], 10, 1);
check('a bill discount is split without losing a cent', bill.reduce((s, r) => s + r.discount, 0), 13.34);
check('waived tax on a bill is split without losing a cent', bill.reduce((s, r) => s + r.tax_waived, 0), 1);
check('untaxed rows get no waived tax', bill[1].tax_waived, 0);
const free = spreadBill([taxRow(1, 10, 1), taxRow(2, 5, 1)], 20, 0);
check('a discount of the whole bill leaves 0', free.reduce((s, r) => s + entryAmounts(r).total, 0), 0);

// ---- tax rounded on the whole bill, like a store ----
const sumT = (l) => l.reduce((s, r) => s + r.total, 0);
const costco = await buy('2034-01-10', [taxRow(1, 46.99, 2), taxRow(1, 24.99, 1), { ...taxRow(1, 27.99, 1), discount: 6 }]);
check('bill of 3 items (93.97 + 4.70 + 4.69)', sumT(costco), 103.36);
check('each item is within a cent of its own tax', costco.every((r) => Math.abs(r.total - entryAmounts({ ...r, gst_round: 0, qst_round: 0 }).total) < 0.011) ? 1 : 0, 1);
const slip34 = () => must('GET', '/entries?from=2034-01-10&to=2034-01-10');
await must('PUT', `/entries/${costco[0].id}`, { taxable: 3 });
await must('PUT', `/entries/${costco[1].id}`, { taxable: 3, unit_price: 25 });
await must('PUT', `/entries/${costco[2].id}`, { taxable: 3, unit_price: 28 });
check('edited to QST only (93.99 + 9.38)', sumT(await slip34()), 103.37);
await must('PUT', `/entries/${costco[0].id}`, { taxable: 2 });
await must('PUT', `/entries/${costco[1].id}`, { taxable: 1, unit_price: 24.99 });
await must('PUT', `/entries/${costco[2].id}`, { taxable: 1, unit_price: 27.99 });
check('edited back: the bill adds up again', sumT(await slip34()), 103.36);
for (const r of await slip34()) await must('POST', '/returns', give(r, 1, '2034-02-01'));
const y34 = (await must('GET', '/dashboard?year=2034')).totals;
check('returning every item gives back the whole bill', y34.spent, 0);
check('returning every item takes back the waived tax', y34.taxWaived, 0);
const many = await buy('2034-03-10', Array.from({ length: 20 }, () => taxRow(1, 1.1, 1)));
check('20 small items (22.00 + 1.10 + 2.19)', sumT(many), 25.29);
await must('DELETE', `/entries/${many[0].id}`);
check('deleting an item works the tax out again (20.90 + 1.05 + 2.08)', sumT(await must('GET', '/entries?from=2034-03-10&to=2034-03-10')), 24.03);

// ---- accounts: balances, statements and transfers ----
const acct = (name, type, opening_balance, start_date = '2031-01-01') => must('POST', '/accounts', { name, type, opening_balance, start_date });
const chk = await acct('Test Checking', 'checking', 1000), visa = await acct('Test Visa', 'credit', -200), unused = await acct('Test Unused', 'cash', 5);
const balances = async () => Object.fromEntries((await must('GET', '/accounts')).map((a) => [a.id, a.balance]));
const buyWith = (account_id, d, p) => call('POST', '/entries', { entry_date: d, period: 'monthly', account_id, rows: [taxRow(1, p, true), taxRow(1, p, false)] });
await buyWith(visa.id, '2031-01-10', 100);  // 114.98 + 100 on the card
await buyWith(chk.id, '2030-12-31', 50);    // before the start date: already in the starting amount
await must('POST', '/income', { rows: [{ income_date: '2031-01-15', source: 'Salary', amount: 2000.55, account_id: chk.id }] });
const beforeMove = (await must('GET', '/dashboard?year=2031')).totals;
await must('POST', '/transfers', { transfer_date: '2031-01-20', from_account_id: chk.id, to_account_id: visa.id, amount: 300 });
let bal = await balances();
check('checking = 1000 + income - transfer', bal[chk.id], 2700.55);
check('credit card = -200 - spending + payment', bal[visa.id], -114.98);
const afterMove = (await must('GET', '/dashboard?year=2031')).totals;
check('a transfer is not spending', afterMove.spent, beforeMove.spent);
check('a transfer is not income', afterMove.income, beforeMove.income);
const paid = (await must('GET', '/entries?from=2031-01-10&to=2031-01-10'))[0];
await must('POST', '/returns', { ...give(paid, 1, '2031-02-01'), account_id: visa.id });
check('a refund goes back to the card', (await balances())[visa.id], 0);
const feb31 = await must('GET', `/accounts/${visa.id}/statement?from=2031-02-01&to=2031-02-28`);
check('statement: balance brought forward', feb31.opening, -114.98);
check('statement: closing balance', feb31.closing, 0);
const full = await must('GET', `/accounts/${visa.id}/statement`);
check('statement: a slip is one line (slip, payment, refund)', full.rows.length, 3);
check('statement: earlier entries are counted apart', (await must('GET', `/accounts/${chk.id}/statement`)).before_start, 1);
check('statement: a period before the start date is marked', (await must('GET', `/accounts/${chk.id}/statement?from=2030-12-01&to=2030-12-31`)).not_started ? 1 : 0, 1);
check('statement: a period with the start date is not', (await must('GET', `/accounts/${chk.id}/statement?from=2030-12-01&to=2031-01-01`)).not_started ? 1 : 0, 0);
await must('PUT', `/entries/${paid.id}`, { account_id: chk.id });
bal = await balances();
check('moving an entry to another account updates both', bal[visa.id] - bal[chk.id], 114.98 - (2700.55 - 114.98));
await expectErr('spending without an account', 'POST', '/entries', { entry_date: '2031-01-10', rows: [taxRow(1, 1, false)] });
await expectErr('income without an account', 'POST', '/income', { rows: [{ income_date: '2031-01-15', source: 'Salary', amount: 1 }] });
await expectErr('a return without an account', 'POST', '/returns', give(taxed[1], 1, '2031-01-15'));
await expectErr('a transfer to the same account', 'POST', '/transfers', { transfer_date: '2031-01-20', from_account_id: chk.id, to_account_id: chk.id, amount: 1 });
await expectErr('a transfer of 0', 'POST', '/transfers', { transfer_date: '2031-01-20', from_account_id: chk.id, to_account_id: visa.id, amount: 0 });
await expectErr('two open accounts with one name', 'POST', '/accounts', { name: 'test visa', type: 'credit', opening_balance: 0, start_date: '2031-01-01' });
check('an old entry without an account can still be edited', (await must('PUT', `/entries/${taxed[1].id}`, { note: 'x' })).total, 1000);
check('a used account is closed, not deleted', (await must('DELETE', `/accounts/${visa.id}`)).closed ? 1 : 0, 1);
check('an unused account is deleted', (await must('DELETE', `/accounts/${unused.id}`)).closed ? 1 : 0, 0);
await expectErr('spending from a closed account', 'POST', '/entries', { entry_date: '2031-01-10', account_id: visa.id, rows: [taxRow(1, 1, false)] });

// ---- only a credit card can go below zero ----
const wallet = await acct('Test Wallet', 'cash', 100), bank = await acct('Test Bank', 'savings', 0), card = await acct('Test Card', 'credit', 0);
const pay = (account_id, p, extra = {}, d = '2031-03-01') => ({ entry_date: d, period: 'monthly', account_id, rows: [{ ...taxRow(1, p, false), ...extra }] });
const itemCount = async () => (await must('GET', '/config')).items.length;
const countBefore = await itemCount();
await expectErr('spending more than the account has', 'POST', '/entries', pay(wallet.id, 100.01, { item_id: 'other', new_item_name: 'Test Overdraft Item' }));
check('a refused slip adds no new item', await itemCount(), countBefore);
await expectErr('tax taking the account below zero', 'POST', '/entries', pay(wallet.id, 90, { taxable: true }));
await expectErr('a slip whose rows add up to too much', 'POST', '/entries', { ...pay(wallet.id, 60), rows: [taxRow(1, 60, false), taxRow(1, 60, false)] });
check('refused spending changes nothing', (await balances())[wallet.id], 100);
await must('POST', '/entries', pay(wallet.id, 100));
check('an account can be spent down to exactly 0', (await balances())[wallet.id], 0);
await must('POST', '/entries', pay(card.id, 500));
check('a credit card can go below zero', (await balances())[card.id], -500);
await must('POST', '/entries', pay(wallet.id, 40, {}, '2030-12-01'));
check('spending before the start date is allowed', (await balances())[wallet.id], 0);
const [spent100] = (await must('GET', '/entries?from=2031-03-01&to=2031-03-01')).filter((e) => e.account_id === wallet.id);
const [onCard] = (await must('GET', '/entries?from=2031-03-01&to=2031-03-01')).filter((e) => e.account_id === card.id);
await expectErr('raising a price above what the account has', 'PUT', `/entries/${spent100.id}`, { unit_price: 101 });
await expectErr('moving card spending to an account without the money', 'PUT', `/entries/${onCard.id}`, { account_id: wallet.id });
await expectErr('transferring more than the account has', 'POST', '/transfers', { transfer_date: '2031-03-02', from_account_id: wallet.id, to_account_id: bank.id, amount: 1 });
await must('POST', '/income', { rows: [{ income_date: '2031-03-03', source: 'Salary', amount: 50, account_id: bank.id }] });
const moved = await must('POST', '/transfers', { transfer_date: '2031-03-04', from_account_id: bank.id, to_account_id: wallet.id, amount: 50 });
const pay50 = (await must('GET', '/income?from=2031-03-03&to=2031-03-03'))[0];
await expectErr('deleting income that was already used', 'DELETE', `/income/${pay50.id}`);
await expectErr('lowering income that was already used', 'PUT', `/income/${pay50.id}`, { amount: 49 });
await must('POST', '/entries', pay(wallet.id, 50, {}, '2031-03-05'));
await expectErr('deleting a transfer whose money was spent', 'DELETE', `/transfers/${moved.id}`);
await expectErr('lowering the starting amount too far', 'PUT', `/accounts/${wallet.id}`, { opening_balance: 99 });
await expectErr('turning a card with money owed into a cash account', 'PUT', `/accounts/${card.id}`, { type: 'cash' });
await expectErr('a new cash account below zero', 'POST', '/accounts', { name: 'Test Minus', type: 'cash', opening_balance: -5, start_date: '2031-01-01' });
bal = await balances();
check('refused changes leave every balance as it was', bal[wallet.id] + bal[bank.id] + bal[card.id], -500);

// ---- refund without a slip ----
const toy = item('Toys'), toyBefore = (await must('GET', '/config')).items.find((x) => x.id === toy.id);
const refund = (x = {}) => ({ return_date: '2035-01-10', category_id: toy.category_id, item_id: toy.id, amount: 50.25, account_id: bank.id, ...x });
const bankBefore = (await balances())[bank.id];
await must('POST', '/refunds', refund());
check('refund without a slip: the account goes up', (await balances())[bank.id] - bankBefore, 50.25);
const jan35 = (await must('GET', '/dashboard?year=2035&month=1')).totals;
check('refund without a slip: spending goes down', jan35.spent, -50.25);
check('refund without a slip: not income', jan35.income, 0);
const toyAfter = (await must('GET', '/config')).items.find((x) => x.id === toy.id);
check('refund without a slip: usual price and tax stay', JSON.stringify(toyAfter) === JSON.stringify(toyBefore) ? 1 : 0, 1);
const st = (await must('GET', `/accounts/${bank.id}/statement?from=2035-01-01&to=2035-01-31`)).rows;
check('refund without a slip: shown as a refund on the statement', st.length === 1 && st[0].kind === 'refund' ? 1 : 0, 1);
const [noSlip] = await must('GET', '/entries?from=2035-01-10&to=2035-01-10');
check('editing it keeps the amount', (await must('PUT', `/entries/${noSlip.id}`, { note: 'x', unit_price: 9, entry_date: '2035-01-11' })).total, -50.25);
await expectErr('returning a refund without a slip', 'POST', '/returns', { ...give(noSlip, 1, '2035-02-01'), account_id: bank.id });
const itemsNow = await itemCount();
await expectErr('a refund of 0', 'POST', '/refunds', refund({ amount: 0, item_id: 'other', new_item_name: 'Test Refund Item' }));
await expectErr('a negative refund', 'POST', '/refunds', refund({ amount: -5 }));
await expectErr('a refund without an item', 'POST', '/refunds', refund({ item_id: '' }));
await expectErr('a refund without an account', 'POST', '/refunds', refund({ account_id: '', item_id: 'other', new_item_name: 'Test Refund Item' }));
check('a refused refund adds no new item', await itemCount(), itemsNow);
await must('POST', '/refunds', refund({ return_date: '2030-12-31', item_id: 'other', new_item_name: 'Test Refund Item' }));
check('a refund can add a new item', await itemCount(), itemsNow + 1);
check('a refund before the start date does not change the balance', (await balances())[bank.id] - bankBefore, 50.25);
await must('DELETE', `/entries/${noSlip.id}`);
check('deleting the refund takes the money off again', (await balances())[bank.id], bankBefore);

console.log(JSON.stringify({ expected: { feb, mar, yearly, outsideFeb } }));
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(fails ? 1 : 0);
