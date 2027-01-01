function numericValue(value) {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function hasTaxInclusiveLineTotals(data) {
  const items = data.items || [];
  const subtotal = numericValue(data.subtotal);
  const total = numericValue(data.totalAmount);
  if (items.length === 0 || subtotal === null || subtotal <= 0 || total === null) return false;

  const completeItems = items.every((item) =>
    numericValue(item.quantity) !== null &&
    numericValue(item.unitPrice) !== null &&
    numericValue(item.totalAmount) !== null
  );
  if (!completeItems) return false;

  const pretaxSum = roundMoney(items.reduce(
    (sum, item) => sum + numericValue(item.quantity) * numericValue(item.unitPrice),
    0
  ));
  const lineTotalSum = roundMoney(items.reduce(
    (sum, item) => sum + numericValue(item.totalAmount),
    0
  ));
  return Math.abs(pretaxSum - roundMoney(subtotal)) <= 0.05 &&
    Math.abs(lineTotalSum - roundMoney(total)) <= 0.05;
}

export function calculateLineTotal(item, invoice) {
  const quantity = numericValue(item.quantity);
  const unitPrice = numericValue(item.unitPrice);
  if (quantity === null || unitPrice === null) return item.totalAmount;

  const baseAmount = quantity * unitPrice;
  const itemTaxRate = numericValue(item.taxRate);
  let taxRate = itemTaxRate ?? 0;
  if (itemTaxRate === null && hasTaxInclusiveLineTotals(invoice)) {
    const subtotal = numericValue(invoice.subtotal);
    const invoiceTax = numericValue(invoice.taxAmount);
    const discount = numericValue(invoice.discount) ?? 0;
    const total = numericValue(invoice.totalAmount);
    const inferredTax = invoiceTax ?? (
      subtotal !== null && total !== null ? total + discount - subtotal : null
    );
    if (subtotal !== null && subtotal > 0 && inferredTax !== null) {
      taxRate = inferredTax / subtotal * 100;
    }
  }
  return (baseAmount * (1 + taxRate / 100)).toFixed(2);
}

export function recalculateFinancialTotals(data) {
  const inclusiveLines = hasTaxInclusiveLineTotals(data);
  const lineSum = (data.items || []).reduce((sum, item) => {
    const amount = inclusiveLines
      ? (numericValue(item.quantity) ?? 0) * (numericValue(item.unitPrice) ?? 0)
      : numericValue(item.totalAmount) ?? 0;
    return sum + amount;
  }, 0);
  const discount = numericValue(data.discount) ?? 0;
  const tax = numericValue(data.taxAmount) ?? 0;
  const subtotal = data.items?.length > 0
    ? (lineSum > 0 ? roundMoney(lineSum) : numericValue(data.subtotal) ?? 0)
    : numericValue(data.subtotal) ?? 0;
  const total = subtotal - discount + tax;

  return {
    ...data,
    subtotal: subtotal.toFixed(2),
    totalAmount: total.toFixed(2),
    amountDue: total.toFixed(2),
  };
}
