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

// Amounts for one entry: { quantity, unit_price, taxable, discount, tax_waived }.
// The discount comes off before tax. Each tax is worked out on what is left and rounded to the cent,
// as on a receipt. tax_waived is an extra amount taken off the tax, QST first. tax_saved is all the
// tax not charged on a taxed item: the GST or QST that did not apply, plus tax_waived.
// Integer cents keep exact half-cents from rounding the wrong way.
// A negative quantity (a return) gives the same amounts, negative.
export function entryAmounts({ quantity, unit_price, taxable, discount, tax_waived }) {
  const qty = Number(quantity) || 0;
  const code = taxCode(taxable);
  const gross = cents(Math.abs(qty) * (cents(unit_price) / 100));
  const off = Math.min(gross, Math.abs(cents(discount)));
  const subtotal = gross - off;
  const fullGst = code ? rate(subtotal, GST_RATE) : 0;
  const fullQst = code ? rate(subtotal, QST_RATE) : 0;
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

// Adds a discount and waived tax for the whole bill to its rows: the discount by price, the waived
// tax by the tax charged. Each row keeps its share, so returns and category totals stay right.
export function spreadBill(rows, billDiscount, billWaived) {
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const prices = rows.map((r) => cents(entryAmounts(r).subtotal));
  const offs = split(Math.min(cents(billDiscount), sum(prices)), prices);
  const discounted = rows.map((r, i) => ({ ...r, discount: (cents(r.discount) + offs[i]) / 100 }));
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
