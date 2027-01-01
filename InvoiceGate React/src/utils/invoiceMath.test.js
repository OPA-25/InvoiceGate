import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateLineTotal, hasTaxInclusiveLineTotals, recalculateFinancialTotals } from './invoiceMath.js';

const gstInvoice = {
  subtotal: '6850.00',
  discount: '0.00',
  taxAmount: '1233.00',
  totalAmount: '8083.00',
  amountDue: '8083.00',
  items: [
    { quantity: '10', unitPrice: '285.00', totalAmount: '3363.00' },
    { quantity: '2', unitPrice: '1450.00', totalAmount: '3422.00' },
    { quantity: '5', unitPrice: '220.00', totalAmount: '1298.00' },
  ],
};

test('tax-inclusive GST lines recalculate without adding tax twice', () => {
  assert.equal(hasTaxInclusiveLineTotals(gstInvoice), true);

  const recalculated = recalculateFinancialTotals(gstInvoice);
  assert.equal(recalculated.subtotal, '6850.00');
  assert.equal(recalculated.totalAmount, '8083.00');
  assert.equal(recalculated.amountDue, '8083.00');
});

test('editing a tax-inclusive line keeps the inferred GST rate', () => {
  assert.equal(
    calculateLineTotal({ quantity: '11', unitPrice: '285.00' }, gstInvoice),
    '3699.30'
  );
});

test('tax-exclusive lines continue to sum to subtotal before tax is added', () => {
  const invoice = {
    subtotal: '100.00',
    discount: '0.00',
    taxAmount: '18.00',
    totalAmount: '118.00',
    items: [{ quantity: '1', unitPrice: '100.00', totalAmount: '100.00' }],
  };

  assert.equal(hasTaxInclusiveLineTotals(invoice), false);
  const recalculated = recalculateFinancialTotals(invoice);
  assert.equal(recalculated.subtotal, '100.00');
  assert.equal(recalculated.totalAmount, '118.00');
});
