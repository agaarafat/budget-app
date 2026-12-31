// Quebec sales taxes, used by both the server and the interface so their totals always match.
export const GST_RATE = 0.05;
export const QST_RATE = 0.09975;

// Amounts for one entry. Each tax is worked out on the pre-tax amount and rounded to the cent,
// as on a receipt. Integer cents keep exact half-cents from rounding the wrong way.
// A negative quantity (a return) gives the same amounts, negative.
export function entryAmounts(quantity, unitPrice, taxable) {
  const cents = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100);
  const qty = Number(quantity) || 0;
  const subtotal = cents(Math.abs(qty) * (cents(unitPrice) / 100));
  const gst = taxable ? Math.round((subtotal * Math.round(GST_RATE * 100000)) / 100000) : 0;
  const qst = taxable ? Math.round((subtotal * Math.round(QST_RATE * 100000)) / 100000) : 0;
  const out = (c) => (qty < 0 ? -c : c) / 100 + 0; // + 0 turns -0 into 0
  return { subtotal: out(subtotal), gst: out(gst), qst: out(qst), tax: out(gst + qst), total: out(subtotal + gst + qst) };
}

// Purchases carry returned_qty and refunded: what has already been returned from them.
export const qtyLeft = (e) => Math.max(0, Number((e.quantity - (e.returned_qty || 0)).toFixed(6)));

// Money back for returning `quantity` of a purchase. Returning the last of it gives back exactly
// what is left of the amount paid, so refunds never add up to more or less than the purchase.
export function refundFor(e, quantity) {
  const left = Math.round((e.total - (e.refunded || 0)) * 100) / 100;
  if (!(Number(quantity) > 0)) return 0;
  if (Number(quantity) >= qtyLeft(e)) return left;
  return Math.min(left, entryAmounts(quantity, e.unit_price, e.taxable).total);
}
