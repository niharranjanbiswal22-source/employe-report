import { describe, expect, it } from 'vitest';
import { formatCurrencyAmount, summarizeTransactions } from '../lib/billing';
import { PaymentTransaction } from '../types/database';

describe('Billing & Revenue Summary Helpers', () => {
  it('formats INR and USD currency amounts cleanly', () => {
    expect(formatCurrencyAmount(499, 'INR')).toBe('₹499');
    expect(formatCurrencyAmount(1499.5, 'INR')).toBe('₹1,499.5');
    expect(formatCurrencyAmount(29, 'USD')).toBe('$29');
  });

  it('summarizes paid revenue and transaction statuses accurately', () => {
    const sample: PaymentTransaction[] = [
      {
        id: 'tx-1',
        company_id: 'c-1',
        subscription_id: null,
        initiated_by: null,
        plan_code: 'BASIC',
        billing_cycle: 'monthly',
        provider: 'razorpay',
        currency: 'INR',
        amount_paise: 49900,
        amount_display: 499,
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_payment_link_id: null,
        razorpay_payment_link_url: null,
        status: 'paid',
        receipt: 'rcpt_1',
        notes: {},
        failure_reason: null,
        paid_at: '2026-12-19T00:00:00Z',
        created_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 'tx-2',
        company_id: 'c-2',
        subscription_id: null,
        initiated_by: null,
        plan_code: 'BUSINESS',
        billing_cycle: 'yearly',
        provider: 'razorpay_link',
        currency: 'INR',
        amount_paise: 1499000,
        amount_display: 14990,
        razorpay_order_id: null,
        razorpay_payment_id: null,
        razorpay_payment_link_id: 'plink_1',
        razorpay_payment_link_url: 'https://rzp.io/i/test',
        status: 'created',
        receipt: 'rcpt_2',
        notes: {},
        failure_reason: null,
        paid_at: null,
        created_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 'tx-3',
        company_id: 'c-3',
        subscription_id: null,
        initiated_by: null,
        plan_code: 'BASIC',
        billing_cycle: 'monthly',
        provider: 'manual',
        currency: 'INR',
        amount_paise: 49900,
        amount_display: 499,
        razorpay_order_id: null,
        razorpay_payment_id: 'MANUAL-1',
        razorpay_payment_link_id: null,
        razorpay_payment_link_url: null,
        status: 'refunded',
        receipt: 'rcpt_3',
        notes: {},
        failure_reason: 'Duplicate payment',
        paid_at: '2026-12-19T00:00:00Z',
        created_at: '2026-12-19T00:00:00Z',
      },
    ];

    const summary = summarizeTransactions(sample);
    expect(summary.totalPaidRevenue).toBe(499);
    expect(summary.paidCount).toBe(1);
    expect(summary.pendingCount).toBe(1);
    expect(summary.refundedCount).toBe(1);
  });
});
