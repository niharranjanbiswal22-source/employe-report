-- EMPLOYE REPORT: First Month ₹1 Intro Offer + WhatsApp Support Contact Config

UPDATE public.platform_settings
SET setting_value = setting_value || '{
  "intro_first_month_enabled": true,
  "intro_first_month_price": 1,
  "support_whatsapp": "9556637112"
}'::jsonb,
    updated_at = now()
WHERE setting_key = 'razorpay_config';

INSERT INTO public.platform_settings (setting_key, setting_value)
VALUES (
    'support_contact',
    '{"whatsapp": "9556637112", "label": "EMPLOYE REPORT Support"}'::jsonb
)
ON CONFLICT (setting_key) DO UPDATE
SET setting_value = EXCLUDED.setting_value,
    updated_at = now();

-- Allow authenticated employees and company admins to read support_contact setting safely
DROP POLICY IF EXISTS platform_settings_support_select ON public.platform_settings;
CREATE POLICY platform_settings_support_select ON public.platform_settings FOR SELECT TO authenticated
USING (setting_key = 'support_contact');
