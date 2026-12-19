-- EMPLOYE REPORT: Security & RLS Verification Script
-- Run against a local or staging Supabase DB with pgTAP or psql to verify invariants.

-- 1. Verify RLS is enabled on all application tables
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'companies', 'departments', 'profiles', 'company_admins',
    'report_templates', 'reports', 'report_images', 'report_reviews',
    'report_versions', 'notifications', 'subscription_plans', 'subscriptions',
    'audit_logs', 'platform_settings', 'user_devices', 'employee_leaves',
    'company_holidays', 'login_history', 'support_requests'
  )
  AND rowsecurity = false;
-- Expected: 0 rows

-- 2. Verify private storage buckets (public must be false)
SELECT id, public FROM storage.buckets WHERE id IN ('report-images', 'company-logos');
-- Expected: both rows have public = false

-- 3. Verify role check constraint allows ONLY super_admin, company_admin, employee
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid = 'public.profiles'::regclass AND contype = 'c';
