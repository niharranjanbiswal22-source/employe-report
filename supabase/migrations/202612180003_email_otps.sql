-- EMPLOYE REPORT: Server-side EmailJS OTP storage (strictly locked to service_role)

CREATE TABLE public.email_otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('login', 'forgot_password')),
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_email_otps_lookup ON public.email_otps(email, purpose, created_at DESC);

ALTER TABLE public.email_otps ENABLE ROW LEVEL SECURITY;
-- No public/authenticated policies: only Edge Functions using service_role can access email_otps.

INSERT INTO public.platform_settings (setting_key, setting_value)
VALUES (
    'emailjs_config',
    '{"service_id": "", "template_id": "", "public_key": ""}'::jsonb
)
ON CONFLICT (setting_key) DO NOTHING;
