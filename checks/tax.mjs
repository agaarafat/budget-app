// Checks the sales tax setting: other provinces, taxes typed by hand, and that past entries keep theirs.
// Run it only in a separate copy, never on your real data. Usage: node checks/tax.mjs http://localhost:3001
import ExcelJS from 'exceljs';
const B = process.argv[2] + '/api';
let fails = 0;
const call = async (m, u, b) => {
  const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
};
const must = async (...a) => { const r = await call(...a); if (!r.ok) throw new Error(`${a[0]} ${a[1]}: ${JSON.stringify(r.body)}`); return r.body; };
const is = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`); };
const refused = async (name, b) => is(`refused: ${name}`, (await call('PUT', '/settings/tax', b)).ok, false);

const it = (await must('GET', '/config')).items[0];
const acc = await must('POST', '/accounts', { name: 'Tax Test', type: 'checking', opening_balance: 100000, start_date: '2040-01-01' });
const row = (price, taxable, extra = {}) => ({ category_id: it.category_id, item_id: it.id, quantity: 1, unit: it.default_unit, unit_price: price, taxable, ...extra });
const buy = async (day, ...rows) => { await must('POST', '/entries', { entry_date: day, period: 'monthly', account_id: acc.id, rows }); return must('GET', `/entries?from=${day}&to=${day}`); };
const totals = (list) => list.map((e) => e.total);

is('Quebec is the default', (await must('GET', '/config')).taxes.region, 'QC');
const [qc, qcGst] = await buy('2040-01-01', row(100, 1), row(100, 2));
is('Quebec: 100 + 5 + 9.98, and GST only', [qc.total, qcGst.total], [114.98, 105]);

await must('PUT', '/settings/tax', { region: 'ON' });
const on = await buy('2040-01-02', row(100, 1), row(100, 0), row(100, 2), row(100, 3));
is('Ontario: HST 13%; a choice from before with the first tax pays it, one without does not', totals(on), [113, 100, 113, 100]);
is('Ontario: nothing counts as waived', on.map((e) => e.tax_saved), [0, 0, 0, 0]);
is('the client cannot choose its own rate', totals(await buy('2040-01-03', row(100, 1, { gst_rate: 0, qst_rate: 0 }))), [113]);

is('a Quebec entry keeps its taxes when edited', (await must('PUT', `/entries/${qc.id}`, { unit_price: 200, gst_rate: 0.5 })).total, 229.95);
is('editing one entry leaves the others on its slip', (await must('GET', '/entries?from=2040-01-01&to=2040-01-01')).find((e) => e.id === qcGst.id).total, 105);
const back = await must('POST', '/returns', { return_date: '2040-01-05', slip_id: qc.slip_id, account_id: acc.id, rows: [{ entry_id: qc.id, quantity: 1 }] });
is('a return gives back the Quebec taxes', back.refund, 229.95);
const ret = (await must('GET', '/entries?from=2040-01-05&to=2040-01-05'))[0];
is('the return keeps the Quebec taxes too', [ret.gst_name, ret.qst_name, ret.qst_rate], ['GST', 'QST', 0.09975]);

await must('PUT', '/settings/tax', { region: 'BC' });
const bc = await buy('2040-01-06', row(100, 1), row(100, 3));
is('British Columbia: GST + PST, and PST only', totals(bc), [112, 107]);
const cents = await buy('2040-01-07', ...Array.from({ length: 20 }, () => row(1.1, 1)));
is('tax is rounded on the whole bill (22 + 1.10 + 1.54)', Math.round(totals(cents).reduce((a, b) => a + b, 0) * 100), 2464);

const own = await must('PUT', '/settings/tax', { region: 'custom', name1: 'VAT', rate1: 17.5, name2: '', rate2: '' });
is('a tax typed by hand', [own.gst_name, own.gst_rate, own.qst_rate], ['VAT', 0.175, 0]);
is('a tax typed by hand is used', totals(await buy('2040-01-08', row(100, 1))), [117.5]);
await refused('an unknown province', { region: 'XX' });
await refused('no first tax', { region: 'custom', name1: '', rate1: '' });
await refused('a negative rate', { region: 'custom', name1: 'A', rate1: -1 });
await refused('a second name without a rate', { region: 'custom', name1: 'A', rate1: 5, name2: 'B' });
await refused('twice the same name', { region: 'custom', name1: 'A', rate1: 5, name2: 'a', rate2: 5 });
await refused('a name that would break an Excel formula', { region: 'custom', name1: 'A"&B', rate1: 5 });
is('refused changes keep the setting', (await must('GET', '/settings')).taxes.gst_name, 'VAT');

// Excel: the formulas must give what was saved, with the rates of each entry.
const book = new ExcelJS.Workbook();
await book.xlsx.load(await (await fetch(`${B}/export?from=2040-01-01&to=2040-01-31`)).arrayBuffer());
const ws = book.getWorksheet('Entries');
const heads = ws.getRow(1).values;
is('Excel headers name every tax', [heads[13], heads[14]], ['GST / HST / VAT', 'QST / PST']);
const rates = new Set();
let off = 0, n = 0;
ws.eachRow((r, i) => {
  if (i === 1 || i === ws.rowCount) return;
  n++;
  const num = (c) => { const v = r.getCell(c).value; return typeof v === 'object' && v ? v.result ?? 0 : v; };
  for (const c of [13, 14]) { const f = r.getCell(c).formula; if (f) rates.add(/\*([\d.]+),2\),0\)$/.exec(f)[1]); }
  if (Math.abs(num(7) * num(5) - num(18) + num(13) + num(14) - num(8)) > 0.005) off++;
});
is(`Excel: price, tax and total agree on ${n} rows`, off, 0);
is('Excel formulas use the rates of each entry', [...rates].sort(), ['0', '0.05', '0.07', '0.09975', '0.13', '0.175']);

await must('PUT', '/settings/tax', { region: 'QC' });
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(fails ? 1 : 0);
