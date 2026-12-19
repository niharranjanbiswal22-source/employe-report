import { describe, expect, it } from 'vitest';
import {
  buildCompanyPaymentRows,
  formatCurrencyAmount,
  summarizeTransactions,
} from '../lib/billing';
import { Company, PaymentTransaction, Profile, Subscription } from '../types/database';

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
        amount_paise: 100,
        amount_display: 1,
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_payment_link_id: null,
        razorpay_payment_link_url: null,
        status: 'paid',
        receipt: 'rcpt_1',
        notes: { intro_first_month_offer: true },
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
    ];

    const summary = summarizeTransactions(sample);
    expect(summary.totalPaidRevenue).toBe(1);
    expect(summary.paidCount).toBe(1);
    expect(summary.pendingCount).toBe(1);

    const companies: Company[] = [
      {
        id: 'c-1',
        company_code: 'SMC001',
        company_name: 'Strongmate Chemicals Pvt. Ltd.',
        company_email: 'info@smc.com',
        company_phone: '9876543210',
        address: 'Addr',
        city: 'Ahmedabad',
        state: 'Gujarat',
        country: 'India',
        website: null,
        logo_url: null,
        status: 'active',
        rejection_reason: null,
        created_at: '2026-12-19T00:00:00Z',
        approved_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 'c-2',
        company_code: 'COMP002',
        company_name: 'Pending Traders',
        company_email: 'info@pt.com',
        company_phone: '9999999999',
        address: 'Addr 2',
        city: 'Bhubaneswar',
        state: 'Odisha',
        country: 'India',
        website: null,
        logo_url: null,
        status: 'active',
        rejection_reason: null,
        created_at: '2026-12-19T00:00:00Z',
        approved_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 'c-3',
        company_code: 'COMP003',
        company_name: 'Unpaid Trial Co',
        company_email: 'info@unpaid.com',
        company_phone: '8888888888',
        address: 'Addr 3',
        city: 'Delhi',
        state: 'Delhi',
        country: 'India',
        website: null,
        logo_url: null,
        status: 'active',
        rejection_reason: null,
        created_at: '2026-12-19T00:00:00Z',
        approved_at: null,
      },
    ];
    const subs: Subscription[] = [];
    const adminMap = new Map<string, Profile>();

    const rows = buildCompanyPaymentRows(companies, subs, sample, adminMap);
    expect(rows.find((r) => r.company.id === 'c-1')?.paymentState).toBe('paid');
    expect(rows.find((r) => r.company.id === 'c-1')?.usedIntroOffer).toBe(true);
    expect(rows.find((r) => r.company.id === 'c-2')?.paymentState).toBe('pending');
    expect(rows.find((r) => r.company.id === 'c-3')?.paymentState).toBe('unpaid');
  });
});
