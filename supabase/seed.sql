-- EMPLOYE REPORT: Seed Data
-- Note: Do NOT hardcode any public Super Admin or Strongmate admin account here.
-- The first Super Admin must be bootstrapped securely via the bootstrap-super-admin Edge Function.
-- Strongmate Chemicals Pvt. Ltd. must register via Company Registration and be approved by App Owner.

-- ============================================================================
-- DEFAULT SUBSCRIPTION PLANS
-- ============================================================================
INSERT INTO public.subscription_plans (
    plan_code, plan_name, description, price_monthly, price_yearly,
    employee_limit, storage_limit_mb, trial_days, max_company_admins, features
) VALUES
(
    'FREE_TRIAL',
    'Free Trial',
    'Evaluate EMPLOYE REPORT with limited employees, storage, and reporting period.',
    0.00, 0.00, 10, 512, 14, 1,
    '["Daily Work Reports", "Up to 10 Employees", "512 MB Photo Storage", "14-Day Trial"]'::jsonb
),
(
    'BASIC',
    'Basic Plan',
    'Essential daily reporting and employee management for growing teams.',
    499.00, 4990.00, 35, 2048, 14, 2,
    '["Daily Work Reports", "Employee Management", "Basic CSV/Excel Exports", "Up to 35 Employees", "2 GB Storage"]'::jsonb
),
(
    'BUSINESS',
    'Business Plan',
    'Multi-admin management, advanced analytics, and full PDF & Excel exports.',
    1499.00, 14990.00, 150, 10240, 14, 5,
    '["Multiple Company Admins", "Advanced Analytics", "PDF & Excel Exports", "Up to 150 Employees", "10 GB Storage"]'::jsonb
),
(
    'ENTERPRISE',
    'Enterprise Plan',
    'Custom employee limits, custom reporting templates, and priority support.',
    3999.00, 39990.00, 1000, 51200, 30, 20,
    '["Custom Employee Limits", "Custom Report Templates", "Advanced Compliance Rules", "Priority Support", "50 GB Storage"]'::jsonb
)
ON CONFLICT (plan_code) DO NOTHING;

-- ============================================================================
-- DEFAULT PLATFORM SETTINGS
-- ============================================================================
INSERT INTO public.platform_settings (setting_key, setting_value) VALUES
('default_trial_days', '{"days": 14}'::jsonb),
('default_image_limits', '{"max_images_per_report": 5, "max_image_size_mb": 5}'::jsonb),
('platform_branding', '{"app_name": "EMPLOYE REPORT", "tagline": "Every Employee. Every Activity. One Report."}'::jsonb),
('security_policy', '{"min_password_length": 8, "require_email_verification": true, "session_timeout_hours": 72}'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

-- ============================================================================
-- STARTER REPORT TEMPLATES (Global templates available to all companies)
-- Tailored for Sales, Field, Marketing, Office, and Customer Visits
-- ============================================================================
INSERT INTO public.report_templates (company_id, template_name, target_role_type, description, fields_config)
VALUES
(
    NULL,
    'Sales Executive Daily Report',
    'Sales Executive',
    'Track dealer visits, chemical/product pitches, orders closed, and next follow-ups.',
    '{
        "sections": ["work_details", "customer_visit", "daily_achievement", "photos", "gps"],
        "required_fields": ["report_title", "work_summary", "customer_name", "visit_purpose", "products_discussed", "achievement"],
        "labels": {
            "customer_name": "Customer / Dealer Name",
            "products_discussed": "Products / Chemical Formulations Discussed",
            "order_value": "Order Value (INR / USD)"
        }
    }'::jsonb
),
(
    NULL,
    'Field Representative Visit Report',
    'Field Representative',
    'Field inspections, site demonstrations, sample trials, and GPS-verified customer visits.',
    '{
        "sections": ["work_details", "customer_visit", "daily_achievement", "photos", "gps"],
        "required_fields": ["report_title", "work_summary", "customer_name", "visit_address", "meeting_summary"],
        "labels": {
            "customer_name": "Client / Site Name",
            "visit_purpose": "Site Inspection / Demo Purpose"
        }
    }'::jsonb
),
(
    NULL,
    'Marketing Executive Activity Report',
    'Marketing Employee',
    'Distributor outreach, branding campaigns, market feedback, and lead generation.',
    '{
        "sections": ["work_details", "customer_visit", "daily_achievement", "photos", "gps"],
        "required_fields": ["report_title", "work_summary", "business_opportunity", "achievement"],
        "labels": {
            "customer_name": "Partner / Campaign Account",
            "business_opportunity": "Market Opportunity & Leads"
        }
    }'::jsonb
),
(
    NULL,
    'Office Employee Daily Work Report',
    'Office Employee',
    'Internal operations, documentation, dispatch coordination, and daily task completion.',
    '{
        "sections": ["work_details", "daily_achievement", "photos"],
        "required_fields": ["report_title", "work_summary", "daily_target", "achievement"],
        "labels": {
            "work_category": "Department Task Category"
        }
    }'::jsonb
),
(
    NULL,
    'Customer Visit Summary Report',
    'Customer Visit',
    'Focused report for key account visits, technical discussions, and order follow-ups.',
    '{
        "sections": ["work_details", "customer_visit", "daily_achievement", "photos", "gps"],
        "required_fields": ["report_title", "work_summary", "customer_name", "contact_person", "products_discussed", "followup_required"],
        "labels": {
            "contact_person": "Key Decision Maker / Contact Person"
        }
    }'::jsonb
);
