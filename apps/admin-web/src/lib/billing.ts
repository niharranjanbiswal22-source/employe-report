import { PaymentTransaction } from '../types/database';

export function formatCurrencyAmount(amount: number, currency = 'INR'): string {
  const cur = (currency || 'INR').toUpperCase();
  const symbol = cur === 'INR' ? '₹' : cur === 'USD' ? '$' : `${cur} `;
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function summarizeTransactions(transactions: PaymentTransaction[]) {
  let totalPaidRevenue = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let refundedCount = 0;

  for (const tx of transactions) {
    if (tx.status === 'paid') {
      totalPaidRevenue += Number(tx.amount_display || 0);
      paidCount += 1;
    } else if (tx.status === 'created' || tx.status === 'pending') {
      pendingCount += 1;
    } else if (tx.status === 'refunded') {
      refundedCount += 1;
    }
  }

  return {
    totalPaidRevenue,
    paidCount,
    pendingCount,
    refundedCount,
  };
}
