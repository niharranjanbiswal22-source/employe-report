-- EMPLOYE REPORT: Explicit PostgreSQL Schema, Table, Sequence, and Routine Grants
-- Required so service_role Edge Functions and RLS-protected authenticated clients can access public tables.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Service role (Edge Functions) gets full access
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL ROUTINES IN SCHEMA public TO service_role;

-- Authenticated users get DML privileges guarded strictly by RLS policies
GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.companies,
    public.departments,
    public.profiles,
    public.company_admins,
    public.report_templates,
    public.reports,
    public.report_images,
    public.report_reviews,
    public.report_versions,
    public.notifications,
    public.subscription_plans,
    public.subscriptions,
    public.audit_logs,
    public.platform_settings,
    public.user_devices,
    public.employee_leaves,
    public.company_holidays,
    public.login_history,
    public.support_requests
TO authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Never grant any direct privileges on public.email_otps to anon or authenticated
REVOKE ALL ON public.email_otps FROM anon, authenticated;

-- Ensure future tables/sequences also get appropriate default privileges for service_role
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO service_role;
