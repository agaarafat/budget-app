import ExcelJS from 'exceljs';
import { QUEBEC, entryAmounts, fitTax, taxesOf, taxTitle } from '../shared/tax.js';

const MONEY = '"$"#,##0.00';
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
const TOTAL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF5' } };

function styleHeader(ws) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = HEADER_FILL;
  row.alignment = { vertical: 'middle' };
  row.height = 20;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
}

function monthsBetween(from, to, entries) {
  if (from && to) {
    const [fy, fm] = from.split('-').map(Number), [ty, tm] = to.split('-').map(Number);
    return Math.max(1, (ty - fy) * 12 + (tm - fm) + 1);
  }
  const set = new Set(entries.map((e) => e.entry_date.slice(0, 7)));
  return Math.max(1, set.size);
}

export function buildWorkbook({ entries, cats, items, filters, income = [], contributions = [], budgets = [], budgetItems = [], goals = [], accounts = [], transfers = [], taxes = QUEBEC }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Household Budget';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true; // Excel recalculates every formula on open

  // ---- Sheet 1: Entries (Total is a live formula) ----
  // Entries can have different taxes when the province was changed, so the headers name them all.
  const used = entries.filter((e) => e.taxable).map(taxesOf);
  const unique = (list) => [...new Set(list)].join(' / ');
  const taxHead = { both: unique((used.length ? used : [taxes]).map(taxTitle)), first: unique((used.length ? used : [taxes]).map((t) => t.gst_name)),
    second: unique((used.length ? used : [taxes]).filter((t) => t.qst_rate).map((t) => t.qst_name)) || 'Second tax' };
  const ws = wb.addWorksheet('Entries');
  ws.columns = [
    { header: 'Date', key: 'entry_date', width: 12 },
    { header: 'Period', key: 'period', width: 10 },
    { header: 'Category', key: 'category_name', width: 24 },
    { header: 'Item', key: 'item_name', width: 28 },
    { header: 'Quantity', key: 'quantity', width: 10 },
    { header: 'Unit', key: 'unit', width: 9 },
    { header: 'Price / Unit', key: 'unit_price', width: 13 },
    { header: 'Total', key: 'total', width: 14 },
    { header: 'Note', key: 'note', width: 30 },
    { header: 'In budget', key: 'in_budget', width: 11 },
    { header: 'Current category', key: 'current_category', width: 24 }, // after renames; the summaries group by this
    { header: `${taxHead.both} applied`, key: 'taxed', width: 17 },
    { header: taxHead.first, key: 'gst', width: 11 },
    { header: taxHead.second, key: 'qst', width: 11 },
    { header: 'Type', key: 'type', width: 10 },
    { header: 'Purchase date (returns)', key: 'purchase_date', width: 23 },
    { header: 'Account', key: 'account_name', width: 20 },
    { header: 'Discount', key: 'discount', width: 12 },
    { header: 'Tax waived', key: 'tax_saved', width: 12 },
  ];
  entries.forEach((e, i) => {
    const r = i + 2;
    const a = entryAmounts(e), t = taxesOf(e);
    const only = [`${t.gst_name} only`, `${t.qst_name} only`];
    const tax = (rate, only) => `IF(OR(L${r}="Yes",L${r}="${only}"),ROUND((ROUND(E${r}*G${r},2)-R${r})*${rate},2),0)`;
    // Tax waived by hand, and the cent that makes a bill add up, cannot be worked out from the other
    // columns, so those amounts are plain.
    const cell = (formula, result, round) => (e.tax_waived || round ? result : { formula, result });
    ws.addRow({ ...e, type: e.return_of ? 'Return' : 'Purchase', taxed: ['No', 'Yes', ...only][fitTax(e.taxable, t)],
      gst: cell(tax(t.gst_rate, only[0]), a.gst, e.gst_round),
      qst: cell(tax(t.qst_rate, only[1]), a.qst, e.qst_round),
      // The last return of a purchase can differ by a cent to match what was paid; keep it as saved.
      total: Math.abs(a.total - e.total) < 0.005 ? { formula: `ROUND(E${r}*G${r},2)-R${r}+M${r}+N${r}`, result: e.total } : e.total });
  });
  const last = entries.length + 1;
  const taxSum = (col, k) => ({ formula: `SUM(${col}2:${col}${Math.max(last, 2)})`,
    result: entries.reduce((s, e) => s + entryAmounts(e)[k], 0) });
  const colSum = (col, k) => ({ formula: `SUM(${col}2:${col}${Math.max(last, 2)})`, result: entries.reduce((s, e) => s + e[k], 0) });
  const totalRow = ws.addRow({ item_name: 'GRAND TOTAL', gst: taxSum('M', 'gst'), qst: taxSum('N', 'qst'),
    discount: colSum('R', 'discount'), tax_saved: colSum('S', 'tax_saved'),
    total: { formula: `SUM(H2:H${Math.max(last, 2)})`, result: entries.reduce((s, e) => s + e.total, 0) } });
  totalRow.font = { bold: true };
  totalRow.fill = TOTAL_FILL;
  ws.getColumn('unit_price').numFmt = MONEY;
  ws.getColumn('total').numFmt = MONEY;
  ws.getColumn('gst').numFmt = MONEY;
  ws.getColumn('qst').numFmt = MONEY;
  ws.getColumn('discount').numFmt = MONEY;
  ws.getColumn('tax_saved').numFmt = MONEY;
  styleHeader(ws);
  ws.autoFilter = { from: 'A1', to: `S${Math.max(last, 1)}` };

  // ---- Sheet 2: Summary by category (SUMIF against Entries) ----
  const sum = wb.addWorksheet('By Category');
  sum.columns = [
    { header: 'Category', key: 'c', width: 28 },
    { header: 'Monthly', key: 'm', width: 14 },
    { header: 'Yearly', key: 'y', width: 14 },
    { header: 'Total', key: 't', width: 14 },
  ];
  const names = [...new Set([...cats.map((c) => c.name), ...entries.map((e) => e.current_category)])];
  const rng = (col) => `Entries!$${col}$2:$${col}$${Math.max(last, 2)}`;
  names.forEach((n, i) => {
    const r = i + 2;
    const of = (p) => entries.filter((e) => e.current_category === n && e.period === p).reduce((s, e) => s + e.total, 0);
    sum.addRow({
      c: n,
      m: { formula: `SUMIFS(${rng('H')},${rng('K')},A${r},${rng('B')},"monthly")`, result: of('monthly') },
      y: { formula: `SUMIFS(${rng('H')},${rng('K')},A${r},${rng('B')},"yearly")`, result: of('yearly') },
      t: { formula: `SUMIF(${rng('K')},A${r},${rng('H')})`, result: entries.filter((e) => e.current_category === n).reduce((s, e) => s + e.total, 0) },
    });
  });
  const sl = names.length + 1;
  const st = sum.addRow({ c: 'TOTAL',
    m: { formula: `SUM(B2:B${Math.max(sl, 2)})` }, y: { formula: `SUM(C2:C${Math.max(sl, 2)})` }, t: { formula: `SUM(D2:D${Math.max(sl, 2)})` } });
  st.font = { bold: true };
  st.fill = TOTAL_FILL;
  ['m', 'y', 't'].forEach((k) => (sum.getColumn(k).numFmt = MONEY));
  styleHeader(sum);

  // ---- Sheet 3: By month ----
  const bm = wb.addWorksheet('By Month');
  bm.columns = [{ header: 'Month', key: 'm', width: 12 }, { header: 'Total', key: 't', width: 14 }, { header: 'Rows', key: 'n', width: 8 }];
  const months = {};
  entries.forEach((e) => {
    const m = e.entry_date.slice(0, 7);
    months[m] ??= { t: 0, n: 0 };
    months[m].t += e.total; months[m].n += 1;
  });
  Object.keys(months).sort().forEach((m) => bm.addRow({ m, t: Math.round(months[m].t * 100) / 100, n: months[m].n }));
  bm.getColumn('t').numFmt = MONEY;
  styleHeader(bm);

  // ---- Sheet 4: Item list (config) ----
  const il = wb.addWorksheet('Item List');
  il.columns = [
    { header: 'Category', key: 'category_name', width: 24 },
    { header: 'Item', key: 'name', width: 28 },
    { header: 'Frequency', key: 'frequency', width: 11 },
    { header: 'Default Qty', key: 'default_qty', width: 12 },
    { header: 'Default Unit', key: 'default_unit', width: 12 },
    { header: 'Default Price', key: 'default_price', width: 13 },
    { header: 'Planned Total', key: 'planned', width: 14 },
  ];
  items.forEach((it, i) => {
    const r = i + 2;
    il.addRow({ ...it, planned: { formula: `IF(OR(D${r}="",F${r}=""),"",D${r}*F${r})` } });
  });
  il.getColumn('default_price').numFmt = MONEY;
  il.getColumn('planned').numFmt = MONEY;
  styleHeader(il);

  // ---- Sheet 5: Income ----
  const inc = wb.addWorksheet('Income');
  inc.columns = [
    { header: 'Date', key: 'income_date', width: 12 },
    { header: 'Source', key: 'source', width: 22 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Note', key: 'note', width: 30 },
    { header: 'Account', key: 'account_name', width: 20 },
  ];
  income.forEach((r) => inc.addRow(r));
  const incLast = income.length + 1;
  const it = inc.addRow({ source: 'TOTAL', amount: { formula: `SUM(C2:C${Math.max(incLast, 2)})`, result: income.reduce((s, r) => s + r.amount, 0) } });
  it.font = { bold: true }; it.fill = TOTAL_FILL;
  inc.getColumn('amount').numFmt = MONEY;
  styleHeader(inc);

  // ---- Sheet 6: Savings ----
  const sv = wb.addWorksheet('Savings');
  sv.columns = [
    { header: 'Date', key: 'contrib_date', width: 12 },
    { header: 'Goal', key: 'goal_name', width: 24 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Note', key: 'note', width: 30 },
  ];
  contributions.forEach((r) => sv.addRow(r));
  const svLast = contributions.length + 1;
  const svt = sv.addRow({ goal_name: 'TOTAL', amount: { formula: `SUM(C2:C${Math.max(svLast, 2)})`, result: contributions.reduce((s, r) => s + r.amount, 0) } });
  svt.font = { bold: true }; svt.fill = TOTAL_FILL;
  sv.getColumn('amount').numFmt = MONEY;
  sv.addRow({});
  const gh = sv.addRow({ contrib_date: 'Goal', goal_name: 'Target', amount: 'Saved (all time)', note: 'Target date' });
  gh.font = { bold: true };
  goals.forEach((g) => {
    const r = sv.addRow({ contrib_date: g.name, goal_name: g.target, amount: g.saved, note: g.target_date || '' });
    r.getCell(2).numFmt = MONEY; r.getCell(3).numFmt = MONEY;
  });
  styleHeader(sv);
  sv.autoFilter = { from: 'A1', to: `D${Math.max(svLast, 1)}` };

  // ---- Sheet 7: Budget Plan (your chosen items) ----
  const bp = wb.addWorksheet('Budget Plan');
  bp.columns = [
    { header: 'Category', key: 'category_name', width: 24 },
    { header: 'Item', key: 'item_name', width: 30 },
    { header: 'Quantity', key: 'quantity', width: 10 },
    { header: 'Unit', key: 'unit', width: 9 },
    { header: 'Price / Unit', key: 'unit_price', width: 13 },
    { header: 'Frequency', key: 'frequency', width: 11 },
    { header: 'Amount', key: 'amount', width: 13 },
    { header: 'Monthly', key: 'monthly', width: 13 },
    { header: 'Yearly', key: 'yearly', width: 13 },
  ];
  budgetItems.forEach((b, i) => {
    const r = i + 2;
    bp.addRow({ ...b,
      amount: { formula: `ROUND(C${r}*E${r},2)`, result: b.amount },
      monthly: { formula: `I${r}/12`, result: b.yearlyExact / 12 },
      yearly: { formula: `IF(F${r}="monthly",G${r}*12,G${r})`, result: b.yearlyExact } });
  });
  const bpLast = budgetItems.length + 1;
  const bpt = bp.addRow({ item_name: 'TOTAL BUDGET',
    monthly: { formula: `SUM(H2:H${Math.max(bpLast, 2)})` }, yearly: { formula: `SUM(I2:I${Math.max(bpLast, 2)})` } });
  bpt.font = { bold: true }; bpt.fill = TOTAL_FILL;
  ['unit_price', 'amount', 'monthly', 'yearly'].forEach((k) => (bp.getColumn(k).numFmt = MONEY));
  styleHeader(bp);
  bp.autoFilter = { from: 'A1', to: `I${Math.max(bpLast, 1)}` };

  // ---- Sheet 8: Budget vs Actual (per category, plus spending outside the budget) ----
  const nMonths = monthsBetween(filters?.from, filters?.to, entries);
  const E = (col) => `Entries!$${col}$2:$${col}$${Math.max(last, 2)}`;
  const bv = wb.addWorksheet('Budget vs Actual');
  bv.columns = [
    { header: 'Category', key: 'c', width: 28 },
    { header: 'Monthly budget', key: 'm', width: 15 },
    { header: `Budget (${nMonths} mo)`, key: 'b', width: 16 },
    { header: 'Spent (budget items)', key: 's', width: 19 },
    { header: 'Gap (budget - spent)', key: 'r', width: 19 },
    { header: 'Used %', key: 'p', width: 10 },
  ];
  budgets.forEach((b, i) => {
    const r = i + 2;
    bv.addRow({
      c: b.name,
      m: { formula: `SUMIF('Budget Plan'!$A$2:$A$${Math.max(bpLast, 2)},A${r},'Budget Plan'!$H$2:$H$${Math.max(bpLast, 2)})`, result: b.monthly },
      b: { formula: `B${r}*${nMonths}` },
      s: { formula: `SUMIFS(${E('H')},${E('K')},A${r},${E('J')},"Yes")` },
      r: { formula: `C${r}-D${r}` },
      p: { formula: `IF(C${r}=0,"",D${r}/C${r})` },
    });
  });
  const bvLast = budgets.length + 1;
  const bt = bv.addRow({ c: 'TOTAL', m: { formula: `SUM(B2:B${Math.max(bvLast, 2)})` }, b: { formula: `SUM(C2:C${Math.max(bvLast, 2)})` },
    s: { formula: `SUM(D2:D${Math.max(bvLast, 2)})` }, r: { formula: `SUM(E2:E${Math.max(bvLast, 2)})` },
    p: { formula: `IF(C${bvLast + 1}=0,"",D${bvLast + 1}/C${bvLast + 1})` } });
  bt.font = { bold: true }; bt.fill = TOTAL_FILL;
  bv.addRow({});
  const out = bv.addRow({ c: 'Spent outside the budget', s: { formula: `SUMIF(${E('J')},"No",${E('H')})` } });
  out.font = { italic: true };
  const all = bv.addRow({ c: 'All expenses vs budget', b: { formula: `C${bvLast + 1}` }, s: { formula: `D${bvLast + 1}+D${bvLast + 3}` },
    r: { formula: `C${bvLast + 4}-D${bvLast + 4}` } });
  all.font = { bold: true };
  ['m', 'b', 's', 'r'].forEach((k) => (bv.getColumn(k).numFmt = MONEY));
  bv.getColumn('p').numFmt = '0%';
  bv.addConditionalFormatting({
    ref: `E2:E${bvLast + 4}`,
    rules: [{ type: 'cellIs', operator: 'lessThan', formulae: [0], style: { font: { color: { argb: 'FFDC3C3D' }, bold: true } } }],
  });
  styleHeader(bv);

  // ---- Sheet 9: Accounts (balances today, whatever the dates of the export) ----
  const ac = wb.addWorksheet('Accounts');
  ac.columns = [
    { header: 'Account', key: 'name', width: 26 },
    { header: 'Type', key: 'type', width: 12 },
    { header: 'Start date', key: 'start_date', width: 12 },
    { header: 'Starting amount', key: 'opening_balance', width: 16 },
    { header: 'Balance (owed = negative)', key: 'balance', width: 25 },
    { header: 'Status', key: 'status', width: 10 },
  ];
  accounts.forEach((a) => ac.addRow({ ...a, status: a.active ? 'Open' : 'Closed' }));
  ac.getColumn('opening_balance').numFmt = MONEY;
  ac.getColumn('balance').numFmt = MONEY;
  styleHeader(ac);

  // ---- Sheet 10: Transfers ----
  const tr = wb.addWorksheet('Transfers');
  tr.columns = [
    { header: 'Date', key: 'transfer_date', width: 12 },
    { header: 'From', key: 'from_name', width: 22 },
    { header: 'To', key: 'to_name', width: 22 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Note', key: 'note', width: 30 },
  ];
  transfers.forEach((t) => tr.addRow(t));
  tr.getColumn('amount').numFmt = MONEY;
  styleHeader(tr);

  // ---- Sheet 0: Summary (first tab) ----
  const su = wb.addWorksheet('Summary');
  su.columns = [{ header: 'Summary', key: 'k', width: 26 }, { header: 'Amount', key: 'v', width: 16 }];
  const fl = [filters?.category && `category ${filters.category}`, filters?.period && `${filters.period} entries`].filter(Boolean).join(', ');
  su.addRow({ k: 'Period', v: `${filters?.from || 'all'} to ${filters?.to || 'all'} (${nMonths} mo)${fl ? ' · spending filtered to ' + fl : ''}` });
  su.addRow({ k: 'Income', v: { formula: `Income!C${incLast + 1}` } });                                  // B3
  su.addRow({ k: 'Spent (all expenses)', v: { formula: `Entries!H${last + 1}` } });                     // B4
  su.addRow({ k: 'Saved', v: { formula: `Savings!C${svLast + 1}` } });                                  // B5
  const lo = su.addRow({ k: 'Left over (income - spent - saved)', v: { formula: 'B3-B4-B5' } });         // B6
  lo.font = { bold: true }; lo.fill = TOTAL_FILL;
  su.addRow({ k: 'Savings rate', v: { formula: 'IF(B3=0,"",B5/B3)' } });                                // B7
  su.addRow({});
  su.addRow({ k: 'Monthly budget', v: { formula: `'Budget Plan'!H${bpLast + 1}` } });                    // B9
  su.addRow({ k: 'Yearly budget', v: { formula: `'Budget Plan'!I${bpLast + 1}` } });                     // B10
  su.addRow({ k: `Budget for this period (${nMonths} mo)`, v: { formula: `B9*${nMonths}` } });           // B11
  su.addRow({ k: 'Spent on budget items', v: { formula: `'Budget vs Actual'!D${bvLast + 1}` } });        // B12
  su.addRow({ k: 'Spent outside the budget', v: { formula: `'Budget vs Actual'!D${bvLast + 3}` } });     // B13
  const gap = su.addRow({ k: 'Gap: budget - all expenses', v: { formula: 'B11-B4' } });                  // B14
  gap.font = { bold: true }; gap.fill = TOTAL_FILL;
  su.addRow({ k: 'Yearly budget left after these expenses', v: { formula: 'B10-B4' } });                  // B15
  su.addRow({});
  su.addRow({ k: 'Discounts (already taken off)', v: { formula: `Entries!R${last + 1}` } });             // B17
  su.addRow({ k: 'Tax waived (already taken off)', v: { formula: `Entries!S${last + 1}` } });            // B18
  [3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 17, 18].forEach((r) => (su.getRow(r).getCell(2).numFmt = MONEY));
  su.getRow(7).getCell(2).numFmt = '0%';
  su.addConditionalFormatting({ ref: 'B14:B15',
    rules: [{ type: 'cellIs', operator: 'lessThan', formulae: [0], style: { font: { color: { argb: 'FFDC3C3D' }, bold: true } } }] });
  su.getColumn('k').width = 36;
  styleHeader(su);
  su.autoFilter = undefined;
  wb.views = [{ activeTab: 0 }];
  // Move Summary to the front.
  const sheets = wb.worksheets;
  sheets.forEach((s) => (s.orderNo = s.name === 'Summary' ? -1 : s.orderNo));

  return wb;
}
