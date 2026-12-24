import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, PrimaryButton, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { showAlert } from '@/lib/alert';
import {
  formatPlanPrice,
  openRazorpayPaymentLink,
  openRazorpayWebCheckout,
  RazorpayCheckoutError,
} from '@/lib/razorpay';
import { DEFAULT_SUPPORT_WHATSAPP, openWhatsAppSupport } from '@/lib/support';
import { extractEdgeFunctionError, supabase } from '@/lib/supabase';
import {
  CompanySubscription,
  PaymentGatewayPublicConfig,
  PaymentTransaction,
  SubscriptionPlan,
} from '@/types/database';

export default function CompanyAdminSubscriptionScreen() {
  const router = useRouter();
  const { profile, refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  const [gateway, setGateway] = useState<PaymentGatewayPublicConfig | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscription, setSubscription] = useState<CompanySubscription | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [employeeCount, setEmployeeCount] = useState(0);
  const [firstMonthEligible, setFirstMonthEligible] = useState(false);

  const loadBilling = useCallback(async () => {
    if (!profile?.company_id) return;
    setLoading(true);
    try {
      const [{ data, error }, { count }] = await Promise.all([
        supabase.functions.invoke('razorpay-payments', {
          body: { action: 'get_billing_overview' },
        }),
        supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', profile.company_id)
          .in('role', ['employee', 'company_admin']),
      ]);
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Unable to load plans.');
        showAlert('Billing Error', msg);
        return;
      }
      setGateway(data.gateway as PaymentGatewayPublicConfig);
      setFirstMonthEligible(Boolean(data.first_month_eligible));
      setPlans((data.plans ?? []) as SubscriptionPlan[]);
      setSubscription((data.subscription ?? null) as CompanySubscription | null);
      setTransactions((data.transactions ?? []) as PaymentTransaction[]);
      setEmployeeCount(count ?? 0);
    } finally {
      setLoading(false);
    }
  }, [profile?.company_id]);

  useFocusEffect(
    useCallback(() => {
      loadBilling();
    }, [loadBilling])
  );

  // Auto-verify when Razorpay Hosted Payment Link redirects back to /subscription on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !profile?.company_id) return;
    const params = new URLSearchParams(window.location.search);
    const linkId = params.get('razorpay_payment_link_id');
    const linkStatus = params.get('razorpay_payment_link_status');
    if (!linkId) return;

    const cleanUrl = window.location.origin + window.location.pathname;
    window.history.replaceState({}, document.title, cleanUrl);

    (async () => {
      setVerifyingId(linkId);
      try {
        const { data, error } = await supabase.functions.invoke('razorpay-payments', {
          body: { action: 'verify_payment', paymentLinkId: linkId },
        });
        await loadBilling();
        if (!error && data?.verified) {
          await refreshProfile();
          showAlert('Payment Successful', 'Your subscription is now active.');
        } else if (linkStatus === 'paid') {
          showAlert('Payment Received', 'Syncing your plan status. Tap Refresh if not updated yet.');
        } else {
          showAlert(
            'Payment Status',
            `Current Razorpay link status: ${String(data?.status || linkStatus || 'pending')}`
          );
        }
      } finally {
        setVerifyingId(null);
      }
    })();
  }, [profile?.company_id, loadBilling, refreshProfile]);

  const handlePayWithRazorpay = async (
    plan: SubscriptionPlan,
    preferredMode?: 'checkout' | 'payment_link'
  ) => {
    if (!gateway?.enabled) {
      showAlert('Gateway Paused', 'Online payments are currently paused by Platform Owner.');
      return;
    }
    if (!gateway.allow_self_serve) {
      showAlert(
        'Approval Required',
        'Self-serve upgrades are paused. Ask Platform Owner to generate a Razorpay Payment Link for your company.'
      );
      return;
    }

    setBusyPlan(plan.plan_code);
    let createdTxId: string | null = null;
    try {
      const mode =
        preferredMode ??
        (Platform.OS === 'web'
          ? gateway?.checkout_mode === 'checkout'
            ? 'checkout'
            : 'payment_link'
          : 'payment_link');
      const callbackUrl =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : undefined;
      const { data: orderRes, error: orderErr } = await supabase.functions.invoke(
        'razorpay-payments',
        {
          body: {
            action: 'create_order',
            planCode: plan.plan_code,
            billingCycle,
            mode,
            callbackUrl,
          },
        }
      );

      if (orderErr || orderRes?.error) {
        const msg = await extractEdgeFunctionError(orderErr, orderRes, 'Could not create order');
        showAlert('Payment Init Failed', msg);
        return;
      }
      createdTxId = orderRes.transactionId ?? null;

      if (orderRes.mode === 'checkout') {
        try {
          const payRes = await openRazorpayWebCheckout({
            keyId: orderRes.keyId,
            orderId: orderRes.orderId,
            amountPaise: orderRes.amountPaise,
            currency: orderRes.currency,
            companyName: orderRes.companyName,
            description: `${orderRes.planName} (${billingCycle})`,
            prefill: orderRes.prefill,
          });

          const { data: verifyRes, error: verifyErr } = await supabase.functions.invoke(
            'razorpay-payments',
            {
              body: {
                action: 'verify_payment',
                razorpayOrderId: payRes.razorpay_order_id,
                razorpayPaymentId: payRes.razorpay_payment_id,
                razorpaySignature: payRes.razorpay_signature,
              },
            }
          );
          if (verifyErr || verifyRes?.error || !verifyRes?.verified) {
            const msg = await extractEdgeFunctionError(
              verifyErr,
              verifyRes,
              'Could not verify payment automatically.'
            );
            showAlert('Verification Issue', msg);
            await loadBilling();
            return;
          }

          await refreshProfile();
          await loadBilling();
          showAlert('Payment Successful', `${plan.plan_name} (${billingCycle}) is now active.`);
        } catch (checkoutErr) {
          const reason =
            checkoutErr instanceof Error ? checkoutErr.message : 'Payment cancelled or failed.';
          const payId =
            checkoutErr instanceof RazorpayCheckoutError
              ? checkoutErr.razorpayPaymentId
              : undefined;

          if (createdTxId && checkoutErr instanceof RazorpayCheckoutError) {
            await supabase.functions.invoke('razorpay-payments', {
              body: {
                action: 'mark_payment_failed',
                transactionId: createdTxId,
                razorpayPaymentId: payId,
                reason,
              },
            });
          }

          // Re-check Razorpay in case UPI completed before modal dismissal
          if (createdTxId && !(checkoutErr instanceof RazorpayCheckoutError)) {
            const { data: syncRes } = await supabase.functions.invoke('razorpay-payments', {
              body: { action: 'sync_transaction_status', transactionId: createdTxId },
            });
            if (syncRes?.status === 'paid') {
              await refreshProfile();
              await loadBilling();
              showAlert('Payment Verified', `${plan.plan_name} (${billingCycle}) is now active.`);
              return;
            }
          }

          if (reason.toLowerCase().includes('website')) {
            showAlert(
              'Razorpay Domain Notice',
              `${reason}\n\nPlease use the "Pay via Hosted Razorpay Link" button below, or add this website URL in your Razorpay Dashboard.`
            );
          } else {
            showAlert('Payment Notice', reason);
          }
          await loadBilling();
        }
      } else {
        await openRazorpayPaymentLink(orderRes.paymentLinkUrl);
        if (Platform.OS === 'web') {
          return;
        }
        const { data: verifyRes } = await supabase.functions.invoke('razorpay-payments', {
          body: {
            action: 'verify_payment',
            paymentLinkId: orderRes.paymentLinkId,
          },
        });
        await loadBilling();
        if (verifyRes?.verified) {
          await refreshProfile();
          showAlert('Payment Verified', `${plan.plan_name} (${billingCycle}) is now active.`);
        } else {
          showAlert(
            'Complete Payment & Verify',
            'Complete the payment in the Razorpay link tab, then tap "Verify / Sync" next to the transaction below.'
          );
        }
      }
    } catch (err) {
      showAlert('Payment Notice', err instanceof Error ? err.message : 'Payment cancelled or failed.');
      await loadBilling();
    } finally {
      setBusyPlan(null);
    }
  };

  const handleVerifyTransaction = async (tx: PaymentTransaction) => {
    setVerifyingId(tx.id);
    try {
      const { data, error } = await supabase.functions.invoke('razorpay-payments', {
        body: { action: 'sync_transaction_status', transactionId: tx.id },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Could not verify payment.');
        showAlert('Razorpay Status', msg);
        await loadBilling();
        return;
      }
      await loadBilling();
      if (data?.status === 'paid') {
        await refreshProfile();
        showAlert('Activated', `Subscription upgraded to ${tx.plan_code}.`);
      } else {
        showAlert('Status', `Current Razorpay status: ${String(data?.status || tx.status)}`);
      }
    } finally {
      setVerifyingId(null);
    }
  };

  const currency = gateway?.currency || 'INR';
  const paidPlans = plans.filter((p) => p.plan_code !== 'FREE_TRIAL');

  if (!['company_admin', 'super_admin'].includes(profile?.role ?? '')) {
    return null;
  }

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadBilling} />}
    >
      <Pressable onPress={() => router.back()} style={styles.backBtn}>
        <ArrowLeft size={16} color={BRAND.colors.navy} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      {/* Current Plan Summary */}
      <Card style={styles.currentCard}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.mutedLabel}>CURRENT SUBSCRIPTION</Text>
            <Text style={styles.planHero}>{subscription?.plan_name ?? 'FREE_TRIAL'}</Text>
          </View>
          <StatusBadge status={subscription?.status ?? 'trial'} />
        </View>

        <View style={styles.quotaRow}>
          <View style={styles.quotaBox}>
            <Text style={styles.quotaVal}>
              {employeeCount} / {subscription?.employee_limit ?? 10}
            </Text>
            <Text style={styles.quotaLbl}>Members Used</Text>
          </View>
          <View style={styles.quotaBox}>
            <Text style={styles.quotaVal}>{subscription?.storage_limit_mb ?? 512} MB</Text>
            <Text style={styles.quotaLbl}>Storage Limit</Text>
          </View>
          <View style={styles.quotaBox}>
            <Text style={styles.quotaVal}>{subscription?.end_date ?? '—'}</Text>
            <Text style={styles.quotaLbl}>Valid Until</Text>
          </View>
        </View>

        <View style={styles.secureRow}>
          <ShieldCheck size={15} color="#16A34A" />
          <Text style={styles.secureText}>
            {gateway?.enabled
              ? `Razorpay ${gateway.gateway_mode.toUpperCase()} Checkout Secured (${currency})`
              : 'Online Gateway Paused by Platform Owner'}
          </Text>
        </View>
      </Card>

      {/* First Month ₹1 Intro Offer Banner */}
      {firstMonthEligible && (
        <View style={styles.introBanner}>
          <Sparkles size={18} color="#047857" />
          <View style={{ flex: 1 }}>
            <Text style={styles.introTitle}>
              First Month Offer: Only {formatPlanPrice(gateway?.intro_first_month_price ?? 1, currency)}!
            </Text>
            <Text style={styles.introSub}>
              Start any Monthly plan today for just {formatPlanPrice(gateway?.intro_first_month_price ?? 1, currency)} for the first 30 days. Regular plan rate applies from Month 2.
            </Text>
          </View>
        </View>
      )}

      {/* Billing Cycle Switch */}
      <View style={styles.cycleToggle}>
        {(['monthly', 'yearly'] as const).map((cycle) => {
          const active = billingCycle === cycle;
          return (
            <Pressable
              key={cycle}
              onPress={() => setBillingCycle(cycle)}
              style={[styles.cyclePill, active && styles.cyclePillActive]}
            >
              <Text style={[styles.cycleText, active && styles.cycleTextActive]}>
                {cycle === 'monthly' ? 'Monthly Plan' : 'Yearly Plan (Save More)'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Upgrade Plans */}
      {paidPlans.map((plan) => {
        const regularPrice =
          billingCycle === 'yearly' ? Number(plan.price_yearly) : Number(plan.price_monthly);
        const introPrice = Number(gateway?.intro_first_month_price ?? 1);
        const hasIntro = firstMonthEligible && billingCycle === 'monthly' && introPrice >= 1;
        const effectivePrice = hasIntro ? introPrice : regularPrice;
        const isCurrent =
          subscription?.plan_name === plan.plan_code && subscription?.status === 'active';
        const features = Array.isArray(plan.features) ? plan.features : [];
        return (
          <Card key={plan.id} style={styles.planCard}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.planName}>{plan.plan_name}</Text>
                <Text style={styles.planDesc}>{plan.description}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {hasIntro && (
                  <Text style={styles.strikePrice}>
                    {formatPlanPrice(regularPrice, currency)}
                  </Text>
                )}
                <Text style={styles.priceText}>{formatPlanPrice(effectivePrice, currency)}</Text>
                <Text style={styles.periodText}>
                  {hasIntro ? '/first month' : `/${billingCycle === 'yearly' ? 'year' : 'month'}`}
                </Text>
              </View>
            </View>

            <View style={styles.specsRow}>
              <Text style={styles.specChip}>{plan.employee_limit} Employees</Text>
              <Text style={styles.specChip}>{plan.storage_limit_mb} MB Storage</Text>
              <Text style={styles.specChip}>{plan.max_company_admins} Admins</Text>
            </View>

            {features.length > 0 && (
              <View style={{ marginBottom: 12, gap: 4 }}>
                {features.map((feat) => (
                  <View key={feat} style={styles.featRow}>
                    <CheckCircle2 size={14} color="#16A34A" />
                    <Text style={styles.featText}>{feat}</Text>
                  </View>
                ))}
              </View>
            )}

            <PrimaryButton
              title={
                hasIntro
                  ? `Start 1st Month for ${formatPlanPrice(effectivePrice, currency)}`
                  : isCurrent
                    ? `Renew ${plan.plan_name} (${formatPlanPrice(effectivePrice, currency)})`
                    : `Pay & Upgrade (${formatPlanPrice(effectivePrice, currency)})`
              }
              icon={<CreditCard size={16} color="#FFFFFF" />}
              loading={busyPlan === plan.plan_code}
              disabled={!gateway?.enabled || !gateway?.allow_self_serve}
              onPress={() => handlePayWithRazorpay(plan)}
            />
            {Platform.OS === 'web' && gateway?.checkout_mode === 'checkout' && (
              <PrimaryButton
                title={`Or Pay via Hosted Razorpay Link (${formatPlanPrice(effectivePrice, currency)})`}
                variant="outline"
                icon={<ExternalLink size={15} color={BRAND.colors.navy} />}
                loading={busyPlan === plan.plan_code}
                disabled={!gateway?.enabled || !gateway?.allow_self_serve}
                onPress={() => handlePayWithRazorpay(plan, 'payment_link')}
                style={{ marginTop: 8 }}
              />
            )}
          </Card>
        );
      })}

      {/* Company Payment Transactions */}
      <Card style={styles.planCard}>
        <View style={styles.rowBetween}>
          <Text style={styles.planName}>Billing & Payment History</Text>
          <Pressable onPress={loadBilling} style={styles.refreshMini}>
            <RefreshCw size={14} color={BRAND.colors.blue} />
            <Text style={styles.refreshMiniText}>Refresh</Text>
          </Pressable>
        </View>

        {transactions.length === 0 ? (
          <Text style={styles.emptyTx}>No subscription payments yet.</Text>
        ) : (
          transactions.map((tx) => (
            <View key={tx.id} style={styles.txItem}>
              <View style={styles.rowBetween}>
                <Text style={styles.txTitle}>
                  {tx.plan_code} ({tx.billing_cycle})
                </Text>
                <StatusBadge status={tx.status} />
              </View>
              <Text style={styles.txSub}>
                {formatPlanPrice(tx.amount_display, tx.currency)} •{' '}
                {new Date(tx.created_at).toLocaleDateString()} •{' '}
                {tx.razorpay_payment_id || tx.razorpay_order_id || tx.receipt}
              </Text>
              {tx.failure_reason ? (
                <Text style={styles.txErr}>Reason: {tx.failure_reason}</Text>
              ) : null}
              {tx.status !== 'paid' && tx.provider !== 'manual' && (
                <View style={styles.txActions}>
                  {tx.razorpay_payment_link_url ? (
                    <Pressable
                      onPress={() => openRazorpayPaymentLink(tx.razorpay_payment_link_url!)}
                      style={styles.txBtn}
                    >
                      <ExternalLink size={13} color="#FFFFFF" />
                      <Text style={styles.txBtnText}>Pay Link</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    disabled={verifyingId === tx.id}
                    onPress={() => handleVerifyTransaction(tx)}
                    style={[styles.txBtn, styles.txBtnOutline]}
                  >
                    <RefreshCw size={13} color={BRAND.colors.navy} />
                    <Text style={[styles.txBtnText, { color: BRAND.colors.navy }]}>
                      {verifyingId === tx.id ? 'Checking...' : 'Verify / Sync'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
        )}
      </Card>

      {/* WhatsApp Direct Billing Support */}
      <Card style={styles.planCard}>
        <Text style={styles.planName}>Need Billing Help?</Text>
        <Text style={[styles.planDesc, { marginBottom: 10 }]}>
          Message support directly on WhatsApp ({gateway?.support_whatsapp || DEFAULT_SUPPORT_WHATSAPP}) for plan queries or payment assistance.
        </Text>
        <PrimaryButton
          title={`WhatsApp Support (${gateway?.support_whatsapp || DEFAULT_SUPPORT_WHATSAPP})`}
          variant="success"
          icon={<MessageCircle size={16} color="#FFFFFF" />}
          onPress={() =>
            openWhatsAppSupport({
              phone: gateway?.support_whatsapp || DEFAULT_SUPPORT_WHATSAPP,
              name: profile?.full_name,
              email: profile?.email,
              role: 'Company Admin',
              companyName: profile?.companies?.company_name,
              companyCode: profile?.companies?.company_code,
              subject: 'Subscription & Razorpay billing assistance',
            })
          }
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  scroll: { padding: 16, paddingBottom: 40 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
  currentCard: { marginBottom: 14, borderLeftWidth: 4, borderLeftColor: BRAND.colors.blue },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  mutedLabel: { fontSize: 10, fontWeight: '800', color: BRAND.colors.textMuted },
  planHero: { fontSize: 20, fontWeight: '800', color: BRAND.colors.navy, marginTop: 2 },
  quotaRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  quotaBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quotaVal: { fontSize: 13, fontWeight: '800', color: BRAND.colors.navy },
  quotaLbl: { fontSize: 10, fontWeight: '600', color: BRAND.colors.textMuted, marginTop: 2 },
  secureRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  secureText: { fontSize: 11, fontWeight: '600', color: '#16A34A' },
  cycleToggle: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
  },
  cyclePill: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  cyclePillActive: { backgroundColor: '#FFFFFF' },
  cycleText: { fontSize: 12, fontWeight: '700', color: BRAND.colors.textMuted },
  cycleTextActive: { color: BRAND.colors.navy },
  planCard: { marginBottom: 14 },
  planName: { fontSize: 16, fontWeight: '800', color: BRAND.colors.navy },
  planDesc: { fontSize: 12, color: BRAND.colors.textMuted, marginTop: 2 },
  priceText: { fontSize: 20, fontWeight: '800', color: BRAND.colors.blue },
  periodText: { fontSize: 11, fontWeight: '600', color: BRAND.colors.textMuted },
  specsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 10 },
  specChip: {
    backgroundColor: '#EFF6FF',
    color: BRAND.colors.blue,
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  featRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  featText: { fontSize: 12, color: BRAND.colors.text },
  refreshMini: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  refreshMiniText: { fontSize: 12, fontWeight: '700', color: BRAND.colors.blue },
  emptyTx: { fontSize: 12, color: BRAND.colors.textMuted, marginTop: 10 },
  txItem: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    marginTop: 10,
  },
  txTitle: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
  txSub: { fontSize: 11, color: BRAND.colors.textMuted, marginTop: 3 },
  txErr: { fontSize: 11, color: BRAND.colors.danger, marginTop: 3, fontWeight: '600' },
  txActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  txBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND.colors.blue,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  txBtnOutline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  txBtnText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  introBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  introTitle: { fontSize: 13, fontWeight: '800', color: '#065F46' },
  introSub: { fontSize: 11, color: '#047857', marginTop: 2 },
  strikePrice: {
    fontSize: 12,
    color: '#94A3B8',
    textDecorationLine: 'line-through',
    fontWeight: '600',
  },
});
