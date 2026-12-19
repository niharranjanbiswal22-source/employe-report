import { Company, PaymentTransaction, Profile, Subscription } from '../types/database';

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

export interface CompanyPaymentSummaryRow {
  company: Company;
  admin: Profile | null;
  subscription: Subscription | null;
  paymentState: 'paid' | 'pending' | 'unpaid';
  paidCount: number;
  totalPaid: number;
  lastPaidTx: PaymentTransaction | null;
  lastAttemptTx: PaymentTransaction | null;
  usedIntroOffer: boolean;
}

export function buildCompanyPaymentRows(
  companies: Company[],
  subscriptions: Subscription[],
  transactions: PaymentTransaction[],
  adminByCompany: Map<string, Profile>
): CompanyPaymentSummaryRow[] {
  const subMap = new Map<string, Subscription>();
  for (const s of subscriptions) {
    if (!subMap.has(s.company_id)) subMap.set(s.company_id, s);
  }

  const txByCompany = new Map<string, PaymentTransaction[]>();
  for (const tx of transactions) {
    const arr = txByCompany.get(tx.company_id) ?? [];
    arr.push(tx);
    txByCompany.set(tx.company_id, arr);
  }

  return companies.map((company) => {
    const list = txByCompany.get(company.id) ?? [];
    const paidTxs = list.filter((t) => t.status === 'paid');
    const pendingTxs = list.filter((t) => t.status === 'created' || t.status === 'pending');
    const totalPaid = paidTxs.reduce((sum, t) => sum + Number(t.amount_display || 0), 0);
    const usedIntroOffer = paidTxs.some(
      (t) => Boolean((t.notes as Record<string, unknown> | undefined)?.intro_first_month_offer)
    );

    const paymentState: 'paid' | 'pending' | 'unpaid' =
      paidTxs.length > 0 ? 'paid' : pendingTxs.length > 0 ? 'pending' : 'unpaid';

    return {
      company,
      admin: adminByCompany.get(company.id) ?? null,
      subscription: subMap.get(company.id) ?? null,
      paymentState,
      paidCount: paidTxs.length,
      totalPaid,
      lastPaidTx: paidTxs[0] ?? null,
      lastAttemptTx: list[0] ?? null,
      usedIntroOffer,
    };
  });
}
