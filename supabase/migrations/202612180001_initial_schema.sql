-- EMPLOYE REPORT: Initial Database Schema
-- Multi-Company Employee Reporting SaaS Application
-- Roles: super_admin, company_admin (merged Owner + Manager), employee

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. COMPANIES
-- ============================================================================
CREATE TABLE public.companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_code TEXT UNIQUE,
    company_name TEXT NOT NULL,
    company_email TEXT NOT NULL UNIQUE,
    company_phone TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'India',
    website TEXT,
    logo_url TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'rejected', 'suspended', 'deactivated')),
    rejection_reason TEXT,
    auto_approve_employees BOOLEAN NOT NULL DEFAULT false,
    require_gps BOOLEAN NOT NULL DEFAULT false,
    require_photo BOOLEAN NOT NULL DEFAULT false,
    max_images_per_report INTEGER NOT NULL DEFAULT 5 CHECK (max_images_per_report BETWEEN 1 AND 20),
    max_image_size_mb INTEGER NOT NULL DEFAULT 5 CHECK (max_image_size_mb BETWEEN 1 AND 25),
    working_days INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5,6}',
    weekly_holidays INTEGER[] NOT NULL DEFAULT '{7}',
    submission_deadline TIME NOT NULL DEFAULT '21:00:00',
    allow_report_edit_after_submit BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    approved_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_companies_status ON public.companies(status);
CREATE INDEX idx_companies_code ON public.companies(company_code);

-- ============================================================================
-- 2. DEPARTMENTS
-- ============================================================================
CREATE TABLE public.departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    department_name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (company_id, department_name)
);

CREATE INDEX idx_departments_company ON public.departments(company_id);

-- ============================================================================
-- 3. PROFILES
-- ============================================================================
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    employee_id TEXT,
    role TEXT NOT NULL CHECK (role IN ('super_admin', 'company_admin', 'employee')),
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    designation TEXT,
    status TEXT NOT NULL DEFAULT 'pending_approval'
        CHECK (status IN ('pending_approval', 'active', 'blocked', 'rejected', 'deactivated')),
    email_verified BOOLEAN NOT NULL DEFAULT false,
    joining_date DATE DEFAULT CURRENT_DATE,
    last_login_at TIMESTAMPTZ,
    avatar_url TEXT,
    notification_preferences JSONB NOT NULL DEFAULT '{"push": true, "in_app": true, "email": true, "daily_reminder": true}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (company_id, employee_id),
    CONSTRAINT chk_role_company_association CHECK (
        (role = 'super_admin' AND company_id IS NULL) OR
        (role IN ('company_admin', 'employee') AND company_id IS NOT NULL)
    )
);

CREATE INDEX idx_profiles_auth_user ON public.profiles(auth_user_id);
CREATE INDEX idx_profiles_company ON public.profiles(company_id);
CREATE INDEX idx_profiles_role ON public.profiles(role);
CREATE INDEX idx_profiles_status ON public.profiles(status);

-- ============================================================================
-- 4. COMPANY ADMINS (supports multiple Company Admins with equal permissions)
-- ============================================================================
CREATE TABLE public.company_admins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (company_id, user_id)
);

CREATE INDEX idx_company_admins_company ON public.company_admins(company_id);
CREATE INDEX idx_company_admins_user ON public.company_admins(user_id);

-- ============================================================================
-- 5. REPORT TEMPLATES (configurable per company + starter templates)
-- ============================================================================
CREATE TABLE public.report_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
    template_name TEXT NOT NULL,
    target_role_type TEXT NOT NULL,
    description TEXT,
    fields_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_report_templates_company ON public.report_templates(company_id);

-- ============================================================================
-- 6. REPORTS
-- ============================================================================
CREATE TABLE public.reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_code TEXT UNIQUE,
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    template_id UUID REFERENCES public.report_templates(id) ON DELETE SET NULL,
    client_submission_token TEXT,
    report_date DATE NOT NULL DEFAULT CURRENT_DATE,
    report_title TEXT NOT NULL,
    work_category TEXT NOT NULL,
    work_summary TEXT NOT NULL,
    work_description TEXT,
    start_time TEXT,
    end_time TEXT,
    total_duration_minutes INTEGER,
    customer_name TEXT,
    contact_person TEXT,
    customer_phone TEXT,
    visit_address TEXT,
    visit_purpose TEXT,
    products_discussed TEXT,
    meeting_summary TEXT,
    business_opportunity TEXT,
    order_received BOOLEAN NOT NULL DEFAULT false,
    order_value NUMERIC(14, 2),
    followup_required BOOLEAN NOT NULL DEFAULT false,
    followup_date DATE,
    daily_target TEXT,
    achievement TEXT,
    pending_work TEXT,
    challenges TEXT,
    tomorrow_plan TEXT,
    additional_notes TEXT,
    custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    location_address TEXT,
    location_captured_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'submitted', 'under_review', 'reviewed', 'correction_requested', 'resubmitted')),
    submitted_at TIMESTAMPTZ,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (employee_id, client_submission_token)
);

CREATE INDEX idx_reports_company_date ON public.reports(company_id, report_date DESC);
CREATE INDEX idx_reports_employee_date ON public.reports(employee_id, report_date DESC);
CREATE INDEX idx_reports_status ON public.reports(status);
CREATE INDEX idx_reports_customer ON public.reports(company_id, customer_name);

-- ============================================================================
-- 7. REPORT IMAGES (private bucket references)
-- ============================================================================
CREATE TABLE public.report_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
    image_path TEXT NOT NULL,
    description TEXT,
    file_size_bytes INTEGER,
    mime_type TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_report_images_report ON public.report_images(report_id);
CREATE INDEX idx_report_images_company ON public.report_images(company_id);

-- ============================================================================
-- 8. REPORT REVIEWS
-- ============================================================================
CREATE TABLE public.report_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
    admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    comments TEXT NOT NULL,
    review_status TEXT NOT NULL CHECK (review_status IN ('under_review', 'reviewed', 'correction_requested')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_report_reviews_report ON public.report_reviews(report_id, created_at DESC);

-- ============================================================================
-- 9. REPORT VERSIONS (immutable audit trail on edits)
-- ============================================================================
CREATE TABLE public.report_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    previous_data JSONB NOT NULL,
    changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (report_id, version_number)
);

CREATE INDEX idx_report_versions_report ON public.report_versions(report_id, version_number DESC);

-- ============================================================================
-- 10. NOTIFICATIONS
-- ============================================================================
CREATE TABLE public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- ============================================================================
-- 11. SUBSCRIPTION PLANS & SUBSCRIPTIONS
-- ============================================================================
CREATE TABLE public.subscription_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_code TEXT NOT NULL UNIQUE CHECK (plan_code IN ('FREE_TRIAL', 'BASIC', 'BUSINESS', 'ENTERPRISE')),
    plan_name TEXT NOT NULL,
    description TEXT,
    price_monthly NUMERIC(10, 2) NOT NULL DEFAULT 0,
    price_yearly NUMERIC(10, 2) NOT NULL DEFAULT 0,
    employee_limit INTEGER NOT NULL DEFAULT 10,
    storage_limit_mb INTEGER NOT NULL DEFAULT 1024,
    trial_days INTEGER NOT NULL DEFAULT 14,
    max_company_admins INTEGER NOT NULL DEFAULT 1,
    features JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    plan_name TEXT NOT NULL CHECK (plan_name IN ('FREE_TRIAL', 'BASIC', 'BUSINESS', 'ENTERPRISE')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('trial', 'active', 'expired', 'cancelled')),
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE NOT NULL,
    employee_limit INTEGER NOT NULL DEFAULT 10,
    storage_limit_mb INTEGER NOT NULL DEFAULT 1024,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_subscriptions_company ON public.subscriptions(company_id);

-- ============================================================================
-- 12. AUDIT LOGS
-- ============================================================================
CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_company_time ON public.audit_logs(company_id, created_at DESC);
CREATE INDEX idx_audit_logs_time ON public.audit_logs(created_at DESC);

-- ============================================================================
-- 13. PLATFORM SETTINGS
-- ============================================================================
CREATE TABLE public.platform_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    setting_key TEXT NOT NULL UNIQUE,
    setting_value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 14. USER DEVICES (Expo Push Tokens)
-- ============================================================================
CREATE TABLE public.user_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    device_token TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, device_token)
);

-- ============================================================================
-- 15. COMPLIANCE & SUPPORT TABLES (Leaves, Holidays, Login History, Support)
-- ============================================================================
CREATE TABLE public.employee_leaves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (end_date >= start_date)
);

CREATE TABLE public.company_holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    holiday_date DATE NOT NULL,
    holiday_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (company_id, holiday_date)
);

CREATE TABLE public.login_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    platform TEXT,
    device_info TEXT,
    ip_address TEXT,
    logged_in_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_login_history_user ON public.login_history(user_id, logged_in_at DESC);

CREATE TABLE public.support_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
    admin_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
