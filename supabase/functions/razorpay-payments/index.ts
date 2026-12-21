import {
  corsHeaders,
  getAuthenticatedProfile,
  getServiceClient,
  jsonResponse,
  sanitizeText,
  sendNotification,
  writeAuditLog,
} from '../_shared/supabase.ts';

type ServiceClient = ReturnType<typeof getServiceClient>;

interface GatewayConfig {
  enabled: boolean;
  allow_self_serve: boolean;
  currency: string;
  key_id: string;
  gateway_mode: string;
  checkout_mode: 'payment_link' | 'checkout';
  intro_first_month_enabled: boolean;
  intro_first_month_price: number;
  support_whatsapp: string;
}

const DEFAULT_GATEWAY_CONFIG: GatewayConfig = {
  enabled: true,
  allow_self_serve: true,
  currency: 'INR',
  key_id: Deno.env.get('RAZORPAY_KEY_ID') ?? '',
  gateway_mode: 'live',
  checkout_mode: 'payment_link',
  intro_first_month_enabled: true,
  intro_first_month_price: 1,
  support_whatsapp: '9556637112',
};

async function getGatewayConfig(serviceClient: ServiceClient): Promise<GatewayConfig> {
  const { data } = await serviceClient
    .from('platform_settings')
    .select('setting_value')
    .eq('setting_key', 'razorpay_config')
    .maybeSingle();

  const raw = (data?.setting_value ?? {}) as Partial<GatewayConfig>;
  return {
    enabled: raw.enabled ?? DEFAULT_GATEWAY_CONFIG.enabled,
    allow_self_serve: raw.allow_self_serve ?? DEFAULT_GATEWAY_CONFIG.allow_self_serve,
    currency: (raw.currency || DEFAULT_GATEWAY_CONFIG.currency).toUpperCase(),
    key_id: raw.key_id || Deno.env.get('RAZORPAY_KEY_ID') || '',
    gateway_mode: raw.gateway_mode || DEFAULT_GATEWAY_CONFIG.gateway_mode,
    checkout_mode: raw.checkout_mode === 'checkout' ? 'checkout' : 'payment_link',
    intro_first_month_enabled:
      raw.intro_first_month_enabled ?? DEFAULT_GATEWAY_CONFIG.intro_first_month_enabled,
    intro_first_month_price:
      Number(raw.intro_first_month_price ?? DEFAULT_GATEWAY_CONFIG.intro_first_month_price) || 1,
    support_whatsapp: String(raw.support_whatsapp || DEFAULT_GATEWAY_CONFIG.support_whatsapp),
  };
}

function getRazorpaySecret(): string {
  return Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
}

async function razorpayRequest(
  path: string,
  method: 'GET' | 'POST',
  keyId: string,
  keySecret: string,
  payload?: Record<string, unknown>
) {
  if (!keyId || !keySecret) {
    throw new Error('Razorpay credentials are not configured on the server.');
  }

  const auth = btoa(`${keyId}:${keySecret}`);
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const desc =
      (data as { error?: { description?: string } })?.error?.description ||
      `Razorpay API failed (${res.status})`;
    throw new Error(desc);
  }
  return data as Record<string, unknown>;
}

async function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): Promise<boolean> {
  if (!orderId || !paymentId || !signature || !secret) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBytes = await crypto.subtle.sign('HMAC', key, encoder.encode(`${orderId}|${paymentId}`));
  const expectedHex = Array.from(new Uint8Array(sigBytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (expectedHex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedHex.length; i += 1) {
    diff |= expectedHex.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
  }
  return diff === 0;
}

function addDaysToIsoDate(baseIsoDate: string, days: number): string {
  const dt = new Date(`${baseIsoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

async function activateSubscriptionFromTransaction(
  serviceClient: ServiceClient,
  tx: {
    id: string;
    company_id: string;
    plan_code: string;
    billing_cycle: string;
    status: string;
    amount_display: number;
    currency: string;
    provider: string;
  },
  params: {
    paymentId?: string | null;
    signature?: string | null;
    actorProfileId: string;
  }
) {
  if (tx.status === 'paid') {
    const { data: currentSub } = await serviceClient
      .from('subscriptions')
      .select('*')
      .eq('company_id', tx.company_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return { alreadyPaid: true, subscription: currentSub };
  }

  const { data: plan, error: planErr } = await serviceClient
    .from('subscription_plans')
    .select('*')
    .eq('plan_code', tx.plan_code)
    .single();

  if (planErr || !plan) {
    throw new Error(`Plan ${tx.plan_code} not found.`);
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const durationDays = tx.billing_cycle === 'yearly' ? 365 : 30;

  const { data: existingSub } = await serviceClient
    .from('subscriptions')
    .select('*')
    .eq('company_id', tx.company_id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let anchorDate = todayStr;
  if (
    existingSub &&
    ['active', 'trial'].includes(existingSub.status) &&
    existingSub.end_date > todayStr &&
    existingSub.plan_name === tx.plan_code
  ) {
    anchorDate = existingSub.end_date;
  }
  const nextEndDate = addDaysToIsoDate(anchorDate, durationDays);

  let subscriptionId = existingSub?.id ?? null;
  let updatedSub = existingSub;

  if (existingSub) {
    const { data: upSub, error: upErr } = await serviceClient
      .from('subscriptions')
      .update({
        plan_name: plan.plan_code,
        status: 'active',
        start_date: todayStr,
        end_date: nextEndDate,
        employee_limit: plan.employee_limit,
        storage_limit_mb: plan.storage_limit_mb,
      })
      .eq('id', existingSub.id)
      .select('*')
      .single();
    if (upErr) throw upErr;
    updatedSub = upSub;
  } else {
    const { data: newSub, error: insErr } = await serviceClient
      .from('subscriptions')
      .insert({
        company_id: tx.company_id,
        plan_name: plan.plan_code,
        status: 'active',
        start_date: todayStr,
        end_date: nextEndDate,
        employee_limit: plan.employee_limit,
        storage_limit_mb: plan.storage_limit_mb,
      })
      .select('*')
      .single();
    if (insErr) throw insErr;
    subscriptionId = newSub.id;
    updatedSub = newSub;
  }

  await serviceClient
    .from('payment_transactions')
    .update({
      status: 'paid',
      subscription_id: subscriptionId,
      razorpay_payment_id: params.paymentId ?? undefined,
      razorpay_signature: params.signature ?? undefined,
      paid_at: new Date().toISOString(),
    })
    .eq('id', tx.id);

  await writeAuditLog(serviceClient, {
    company_id: tx.company_id,
    user_id: params.actorProfileId,
    action: 'SUBSCRIPTION_PAYMENT_VERIFIED',
    entity_type: 'payment_transaction',
    entity_id: tx.id,
    details: {
      plan_code: tx.plan_code,
      billing_cycle: tx.billing_cycle,
      amount: tx.amount_display,
      currency: tx.currency,
      provider: tx.provider,
      razorpay_payment_id: params.paymentId ?? null,
      valid_until: nextEndDate,
    },
  });

  const [{ data: company }, { data: companyAdmins }, { data: superAdmins }] = await Promise.all([
    serviceClient.from('companies').select('company_name').eq('id', tx.company_id).single(),
    serviceClient
      .from('profiles')
      .select('id')
      .eq('company_id', tx.company_id)
      .eq('role', 'company_admin')
      .eq('status', 'active'),
    serviceClient.from('profiles').select('id').eq('role', 'super_admin').eq('status', 'active'),
  ]);

  await sendNotification(serviceClient, {
    company_id: tx.company_id,
    user_ids: (companyAdmins ?? []).map((a) => a.id),
    title: 'Subscription Activated!',
    message: `${plan.plan_name} (${tx.billing_cycle}) is active until ${nextEndDate}. Amount: ${tx.currency} ${tx.amount_display}.`,
    type: 'SUBSCRIPTION_ACTIVATED',
    metadata: { plan_code: plan.plan_code, end_date: nextEndDate, transaction_id: tx.id },
  });

  await sendNotification(serviceClient, {
    user_ids: (superAdmins ?? []).map((s) => s.id),
    title: 'Subscription Payment Received',
    message: `${company?.company_name ?? 'Company'} upgraded to ${plan.plan_name} (${tx.currency} ${tx.amount_display}).`,
    type: 'PAYMENT_RECEIVED',
    metadata: { company_id: tx.company_id, transaction_id: tx.id },
  });

  return { alreadyPaid: false, subscription: updatedSub };
}

interface TxRecord {
  id: string;
  company_id: string;
  plan_code: string;
  billing_cycle: string;
  status: string;
  amount_paise: number;
  amount_display: number;
  currency: string;
  provider: string;
  razorpay_order_id?: string | null;
  razorpay_payment_link_id?: string | null;
}

async function syncTransactionWithRazorpay(
  serviceClient: ServiceClient,
  tx: TxRecord,
  gateway: GatewayConfig,
  keySecret: string,
  actorProfileId: string
): Promise<{ synced: boolean; status: string; subscription?: unknown; error?: string }> {
  if (tx.status === 'paid') {
    return { synced: true, status: 'paid' };
  }

  if (tx.razorpay_payment_link_id) {
    const linkData = await razorpayRequest(
      `/payment_links/${tx.razorpay_payment_link_id}`,
      'GET',
      gateway.key_id,
      keySecret
    );
    const linkStatus = String(linkData.status || '');
    if (linkStatus === 'paid') {
      const paymentsArr = (linkData.payments as { payment_id?: string }[] | undefined) ?? [];
      const result = await activateSubscriptionFromTransaction(serviceClient, tx, {
        paymentId: paymentsArr[0]?.payment_id ?? null,
        actorProfileId,
      });
      return { synced: true, status: 'paid', subscription: result.subscription };
    }
    if (linkStatus === 'cancelled' || linkStatus === 'expired') {
      const mapped = linkStatus === 'cancelled' ? 'cancelled' : 'failed';
      await serviceClient
        .from('payment_transactions')
        .update({ status: mapped, failure_reason: `Razorpay Payment Link ${linkStatus}` })
        .eq('id', tx.id);
      return { synced: true, status: mapped };
    }
    return { synced: true, status: linkStatus || tx.status };
  }

  if (tx.razorpay_order_id) {
    const orderPayments = await razorpayRequest(
      `/orders/${tx.razorpay_order_id}/payments`,
      'GET',
      gateway.key_id,
      keySecret
    );
    const items = (orderPayments.items as Record<string, unknown>[] | undefined) ?? [];
    const captured = items.find((p) => p.status === 'captured' || p.status === 'authorized');
    if (captured) {
      const payId = String(captured.id || '');
      if (captured.status === 'authorized') {
        await razorpayRequest(`/payments/${payId}/capture`, 'POST', gateway.key_id, keySecret, {
          amount: tx.amount_paise,
          currency: tx.currency,
        });
      }
      const result = await activateSubscriptionFromTransaction(serviceClient, tx, {
        paymentId: payId,
        actorProfileId,
      });
      return { synced: true, status: 'paid', subscription: result.subscription };
    }

    const latestFailed = items.find((p) => p.status === 'failed');
    if (latestFailed) {
      const reason = String(
        latestFailed.error_description || latestFailed.error_reason || 'Payment failed at Razorpay.'
      );
      await serviceClient
        .from('payment_transactions')
        .update({
          status: 'failed',
          razorpay_payment_id: String(latestFailed.id || ''),
          failure_reason: reason,
        })
        .eq('id', tx.id);
      return { synced: true, status: 'failed', error: reason };
    }

    return { synced: true, status: String(items[0]?.status || tx.status) };
  }

  return { synced: false, status: tx.status };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const serviceClient = getServiceClient();
  const authResult = await getAuthenticatedProfile(req, serviceClient);
  if ('error' in authResult) {
    return jsonResponse({ error: authResult.error }, authResult.status);
  }

  const { profile: caller } = authResult;
  if (!['super_admin', 'company_admin'].includes(caller.role)) {
    return jsonResponse({ error: 'Forbidden: Admin access required' }, 403);
  }

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 60);
    const gateway = await getGatewayConfig(serviceClient);
    const keySecret = getRazorpaySecret();

    // =========================================================================
    // 1. BILLING OVERVIEW (Company Admin & Super Admin)
    // =========================================================================
    if (action === 'get_billing_overview') {
      const targetCompanyId =
        caller.role === 'super_admin' ? sanitizeText(body.companyId, 60) || null : caller.company_id;

      let plansQuery = serviceClient.from('subscription_plans').select('*').order('price_monthly');
      if (caller.role !== 'super_admin') {
        plansQuery = plansQuery.eq('is_active', true);
      }

      const [{ data: plans }, subResRaw, txResRaw, paidCountRes] = await Promise.all([
        plansQuery,
        targetCompanyId
          ? serviceClient
              .from('subscriptions')
              .select('*')
              .eq('company_id', targetCompanyId)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        targetCompanyId
          ? serviceClient
              .from('payment_transactions')
              .select('*, companies(company_name, company_code)')
              .eq('company_id', targetCompanyId)
              .order('created_at', { ascending: false })
              .limit(100)
          : serviceClient
              .from('payment_transactions')
              .select('*, companies(company_name, company_code)')
              .order('created_at', { ascending: false })
              .limit(500),
        targetCompanyId
          ? serviceClient
              .from('payment_transactions')
              .select('id', { count: 'exact', head: true })
              .eq('company_id', targetCompanyId)
              .eq('status', 'paid')
          : Promise.resolve({ count: 0 }),
      ]);

      let transactionsList = (txResRaw.data ?? []) as TxRecord[];
      let currentSub = subResRaw.data ?? null;
      let paidCountVal = paidCountRes.count ?? 0;

      // Auto-reconcile recent pending/created orders/links so completed/failed Razorpay payments never stay stuck
      if (keySecret && gateway.key_id) {
        const openTxs = transactionsList
          .filter((t) => (t.status === 'created' || t.status === 'pending') && t.provider !== 'manual')
          .slice(0, 5);
        if (openTxs.length > 0) {
          let anyUpdated = false;
          for (const openTx of openTxs) {
            try {
              const sRes = await syncTransactionWithRazorpay(
                serviceClient,
                openTx,
                gateway,
                keySecret,
                caller.id
              );
              if (sRes.status === 'paid' || sRes.status === 'failed' || sRes.status === 'cancelled') {
                anyUpdated = true;
              }
            } catch {
              // ignore transient sync lookup error during overview read
            }
          }
          if (anyUpdated) {
            const [refSub, refTx, refPaid] = await Promise.all([
              targetCompanyId
                ? serviceClient
                    .from('subscriptions')
                    .select('*')
                    .eq('company_id', targetCompanyId)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle()
                : Promise.resolve({ data: null }),
              targetCompanyId
                ? serviceClient
                    .from('payment_transactions')
                    .select('*, companies(company_name, company_code)')
                    .eq('company_id', targetCompanyId)
                    .order('created_at', { ascending: false })
                    .limit(100)
                : serviceClient
                    .from('payment_transactions')
                    .select('*, companies(company_name, company_code)')
                    .order('created_at', { ascending: false })
                    .limit(500),
              targetCompanyId
                ? serviceClient
                    .from('payment_transactions')
                    .select('id', { count: 'exact', head: true })
                    .eq('company_id', targetCompanyId)
                    .eq('status', 'paid')
                : Promise.resolve({ count: 0 }),
            ]);
            currentSub = refSub.data ?? currentSub;
            transactionsList = (refTx.data ?? transactionsList) as TxRecord[];
            paidCountVal = refPaid.count ?? paidCountVal;
          }
        }
      }

      const firstMonthEligible = Boolean(
        targetCompanyId && gateway.intro_first_month_enabled && paidCountVal === 0
      );

      return jsonResponse({
        gateway: {
          ...gateway,
          secret_configured: Boolean(keySecret),
        },
        first_month_eligible: firstMonthEligible,
        plans: plans ?? [],
        subscription: currentSub,
        transactions: transactionsList,
      });
    }

    // =========================================================================
    // 2. CREATE RAZORPAY ORDER OR PAYMENT LINK
    // =========================================================================
    if (action === 'create_order') {
      if (!gateway.enabled) {
        return jsonResponse({ error: 'Payment gateway is currently disabled by Platform Owner.' }, 403);
      }
      if (caller.role !== 'super_admin' && !gateway.allow_self_serve) {
        return jsonResponse(
          { error: 'Self-serve upgrades are paused. Please request a payment link from Platform Owner.' },
          403
        );
      }

      const targetCompanyId =
        caller.role === 'super_admin' ? sanitizeText(body.companyId, 60) : caller.company_id;
      if (!targetCompanyId) {
        return jsonResponse({ error: 'Missing companyId' }, 400);
      }

      const planCode = sanitizeText(body.planCode, 40);
      const billingCycle = sanitizeText(body.billingCycle, 20) === 'yearly' ? 'yearly' : 'monthly';
      const mode = sanitizeText(body.mode, 30) === 'payment_link' ? 'payment_link' : 'checkout';

      const [{ data: company }, { data: plan }, { count: paidCount }] = await Promise.all([
        serviceClient.from('companies').select('*').eq('id', targetCompanyId).single(),
        serviceClient
          .from('subscription_plans')
          .select('*')
          .eq('plan_code', planCode)
          .eq('is_active', true)
          .single(),
        serviceClient
          .from('payment_transactions')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', targetCompanyId)
          .eq('status', 'paid'),
      ]);

      if (!company) return jsonResponse({ error: 'Company not found' }, 404);
      if (company.status !== 'active') {
        return jsonResponse({ error: 'Company must be active before purchasing a subscription.' }, 400);
      }
      if (!plan || plan.plan_code === 'FREE_TRIAL') {
        return jsonResponse({ error: 'Selected paid plan is not available.' }, 400);
      }

      const regularPrice =
        billingCycle === 'yearly' ? Number(plan.price_yearly) : Number(plan.price_monthly);
      const introOfferApplied =
        gateway.intro_first_month_enabled &&
        billingCycle === 'monthly' &&
        (paidCount ?? 0) === 0 &&
        Number(gateway.intro_first_month_price) >= 1;
      const unitPrice = introOfferApplied
        ? Number(gateway.intro_first_month_price)
        : regularPrice;
      const amountPaise = Math.round(unitPrice * 100);
      if (!Number.isFinite(amountPaise) || amountPaise < 100) {
        return jsonResponse({ error: 'Plan price must be at least 1.00 to process payment.' }, 400);
      }

      const receipt = `rcpt_${Date.now()}_${targetCompanyId.slice(0, 8)}`;

      if (mode === 'payment_link') {
        const contactDigits = (company.company_phone || '').replace(/[^\d+]/g, '');
        const callbackUrl = sanitizeText(body.callbackUrl, 300);
        const linkPayload: Record<string, unknown> = {
          amount: amountPaise,
          currency: gateway.currency,
          accept_partial: false,
          reference_id: receipt,
          description: introOfferApplied
            ? `EMPLOYE REPORT - ${plan.plan_name} (First Month ${gateway.currency} ${unitPrice} Offer) for ${company.company_name}`
            : `EMPLOYE REPORT - ${plan.plan_name} (${billingCycle}) for ${company.company_name}`,
          customer: {
            name: company.company_name,
            email: caller.role === 'super_admin' ? company.company_email : caller.email,
            ...(contactDigits.length >= 10 ? { contact: contactDigits } : {}),
          },
          notify: {
            sms: false,
            email: true,
          },
          ...(callbackUrl
            ? { callback_url: callbackUrl, callback_method: 'get' }
            : {}),
          notes: {
            company_id: targetCompanyId,
            company_name: company.company_name,
            plan_code: plan.plan_code,
            billing_cycle: billingCycle,
            intro_first_month_offer: introOfferApplied ? 'true' : 'false',
          },
        };

        const rzpLink = await razorpayRequest('/payment_links', 'POST', gateway.key_id, keySecret, linkPayload);
        const linkId = String(rzpLink.id || '');
        const shortUrl = String(rzpLink.short_url || '');

        const { data: txRow, error: txErr } = await serviceClient
          .from('payment_transactions')
          .insert({
            company_id: targetCompanyId,
            initiated_by: caller.id,
            plan_code: plan.plan_code,
            billing_cycle: billingCycle,
            provider: 'razorpay_link',
            currency: gateway.currency,
            amount_paise: amountPaise,
            amount_display: unitPrice,
            razorpay_payment_link_id: linkId,
            razorpay_payment_link_url: shortUrl,
            status: 'created',
            receipt,
            notes: {
              requested_by_role: caller.role,
              intro_first_month_offer: introOfferApplied,
              regular_price: regularPrice,
            },
          })
          .select('*')
          .single();

        if (txErr) throw txErr;

        if (caller.role === 'super_admin') {
          const { data: admins } = await serviceClient
            .from('profiles')
            .select('id')
            .eq('company_id', targetCompanyId)
            .eq('role', 'company_admin')
            .eq('status', 'active');

          await sendNotification(serviceClient, {
            company_id: targetCompanyId,
            user_ids: (admins ?? []).map((a) => a.id),
            title: 'Subscription Payment Link Ready',
            message: `Platform Admin generated a ${plan.plan_name} (${billingCycle}) payment link for ${gateway.currency} ${unitPrice}. Open Subscription & Billing to pay.`,
            type: 'PAYMENT_LINK_CREATED',
            metadata: { payment_link_url: shortUrl, transaction_id: txRow.id },
          });
        }

        await writeAuditLog(serviceClient, {
          company_id: targetCompanyId,
          user_id: caller.id,
          action: 'RAZORPAY_PAYMENT_LINK_CREATED',
          entity_type: 'payment_transaction',
          entity_id: txRow.id,
          details: { plan_code: plan.plan_code, billing_cycle: billingCycle, amount: unitPrice, link_id: linkId, intro_offer: introOfferApplied },
        });

        return jsonResponse({
          mode: 'payment_link',
          transactionId: txRow.id,
          paymentLinkId: linkId,
          paymentLinkUrl: shortUrl,
          amountPaise,
          amountDisplay: unitPrice,
          currency: gateway.currency,
          introOfferApplied,
        });
      }

      // Standard Razorpay Order (for Web Checkout modal)
      const orderPayload = {
        amount: amountPaise,
        currency: gateway.currency,
        receipt,
        notes: {
          company_id: targetCompanyId,
          company_name: company.company_name,
          plan_code: plan.plan_code,
          billing_cycle: billingCycle,
          initiated_by: caller.id,
          intro_first_month_offer: introOfferApplied ? 'true' : 'false',
        },
      };

      const rzpOrder = await razorpayRequest('/orders', 'POST', gateway.key_id, keySecret, orderPayload);
      const orderId = String(rzpOrder.id || '');

      const { data: txRow, error: txErr } = await serviceClient
        .from('payment_transactions')
        .insert({
          company_id: targetCompanyId,
          initiated_by: caller.id,
          plan_code: plan.plan_code,
          billing_cycle: billingCycle,
          provider: 'razorpay',
          currency: gateway.currency,
          amount_paise: amountPaise,
          amount_display: unitPrice,
          razorpay_order_id: orderId,
          status: 'created',
          receipt,
          notes: {
            requested_by_role: caller.role,
            intro_first_month_offer: introOfferApplied,
            regular_price: regularPrice,
          },
        })
        .select('*')
        .single();

      if (txErr) throw txErr;

      return jsonResponse({
        mode: 'checkout',
        keyId: gateway.key_id,
        orderId,
        amountPaise,
        amountDisplay: unitPrice,
        currency: gateway.currency,
        introOfferApplied,
        transactionId: txRow.id,
        companyName: company.company_name,
        planName: plan.plan_name,
        prefill: {
          name: caller.full_name,
          email: caller.email,
          contact: caller.phone || company.company_phone || '',
        },
      });
    }

    // =========================================================================
    // 3. VERIFY PAYMENT & ACTIVATE SUBSCRIPTION
    // =========================================================================
    if (action === 'verify_payment') {
      const razorpayOrderId = sanitizeText(body.razorpayOrderId, 120);
      const razorpayPaymentId = sanitizeText(body.razorpayPaymentId, 120);
      const razorpaySignature = sanitizeText(body.razorpaySignature, 200);
      const paymentLinkId = sanitizeText(body.paymentLinkId, 120);

      if (paymentLinkId) {
        const { data: tx } = await serviceClient
          .from('payment_transactions')
          .select('*')
          .eq('razorpay_payment_link_id', paymentLinkId)
          .single();

        if (!tx) return jsonResponse({ error: 'Payment transaction not found' }, 404);
        if (caller.role !== 'super_admin' && tx.company_id !== caller.company_id) {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }

        const linkData = await razorpayRequest(
          `/payment_links/${paymentLinkId}`,
          'GET',
          gateway.key_id,
          keySecret
        );

        const linkStatus = String(linkData.status || '');
        if (linkStatus === 'paid') {
          const paymentsArr = (linkData.payments as { payment_id?: string }[] | undefined) ?? [];
          const resolvedPaymentId = paymentsArr[0]?.payment_id ?? null;
          const result = await activateSubscriptionFromTransaction(serviceClient, tx, {
            paymentId: resolvedPaymentId,
            actorProfileId: caller.id,
          });
          return jsonResponse({ verified: true, status: 'paid', ...result });
        }

        if (linkStatus === 'cancelled' || linkStatus === 'expired') {
          await serviceClient
            .from('payment_transactions')
            .update({ status: linkStatus === 'cancelled' ? 'cancelled' : 'failed', failure_reason: `Payment link ${linkStatus}` })
            .eq('id', tx.id);
        }

        return jsonResponse({ verified: false, status: linkStatus || tx.status });
      }

      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return jsonResponse({ error: 'Missing Razorpay verification fields' }, 400);
      }

      const { data: tx } = await serviceClient
        .from('payment_transactions')
        .select('*')
        .eq('razorpay_order_id', razorpayOrderId)
        .single();

      if (!tx) return jsonResponse({ error: 'Order transaction not found' }, 404);
      if (caller.role !== 'super_admin' && tx.company_id !== caller.company_id) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }

      const validSig = await verifyRazorpaySignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
        keySecret
      );
      if (!validSig) {
        await serviceClient
          .from('payment_transactions')
          .update({ status: 'failed', failure_reason: 'HMAC signature verification failed' })
          .eq('id', tx.id);
        return jsonResponse({ error: 'Invalid payment signature' }, 400);
      }

      const rzpPayment = await razorpayRequest(
        `/payments/${razorpayPaymentId}`,
        'GET',
        gateway.key_id,
        keySecret
      );

      if (String(rzpPayment.order_id || '') !== razorpayOrderId) {
        return jsonResponse({ error: 'Payment order mismatch' }, 400);
      }

      let payStatus = String(rzpPayment.status || '');
      if (payStatus === 'authorized') {
        const capRes = await razorpayRequest(
          `/payments/${razorpayPaymentId}/capture`,
          'POST',
          gateway.key_id,
          keySecret,
          { amount: tx.amount_paise, currency: tx.currency }
        );
        payStatus = String(capRes.status || payStatus);
      }

      if (payStatus !== 'captured' && payStatus !== 'authorized') {
        await serviceClient
          .from('payment_transactions')
          .update({ status: 'failed', failure_reason: `Razorpay payment status: ${payStatus}` })
          .eq('id', tx.id);
        return jsonResponse({ error: `Payment not captured (status: ${payStatus})` }, 400);
      }

      const result = await activateSubscriptionFromTransaction(serviceClient, tx, {
        paymentId: razorpayPaymentId,
        signature: razorpaySignature,
        actorProfileId: caller.id,
      });

      return jsonResponse({ verified: true, status: 'paid', ...result });
    }

    // =========================================================================
    // 3B. MARK PAYMENT FAILED & SYNC STATUS (Company Admin & Super Admin)
    // =========================================================================
    if (action === 'mark_payment_failed') {
      const transactionId = sanitizeText(body.transactionId, 60);
      const razorpayPaymentId = sanitizeText(body.razorpayPaymentId, 120) || null;
      const reason = sanitizeText(body.reason, 400) || 'Payment failed or blocked at Razorpay.';

      const { data: tx } = await serviceClient
        .from('payment_transactions')
        .select('*')
        .eq('id', transactionId)
        .single();

      if (!tx) return jsonResponse({ error: 'Transaction not found' }, 404);
      if (caller.role !== 'super_admin' && tx.company_id !== caller.company_id) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      if (tx.status === 'paid') {
        return jsonResponse({ success: true, status: 'paid' });
      }

      await serviceClient
        .from('payment_transactions')
        .update({
          status: 'failed',
          razorpay_payment_id: razorpayPaymentId ?? tx.razorpay_payment_id,
          failure_reason: reason,
        })
        .eq('id', tx.id);

      return jsonResponse({ success: true, status: 'failed', reason });
    }

    if (action === 'sync_transaction_status') {
      const transactionId = sanitizeText(body.transactionId, 60);
      const { data: tx } = await serviceClient
        .from('payment_transactions')
        .select('*')
        .eq('id', transactionId)
        .single();

      if (!tx) return jsonResponse({ error: 'Transaction not found' }, 404);
      if (caller.role !== 'super_admin' && tx.company_id !== caller.company_id) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }

      const syncRes = await syncTransactionWithRazorpay(
        serviceClient,
        tx as TxRecord,
        gateway,
        keySecret,
        caller.id
      );
      return jsonResponse(syncRes);
    }

    // =========================================================================
    // 4. SUPER ADMIN EXCLUSIVE GATEWAY & BILLING CONTROLS
    // =========================================================================
    if (caller.role !== 'super_admin') {
      return jsonResponse({ error: 'Forbidden: Super Admin privileges required' }, 403);
    }

    if (action === 'update_gateway_settings') {
      const nextWhatsapp = sanitizeText(body.supportWhatsapp, 20) || gateway.support_whatsapp || '9556637112';
      const nextCheckoutMode: 'payment_link' | 'checkout' =
        body.checkoutMode === 'checkout'
          ? 'checkout'
          : body.checkoutMode === 'payment_link'
            ? 'payment_link'
            : gateway.checkout_mode;
      const nextConfig: GatewayConfig = {
        enabled: Boolean(body.enabled),
        allow_self_serve: Boolean(body.allowSelfServe),
        currency: sanitizeText(body.currency, 10).toUpperCase() || 'INR',
        key_id: sanitizeText(body.keyId, 100) || gateway.key_id,
        gateway_mode: (sanitizeText(body.keyId, 100) || gateway.key_id).startsWith('rzp_test_')
          ? 'test'
          : 'live',
        checkout_mode: nextCheckoutMode,
        intro_first_month_enabled:
          body.introFirstMonthEnabled !== undefined
            ? Boolean(body.introFirstMonthEnabled)
            : gateway.intro_first_month_enabled,
        intro_first_month_price:
          body.introFirstMonthPrice !== undefined
            ? Math.max(1, Number(body.introFirstMonthPrice) || 1)
            : gateway.intro_first_month_price,
        support_whatsapp: nextWhatsapp,
      };

      await Promise.all([
        serviceClient.from('platform_settings').upsert(
          {
            setting_key: 'razorpay_config',
            setting_value: nextConfig,
          },
          { onConflict: 'setting_key' }
        ),
        serviceClient.from('platform_settings').upsert(
          {
            setting_key: 'support_contact',
            setting_value: { whatsapp: nextWhatsapp, label: 'EMPLOYE REPORT Support' },
          },
          { onConflict: 'setting_key' }
        ),
      ]);

      await writeAuditLog(serviceClient, {
        user_id: caller.id,
        action: 'RAZORPAY_GATEWAY_SETTINGS_UPDATED',
        entity_type: 'platform_settings',
        entity_id: 'razorpay_config',
        details: nextConfig as unknown as Record<string, unknown>,
      });

      return jsonResponse({
        success: true,
        gateway: { ...nextConfig, secret_configured: Boolean(keySecret) },
      });
    }

    if (action === 'update_plan_full') {
      const planCode = sanitizeText(body.planCode, 40);
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.planName !== undefined) updates.plan_name = sanitizeText(body.planName, 80);
      if (body.description !== undefined) updates.description = sanitizeText(body.description, 300);
      if (body.priceMonthly !== undefined) updates.price_monthly = Math.max(0, Number(body.priceMonthly) || 0);
      if (body.priceYearly !== undefined) updates.price_yearly = Math.max(0, Number(body.priceYearly) || 0);
      if (body.employeeLimit !== undefined) updates.employee_limit = Math.max(1, Number(body.employeeLimit) || 1);
      if (body.storageLimitMb !== undefined) updates.storage_limit_mb = Math.max(100, Number(body.storageLimitMb) || 512);
      if (body.trialDays !== undefined) updates.trial_days = Math.max(1, Number(body.trialDays) || 14);
      if (body.maxCompanyAdmins !== undefined) updates.max_company_admins = Math.max(1, Number(body.maxCompanyAdmins) || 1);
      if (body.isActive !== undefined) updates.is_active = Boolean(body.isActive);

      const { error } = await serviceClient
        .from('subscription_plans')
        .update(updates)
        .eq('plan_code', planCode);

      if (error) throw error;

      await writeAuditLog(serviceClient, {
        user_id: caller.id,
        action: 'SUBSCRIPTION_PLAN_UPDATED',
        entity_type: 'subscription_plan',
        entity_id: planCode,
        details: updates,
      });

      return jsonResponse({ success: true });
    }

    if (action === 'record_manual_payment') {
      const companyId = sanitizeText(body.companyId, 60);
      const planCode = sanitizeText(body.planCode, 40);
      const billingCycle = sanitizeText(body.billingCycle, 20) === 'yearly' ? 'yearly' : 'monthly';
      const referenceNote = sanitizeText(body.referenceNote, 200) || 'Offline / Manual settlement by App Owner';

      const { data: plan } = await serviceClient
        .from('subscription_plans')
        .select('*')
        .eq('plan_code', planCode)
        .single();

      if (!companyId || !plan) {
        return jsonResponse({ error: 'Valid company and plan required' }, 400);
      }

      const defaultAmt = billingCycle === 'yearly' ? Number(plan.price_yearly) : Number(plan.price_monthly);
      const amountDisplay =
        body.amount !== undefined && body.amount !== '' ? Math.max(0, Number(body.amount) || 0) : defaultAmt;
      const amountPaise = Math.round(amountDisplay * 100);
      const receipt = `manual_${Date.now()}_${companyId.slice(0, 8)}`;

      const { data: txRow, error: txErr } = await serviceClient
        .from('payment_transactions')
        .insert({
          company_id: companyId,
          initiated_by: caller.id,
          plan_code: plan.plan_code,
          billing_cycle: billingCycle,
          provider: 'manual',
          currency: gateway.currency,
          amount_paise: amountPaise,
          amount_display: amountDisplay,
          status: 'created',
          receipt,
          notes: { reference_note: referenceNote, recorded_by: caller.email },
        })
        .select('*')
        .single();

      if (txErr) throw txErr;

      const result = await activateSubscriptionFromTransaction(serviceClient, txRow, {
        paymentId: `MANUAL-${Date.now()}`,
        actorProfileId: caller.id,
      });

      return jsonResponse({ success: true, transactionId: txRow.id, ...result });
    }

    if (action === 'refund_payment') {
      const transactionId = sanitizeText(body.transactionId, 60);
      const reason = sanitizeText(body.reason, 300) || 'Refund issued by Super Admin.';
      const cancelSubscription = Boolean(body.cancelSubscription);

      const { data: tx } = await serviceClient
        .from('payment_transactions')
        .select('*')
        .eq('id', transactionId)
        .single();

      if (!tx) return jsonResponse({ error: 'Transaction not found' }, 404);
      if (tx.status !== 'paid') {
        return jsonResponse({ error: 'Only paid transactions can be refunded.' }, 400);
      }

      let refundId: string | null = null;
      if (tx.provider !== 'manual' && tx.razorpay_payment_id) {
        const refundRes = await razorpayRequest(
          `/payments/${tx.razorpay_payment_id}/refund`,
          'POST',
          gateway.key_id,
          keySecret,
          { notes: { reason, refunded_by: caller.email } }
        );
        refundId = String(refundRes.id || '');
      }

      await serviceClient
        .from('payment_transactions')
        .update({
          status: 'refunded',
          failure_reason: reason,
          notes: { ...(tx.notes ?? {}), refund_id: refundId, refund_reason: reason },
        })
        .eq('id', tx.id);

      if (cancelSubscription) {
        await serviceClient
          .from('subscriptions')
          .update({ status: 'cancelled' })
          .eq('company_id', tx.company_id);
      }

      const { data: admins } = await serviceClient
        .from('profiles')
        .select('id')
        .eq('company_id', tx.company_id)
        .eq('role', 'company_admin')
        .eq('status', 'active');

      await sendNotification(serviceClient, {
        company_id: tx.company_id,
        user_ids: (admins ?? []).map((a) => a.id),
        title: 'Subscription Payment Refunded',
        message: `A refund for ${tx.currency} ${tx.amount_display} (${tx.plan_code}) has been processed. Reason: ${reason}`,
        type: 'PAYMENT_REFUNDED',
        metadata: { transaction_id: tx.id, refund_id: refundId },
      });

      await writeAuditLog(serviceClient, {
        company_id: tx.company_id,
        user_id: caller.id,
        action: 'PAYMENT_REFUNDED',
        entity_type: 'payment_transaction',
        entity_id: tx.id,
        details: { refund_id: refundId, reason, cancelSubscription },
      });

      return jsonResponse({ success: true, refundId });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected payment error' },
      500
    );
  }
});
