// Quebec sales taxes, used by both the server and the interface so their totals always match.
export const GST_RATE = 0.05;
export const QST_RATE = 0.09975;

// Which taxes the store charged, saved in entries.taxable. 2 and 3 are products with part of the
// tax waived, such as diapers, which have GST but no QST.
export const TAX_CHOICES = [[0, 'No tax'], [1, 'GST + QST'], [2, 'GST only'], [3, 'QST only']];
export const taxCode = (v) => { const n = Number(v); return [1, 2, 3].includes(n) ? n : 0; };
export const taxLabel = (v) => TAX_CHOICES[taxCode(v)][1];

const cents = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100);
const rate = (amount, r) => Math.round((amount * Math.round(r * 100000)) / 100000);

// Amounts for one entry: { quantity, unit_price, taxable, discount, tax_waived, gst_round, qst_round }.
// The discount comes off before tax. Each tax is worked out on what is left and rounded to the cent.
// gst_round and qst_round are the cent added or taken off so the bill adds up (see roundBill). tax_waived is an extra amount taken off the tax, QST first. tax_saved is all the
// tax not charged on a taxed item: the GST or QST that did not apply, plus tax_waived.
// Integer cents keep exact half-cents from rounding the wrong way.
// A negative quantity (a return) gives the same amounts, negative.
export function entryAmounts({ quantity, unit_price, taxable, discount, tax_waived, gst_round, qst_round }) {
  const qty = Number(quantity) || 0;
  const code = taxCode(taxable);
  const gross = cents(Math.abs(qty) * (cents(unit_price) / 100));
  const off = Math.min(gross, Math.abs(cents(discount)));
  const subtotal = gross - off;
  const sign = qty < 0 ? -1 : 1;
  const fullGst = code ? Math.max(0, rate(subtotal, GST_RATE) + (code === 3 ? 0 : sign * Math.round((gst_round || 0) * 100))) : 0;
  const fullQst = code ? Math.max(0, rate(subtotal, QST_RATE) + (code === 2 ? 0 : sign * Math.round((qst_round || 0) * 100))) : 0;
  let gst = code === 3 ? 0 : fullGst;
  let qst = code === 2 ? 0 : fullQst;
  const waived = Math.min(gst + qst, Math.abs(cents(tax_waived)));
  const fromQst = Math.min(qst, waived);
  qst -= fromQst;
  gst -= waived - fromQst;
  const out = (c) => (qty < 0 ? -c : c) / 100 + 0; // + 0 turns -0 into 0
  return { gross: out(gross), discount: out(off), subtotal: out(subtotal), gst: out(gst), qst: out(qst), tax: out(gst + qst),
    tax_waived: out(waived), tax_saved: out(fullGst + fullQst - gst - qst), total: out(subtotal + gst + qst) };
}

// Splits an amount over rows in proportion to their weights, to the cent, with no cent lost.
// A row never gets more than its weight when the amount is at most the sum of the weights.
function split(amount, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let sum = 0, given = 0;
  return weights.map((w) => {
    sum += w;
    const upTo = total ? Math.round((amount * sum) / total) : 0;
    const share = upTo - given;
    given = upTo;
    return share;
  });
}

// A store works out each tax once on the whole bill, so rounding it on every item can be a cent or
// more off. This sets gst_round and qst_round on the rows that were rounded the most, so the items
// add up to the bill. Rows where locked(row) is true keep what they have.
export function roundBill(rows, locked = () => false) {
  const out = rows.map((r) => (locked(r) ? { ...r } : { ...r, gst_round: 0, qst_round: 0 }));
  for (const [key, r, notCharged] of [['gst_round', GST_RATE, 3], ['qst_round', QST_RATE, 2]]) {
    const taxed = out.filter((e) => taxCode(e.taxable) && taxCode(e.taxable) !== notCharged)
      .map((e) => ({ e, base: cents(entryAmounts(e).subtotal) }));
    let diff = rate(taxed.reduce((s, x) => s + x.base, 0), r)
      - taxed.reduce((s, x) => s + rate(x.base, r) + Math.round((x.e[key] || 0) * 100), 0);
    const step = Math.sign(diff);
    const missing = (x) => step * (x.base * r - rate(x.base, r)); // how far its own rounding was off
    for (const x of taxed.filter((y) => !locked(y.e)).sort((a, b) => missing(b) - missing(a))) {
      if (!diff) break;
      x.e[key] = step / 100;
      diff -= step;
    }
  }
  return out;
}

// Adds a discount and waived tax for the whole bill to its rows: the discount by price, the waived
// tax by the tax charged. Each row keeps its share, so returns and category totals stay right.
export function spreadBill(rows, billDiscount, billWaived) {
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const prices = rows.map((r) => cents(entryAmounts(r).subtotal));
  const offs = split(Math.min(cents(billDiscount), sum(prices)), prices);
  const discounted = roundBill(rows.map((r, i) => ({ ...r, discount: (cents(r.discount) + offs[i]) / 100 })));
  const taxes = discounted.map((r) => cents(entryAmounts(r).tax));
  const waived = split(Math.min(cents(billWaived), sum(taxes)), taxes);
  return discounted.map((r, i) => ({ ...r, tax_waived: waived[i] / 100 }));
}

// Purchases carry returned_qty, refunded, returned_discount, returned_waived and returned_tax_saved:
// what has already been returned from them.
export const qtyLeft = (e) => Math.max(0, Number((e.quantity - (e.returned_qty || 0)).toFixed(6)));

// What returning `quantity` of a purchase gives back: the refund (total), and its share of the
// discount and waived tax. Returning the last of it gives back exactly what is left of each,
// so returns never add up to more or less than the purchase.
export function returnAmounts(e, quantity) {
  const qty = Number(quantity);
  if (!(qty > 0)) return { total: 0, discount: 0, tax_waived: 0, tax_saved: 0 };
  const less = (a, b) => (cents(a) - cents(b)) / 100;
  const left = { total: less(e.total, e.refunded), discount: less(e.discount, e.returned_discount),
    tax_waived: less(e.tax_waived, e.returned_waived), tax_saved: less(e.tax_saved, e.returned_tax_saved) };
  if (qty >= qtyLeft(e)) return left;
  const share = (k) => Math.min(left[k], cents(((e[k] || 0) * qty) / e.quantity) / 100);
  const part = { discount: share('discount'), tax_waived: share('tax_waived') };
  const a = entryAmounts({ quantity: qty, unit_price: e.unit_price, taxable: e.taxable, ...part });
  return { ...part, total: Math.min(left.total, a.total), tax_saved: Math.min(left.tax_saved, a.tax_saved) };
}
export const refundFor = (e, quantity) => returnAmounts(e, quantity).total;
