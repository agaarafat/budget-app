// Quebec sales taxes, used by both the server and the interface so their totals always match.
export const GST_RATE = 0.05;
export const QST_RATE = 0.09975;

// Amounts for one entry. Each tax is worked out on the pre-tax amount and rounded to the cent,
// as on a receipt. Integer cents keep exact half-cents from rounding the wrong way.
export function entryAmounts(quantity, unitPrice, taxable) {
  const cents = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100);
  const subtotal = cents((Number(quantity) || 0) * (cents(unitPrice) / 100));
  const gst = taxable ? Math.round((subtotal * Math.round(GST_RATE * 100000)) / 100000) : 0;
  const qst = taxable ? Math.round((subtotal * Math.round(QST_RATE * 100000)) / 100000) : 0;
  return { subtotal: subtotal / 100, gst: gst / 100, qst: qst / 100, tax: (gst + qst) / 100, total: (subtotal + gst + qst) / 100 };
}
