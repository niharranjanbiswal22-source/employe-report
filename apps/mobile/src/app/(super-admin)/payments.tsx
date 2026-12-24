import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  Search,
  Wallet,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, EmptyState, FieldInput, PrimaryButton, StatusBadge } from '@/components/UI';
import { showAlert } from '@/lib/alert';
import { formatPlanPrice } from '@/lib/razorpay';
import { extractEdgeFunctionError, supabase } from '@/lib/supabase';
import {
  Company,
  CompanySubscription,
  PaymentTransaction,
  Profile,
  SubscriptionPlan,
} from '@/types/database';

type BillingTab = 'recharges' | 'history' | 'plans';
type PaidFilter = 'all' | 'paid' | 'unpaid';

export default function SuperAdminPaymentsMobile() {
  const [tab, setTab] = useState<BillingTab>('recharges');
  const [paidFilter, setPaidFilter] = useState<PaidFilter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [subscriptions, setSubscriptions] = useState<CompanySubscription[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [planDrafts, setPlanDrafts] = useState<Record<string, Partial<SubscriptionPlan>>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        { data: compData },
        { data: profData },
        { data: subData },
        { data: txData },
        { data: planData },
      ] = await Promise.all([
        supabase.from('companies').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('id, company_id, full_name, email, phone, role'),
        supabase.from('subscriptions').select('*').order('created_at', { ascending: false }),
        supabase.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('subscription_plans').select('*').order('price_monthly'),
      ]);

      setCompanies((compData ?? []) as Company[]);
      setProfiles((profData ?? []) as Profile[]);
      setSubscriptions((subData ?? []) as CompanySubscription[]);
      setTransactions((txData ?? []) as PaymentTransaction[]);
      const loadedPlans = (planData ?? []) as SubscriptionPlan[];
      setPlans(loadedPlans);
      const drafts: Record<string, Partial<SubscriptionPlan>> = {};
      loadedPlans.forEach((p) => {
        drafts[p.plan_code] = { ...p };
      });
      setPlanDrafts(drafts);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const companyById = new Map(companies.map((c) => [c.id, c]));
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const adminByCompany = new Map<string, Profile>();
  profiles.forEach((p) => {
    if (p.company_id && p.role === 'company_admin' && !adminByCompany.has(p.company_id)) {
      adminByCompany.set(p.company_id, p);
    }
  });

  const subByCompany = new Map<string, CompanySubscription>();
  subscriptions.forEach((s) => {
    if (!subByCompany.has(s.company_id)) subByCompany.set(s.company_id, s);
  });

  const paidTxs = transactions.filter((t) => t.status === 'paid');
  const totalRevenue = paidTxs.reduce((sum, t) => sum + Number(t.amount_display || 0), 0);

  const companyRows = companies.map((c) => {
    const sub = subByCompany.get(c.id) ?? null;
    const cTxs = transactions.filter((t) => t.company_id === c.id);
    const lastPaid = cTxs.find((t) => t.status === 'paid') ?? null;
    const lastAttempt = cTxs[0] ?? null;
    const admin = adminByCompany.get(c.id) ?? null;
    const totalPaid = cTxs
      .filter((t) => t.status === 'paid')
      .reduce((acc, t) => acc + Number(t.amount_display || 0), 0);
    return {
      company: c,
      admin,
      sub,
      lastPaid,
      lastAttempt,
      totalPaid,
      hasPaid: Boolean(lastPaid),
    };
  });

  const paidCompaniesCount = companyRows.filter((r) => r.hasPaid).length;
  const unpaidCompaniesCount = companyRows.filter((r) => !r.hasPaid).length;

  const filteredRows = companyRows.filter((r) => {
    if (paidFilter === 'paid' && !r.hasPaid) return false;
    if (paidFilter === 'unpaid' && r.hasPaid) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.company.company_name.toLowerCase().includes(q) ||
      (r.company.company_code ?? '').toLowerCase().includes(q) ||
      (r.admin?.full_name ?? '').toLowerCase().includes(q) ||
      (r.admin?.email ?? '').toLowerCase().includes(q) ||
      (r.lastPaid?.razorpay_payment_id ?? '').toLowerCase().includes(q)
    );
  });

  const handleManualPaid = async (company: Company, planCode: 'BASIC' | 'BUSINESS' | 'ENTERPRISE') => {
    setBusyId(company.id);
    try {
      const { data, error } = await supabase.functions.invoke('razorpay-payments', {
        body: {
          action: 'record_manual_payment',
          companyId: company.id,
          planCode,
          billingCycle: 'monthly',
          referenceNote: 'Recorded via Mobile Super Admin',
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Could not record payment.');
        showAlert('Error', msg);
        return;
      }
      showAlert('Marked Paid', `${company.company_name} activated on ${planCode}.`);
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantFreeYear = async (company: Company) => {
    setBusyId(company.id);
    try {
      const d = new Date();
      d.setFullYear(d.getFullYear() + 1);
      const endDate = d.toISOString().slice(0, 10);
      const existing = subByCompany.get(company.id);
      const payload = {
        company_id: company.id,
        plan_name: existing?.plan_name && existing.plan_name !== 'FREE_TRIAL' ? existing.plan_name : 'BUSINESS',
        status: 'active' as const,
        start_date: new Date().toISOString().slice(0, 10),
        end_date: endDate,
        employee_limit: Math.max(existing?.employee_limit ?? 0, 100),
        storage_limit_mb: Math.max(existing?.storage_limit_mb ?? 0, 10240),
      };
      const { error } = existing
        ? await supabase.from('subscriptions').update(payload).eq('id', existing.id)
        : await supabase.from('subscriptions').insert(payload);
      if (error) {
        showAlert('Error', error.message);
        return;
      }
      showAlert('Granted', `${company.company_name} is now FREE until ${endDate}.`);
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncTx = async (txId: string) => {
    setBusyId(txId);
    try {
      const { data, error } = await supabase.functions.invoke('razorpay-payments', {
        body: { action: 'sync_transaction_status', transactionId: txId },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Sync failed.');
        showAlert('Error', msg);
        return;
      }
      showAlert('Synced', `Transaction status: ${String(data?.status || 'checked').toUpperCase()}`);
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleRefundTx = async (tx: PaymentTransaction) => {
    setBusyId(tx.id);
    try {
      const { data, error } = await supabase.functions.invoke('razorpay-payments', {
        body: { action: 'refund_payment', transactionId: tx.id, cancelSubscription: true },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Refund failed.');
        showAlert('Error', msg);
        return;
      }
      showAlert('Refunded', 'Payment marked refunded and subscription cancelled.');
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePlan = async (plan: SubscriptionPlan) => {
    const draft = planDrafts[plan.plan_code] ?? plan;
    setBusyId(plan.plan_code);
    try {
      const { error } = await supabase
        .from('subscription_plans')
        .update({
          price_monthly: Number(draft.price_monthly ?? plan.price_monthly),
          price_yearly: Number(draft.price_yearly ?? plan.price_yearly),
          employee_limit: Number(draft.employee_limit ?? plan.employee_limit),
          storage_limit_mb: Number(draft.storage_limit_mb ?? plan.storage_limit_mb),
          trial_days: Number(draft.trial_days ?? plan.trial_days),
          max_company_admins: Number(draft.max_company_admins ?? plan.max_company_admins),
        })
        .eq('plan_code', plan.plan_code);
      if (error) {
        showAlert('Error', error.message);
        return;
      }
      showAlert('Plan Updated', `${plan.plan_name} pricing & limits saved.`);
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadAll} />}
    >
      {/* Revenue & Recharge KPIs */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiRow}>
          <View style={[styles.kpiCard, { backgroundColor: '#E8F8EE' }]}>
            <Wallet size={18} color="#16A34A" />
            <Text style={styles.kpiLbl}>Total Collected</Text>
            <Text style={styles.kpiVal}>{formatPlanPrice(totalRevenue, 'INR')}</Text>
          </View>
          <View style={[styles.kpiCard, { backgroundColor: '#EBF3FF' }]}>
            <CheckCircle2 size={18} color="#2563EB" />
            <Text style={styles.kpiLbl}>Paid Companies</Text>
            <Text style={styles.kpiVal}>{paidCompaniesCount}</Text>
          </View>
        </View>
        <View style={styles.kpiRow}>
          <View style={[styles.kpiCard, { backgroundColor: '#FEF6E4' }]}>
            <CreditCard size={18} color="#D97706" />
            <Text style={styles.kpiLbl}>Unpaid / Trial</Text>
            <Text style={styles.kpiVal}>{unpaidCompaniesCount}</Text>
          </View>
          <View style={[styles.kpiCard, { backgroundColor: '#F1EEFF' }]}>
            <Banknote size={18} color="#7C3AED" />
            <Text style={styles.kpiLbl}>Paid Recharges</Text>
            <Text style={styles.kpiVal}>{paidTxs.length}</Text>
          </View>
        </View>
      </View>

      {/* Main Sub-tabs */}
      <View style={styles.tabRow}>
        {(
          [
            { key: 'recharges', label: `Who Paid (${companies.length})` },
            { key: 'history', label: `Txns (${transactions.length})` },
            { key: 'plans', label: `Plans (${plans.length})` },
          ] as Array<{ key: BillingTab; label: string }>
        ).map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setTab(t.key)}
            style={[styles.tabPill, tab === t.key && styles.tabPillActive]}
          >
            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'recharges' && (
        <>
          <View style={styles.searchBar}>
            <Search size={16} color="#94A3B8" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search company, admin, email, payment ID..."
              placeholderTextColor="#94A3B8"
              style={styles.searchInput}
            />
          </View>
          <View style={styles.filterRow}>
            {(['all', 'paid', 'unpaid'] as PaidFilter[]).map((f) => (
              <Pressable
                key={f}
                onPress={() => setPaidFilter(f)}
                style={[styles.filterChip, paidFilter === f && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterText,
                    paidFilter === f && { color: '#FFFFFF' },
                  ]}
                >
                  {f.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>

          {filteredRows.length === 0 ? (
            <EmptyState
              icon={<CreditCard size={28} color="#94A3B8" />}
              title="No companies match"
              subtitle="Change filter or pull down to refresh."
            />
          ) : (
            filteredRows.map((row) => {
              const payer = row.lastPaid?.initiated_by
                ? profileById.get(row.lastPaid.initiated_by)
                : row.admin;
              return (
                <Card key={row.company.id} style={{ marginBottom: 12 }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.compName}>{row.company.company_name}</Text>
                      <Text style={styles.meta}>
                        {row.company.company_code ?? 'PENDING'} • Plan:{' '}
                        {row.sub?.plan_name ?? 'FREE_TRIAL'} (Till {row.sub?.end_date ?? '—'})
                      </Text>
                    </View>
                    <StatusBadge status={row.hasPaid ? 'active' : 'pending'} />
                  </View>

                  <View style={styles.infoBox}>
                    <Text style={styles.infoLine}>
                      Admin: {row.admin?.full_name ?? '—'} ({row.admin?.email ?? row.company.company_email})
                    </Text>
                    <Text style={styles.infoLine}>
                      Phone: {row.admin?.phone ?? row.company.company_phone}
                    </Text>
                    {row.lastPaid ? (
                      <>
                        <Text style={[styles.infoLine, { color: '#15803D', fontWeight: '700' }]}>
                          Last Recharged: {formatPlanPrice(row.lastPaid.amount_display, row.lastPaid.currency)} by{' '}
                          {payer?.full_name ?? payer?.email ?? 'Admin'} ({row.lastPaid.plan_code})
                        </Text>
                        <Text style={styles.monoLine}>
                          Ref: {row.lastPaid.razorpay_payment_id || row.lastPaid.razorpay_order_id || row.lastPaid.receipt}
                        </Text>
                      </>
                    ) : (
                      <Text style={[styles.infoLine, { color: '#B45309', fontWeight: '700' }]}>
                        {row.lastAttempt
                          ? `Last Attempt: ${row.lastAttempt.status.toUpperCase()} (${formatPlanPrice(row.lastAttempt.amount_display, row.lastAttempt.currency)})`
                          : 'No recharge/payment yet'}
                      </Text>
                    )}
                  </View>

                  <View style={styles.btnRow}>
                    <PrimaryButton
                      title="Mark Paid (BUSINESS)"
                      loading={busyId === row.company.id}
                      onPress={() => handleManualPaid(row.company, 'BUSINESS')}
                      style={{ flex: 1 }}
                    />
                    <PrimaryButton
                      title="+1 Year Free"
                      variant="navy"
                      loading={busyId === row.company.id}
                      onPress={() => handleGrantFreeYear(row.company)}
                      style={{ flex: 1 }}
                    />
                  </View>
                </Card>
              );
            })
          )}
        </>
      )}

      {tab === 'history' && (
        <>
          {transactions.length === 0 ? (
            <EmptyState
              icon={<Banknote size={28} color="#94A3B8" />}
              title="No transactions yet"
              subtitle="All Razorpay & manual recharges will appear here."
            />
          ) : (
            transactions.map((tx) => {
              const comp = companyById.get(tx.company_id);
              const payer = tx.initiated_by ? profileById.get(tx.initiated_by) : null;
              return (
                <Card key={tx.id} style={{ marginBottom: 10 }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.compName}>
                        {comp?.company_name ?? tx.company_id}
                      </Text>
                      <Text style={styles.meta}>
                        {tx.plan_code} ({tx.billing_cycle}) • {tx.provider.toUpperCase()}
                      </Text>
                    </View>
                    <Text style={styles.amount}>
                      {formatPlanPrice(tx.amount_display, tx.currency)}
                    </Text>
                  </View>
                  <Text style={[styles.infoLine, { marginTop: 6 }]}>
                    Recharged By: {payer ? `${payer.full_name} (${payer.email})` : 'System / Admin'}
                  </Text>
                  <Text style={styles.monoLine}>
                    Ref: {tx.razorpay_payment_id || tx.razorpay_order_id || tx.receipt}
                  </Text>
                  <Text style={styles.meta}>
                    {new Date(tx.created_at).toLocaleString()}
                  </Text>
                  <View style={[styles.rowBetween, { marginTop: 8, alignItems: 'center' }]}>
                    <StatusBadge status={tx.status} />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {(tx.status === 'created' || tx.status === 'pending') &&
                        tx.provider !== 'manual' && (
                          <Pressable
                            onPress={() => handleSyncTx(tx.id)}
                            disabled={busyId === tx.id}
                            style={styles.smallBlueBtn}
                          >
                            <RefreshCw size={12} color="#2563EB" />
                            <Text style={styles.smallBlueText}>Sync</Text>
                          </Pressable>
                        )}
                      {tx.status === 'paid' && (
                        <Pressable
                          onPress={() => handleRefundTx(tx)}
                          disabled={busyId === tx.id}
                          style={styles.smallRedBtn}
                        >
                          <Text style={styles.smallRedText}>Refund</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </>
      )}

      {tab === 'plans' && (
        <>
          {plans.map((p) => {
            const d = planDrafts[p.plan_code] ?? p;
            return (
              <Card key={p.plan_code} style={{ marginBottom: 12 }}>
                <Text style={styles.compName}>
                  {p.plan_name} ({p.plan_code})
                </Text>
                <FieldInput
                  label="Monthly Price (INR)"
                  value={String(d.price_monthly ?? p.price_monthly)}
                  keyboardType="numeric"
                  onChangeText={(v) =>
                    setPlanDrafts((prev) => ({
                      ...prev,
                      [p.plan_code]: { ...prev[p.plan_code], price_monthly: Number(v) },
                    }))
                  }
                />
                <FieldInput
                  label="Yearly Price (INR)"
                  value={String(d.price_yearly ?? p.price_yearly)}
                  keyboardType="numeric"
                  onChangeText={(v) =>
                    setPlanDrafts((prev) => ({
                      ...prev,
                      [p.plan_code]: { ...prev[p.plan_code], price_yearly: Number(v) },
                    }))
                  }
                />
                <FieldInput
                  label="Employee Limit"
                  value={String(d.employee_limit ?? p.employee_limit)}
                  keyboardType="number-pad"
                  onChangeText={(v) =>
                    setPlanDrafts((prev) => ({
                      ...prev,
                      [p.plan_code]: { ...prev[p.plan_code], employee_limit: Number(v) },
                    }))
                  }
                />
                <FieldInput
                  label="Storage Limit (MB)"
                  value={String(d.storage_limit_mb ?? p.storage_limit_mb)}
                  keyboardType="number-pad"
                  onChangeText={(v) =>
                    setPlanDrafts((prev) => ({
                      ...prev,
                      [p.plan_code]: { ...prev[p.plan_code], storage_limit_mb: Number(v) },
                    }))
                  }
                />
                <PrimaryButton
                  title={`Save ${p.plan_name}`}
                  loading={busyId === p.plan_code}
                  onPress={() => handleSavePlan(p)}
                />
              </Card>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  kpiGrid: { gap: 10, marginBottom: 12 },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiCard: { flex: 1, minWidth: 0, borderRadius: 14, padding: 12 },
  kpiLbl: { fontSize: 11, fontWeight: '600', color: '#475569', marginTop: 6 },
  kpiVal: { fontSize: 19, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  tabRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  tabPill: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 9,
    alignItems: 'center',
  },
  tabPillActive: { backgroundColor: '#0E2954', borderColor: '#0E2954' },
  tabText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  tabTextActive: { color: '#FFFFFF' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  searchInput: { flex: 1, paddingVertical: 10, paddingLeft: 8, fontSize: 13, color: '#0F172A' },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  filterChipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  filterText: { fontSize: 11, fontWeight: '800', color: '#334155' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  compName: { fontSize: 14.5, fontWeight: '800', color: '#0E2954' },
  meta: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  amount: { fontSize: 15, fontWeight: '800', color: '#15803D' },
  infoBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
    marginBottom: 10,
    gap: 2,
  },
  infoLine: { fontSize: 12, color: '#334155' },
  monoLine: { fontSize: 10.5, color: '#64748B', fontFamily: 'monospace', marginTop: 2 },
  btnRow: { flexDirection: 'row', gap: 8 },
  smallBlueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  smallBlueText: { fontSize: 11, fontWeight: '700', color: '#2563EB' },
  smallRedBtn: {
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  smallRedText: { fontSize: 11, fontWeight: '700', color: '#DC2626' },
});
