-- EMPLOYE REPORT: Add configurable checkout_mode to razorpay_config
-- Default to 'payment_link' so live UPI/Card payments work immediately on all devices/domains
-- while https://employe-report-app.vercel.app/ awaits Razorpay domain approval.
-- Super Admin can switch to 'checkout' (in-app modal) once approved.

UPDATE public.platform_settings
SET setting_value = setting_value || '{"checkout_mode": "payment_link"}'::jsonb,
    updated_at = now()
WHERE setting_key = 'razorpay_config';
