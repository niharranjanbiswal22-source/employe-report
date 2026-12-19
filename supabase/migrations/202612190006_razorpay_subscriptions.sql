-- EMPLOYE REPORT: Razorpay Payment Gateway & Subscription Transactions
-- Adds payment_transactions ledger, Razorpay platform configuration, and INR-ready plan defaults.

CREATE TABLE IF NOT EXISTS public.payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
    initiated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    plan_code TEXT NOT NULL CHECK (plan_code IN ('FREE_TRIAL', 'BASIC', 'BUSINESS', 'ENTERPRISE')),
    billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'yearly', 'custom')),
    provider TEXT NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay', 'razorpay_link', 'manual')),
    currency TEXT NOT NULL DEFAULT 'INR',
    amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
    amount_display NUMERIC(12, 2) NOT NULL DEFAULT 0,
    razorpay_order_id TEXT UNIQUE,
    razorpay_payment_id TEXT,
    razorpay_payment_link_id TEXT UNIQUE,
    razorpay_payment_link_url TEXT,
    razorpay_signature TEXT,
    status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'pending', 'paid', 'failed', 'refunded', 'cancelled')),
    receipt TEXT NOT NULL,
    notes JSONB NOT NULL DEFAULT '{}'::jsonb,
    failure_reason TEXT,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_company ON public.payment_transactions(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_tx_status ON public.payment_transactions(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
    BEFORE UPDATE ON public.payment_transactions
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

-- Strict RLS: Authenticated users can ONLY view payment transactions for their own company (or all if Super Admin).
-- All writes happen exclusively inside Edge Functions using service_role after server-side Razorpay signature verification.
DROP POLICY IF EXISTS payment_transactions_select ON public.payment_transactions;
CREATE POLICY payment_transactions_select ON public.payment_transactions FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
);

GRANT SELECT ON public.payment_transactions TO authenticated;
GRANT ALL PRIVILEGES ON public.payment_transactions TO service_role;

-- Default Razorpay Gateway settings (public config only; RAZORPAY_KEY_SECRET lives strictly in Supabase Edge Secrets)
INSERT INTO public.platform_settings (setting_key, setting_value)
VALUES (
    'razorpay_config',
    '{"enabled": true, "currency": "INR", "key_id": "rzp_live_TzeBGXLZwswIUp", "allow_self_serve": true, "gateway_mode": "live"}'::jsonb
)
ON CONFLICT (setting_key) DO NOTHING;

-- Update default USD placeholder pricing to INR defaults only if untouched from initial seed
UPDATE public.subscription_plans
SET price_monthly = 499.00, price_yearly = 4990.00
WHERE plan_code = 'BASIC' AND price_monthly = 29.00 AND price_yearly = 290.00;

UPDATE public.subscription_plans
SET price_monthly = 1499.00, price_yearly = 14990.00
WHERE plan_code = 'BUSINESS' AND price_monthly = 79.00 AND price_yearly = 790.00;

UPDATE public.subscription_plans
SET price_monthly = 3999.00, price_yearly = 39990.00
WHERE plan_code = 'ENTERPRISE' AND price_monthly = 199.00 AND price_yearly = 1990.00;
