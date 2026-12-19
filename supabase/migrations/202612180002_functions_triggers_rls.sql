-- EMPLOYE REPORT: Functions, Triggers, Row Level Security & Storage Policies

-- ============================================================================
-- HELPER FUNCTIONS (SECURITY DEFINER)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE auth_user_id = auth.uid()
          AND role = 'super_admin'
          AND status = 'active'
    );
$$;

CREATE OR REPLACE FUNCTION public.get_my_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id
    FROM public.profiles
    WHERE auth_user_id = auth.uid()
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_company_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT company_id
    FROM public.profiles
    WHERE auth_user_id = auth.uid()
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_company_admin(target_company_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN public.companies c ON c.id = p.company_id
        WHERE p.auth_user_id = auth.uid()
          AND p.role = 'company_admin'
          AND p.status = 'active'
          AND c.status = 'active'
          AND (target_company_id IS NULL OR p.company_id = target_company_id)
    );
$$;

CREATE OR REPLACE FUNCTION public.is_active_company_member(target_company_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN public.companies c ON c.id = p.company_id
        WHERE p.auth_user_id = auth.uid()
          AND p.company_id = target_company_id
          AND p.status = 'active'
          AND c.status = 'active'
    );
$$;

-- ============================================================================
-- UNIQUE ID GENERATORS
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.company_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.report_code_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_company_code(p_company_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean TEXT;
    v_prefix TEXT;
    v_seq INTEGER;
    v_candidate TEXT;
BEGIN
    v_clean := upper(regexp_replace(coalesce(p_company_name, ''), '[^a-zA-Z ]', '', 'g'));

    -- Special friendly prefix for Strongmate Chemicals while remaining generic
    IF v_clean LIKE '%STRONGMATE%CHEMICAL%' THEN
        v_prefix := 'SMC';
    ELSE
        v_prefix := 'COMP';
    END IF;

    LOOP
        v_seq := nextval('public.company_code_seq');
        v_candidate := v_prefix || lpad(v_seq::TEXT, 3, '0');
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public.companies WHERE company_code = v_candidate
        );
    END LOOP;

    RETURN v_candidate;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_employee_id(p_company_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_max INTEGER;
    v_candidate TEXT;
BEGIN
    SELECT COALESCE(MAX(
        CASE
            WHEN employee_id ~ '^EMP[0-9]+$' THEN substring(employee_id FROM 4)::INTEGER
            ELSE 0
        END
    ), 0)
    INTO v_max
    FROM public.profiles
    WHERE company_id = p_company_id;

    LOOP
        v_max := v_max + 1;
        v_candidate := 'EMP' || lpad(v_max::TEXT, 3, '0');
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public.profiles
            WHERE company_id = p_company_id AND employee_id = v_candidate
        );
    END LOOP;

    RETURN v_candidate;
END;
$$;

-- ============================================================================
-- PUBLIC SAFE RPC: VERIFY COMPANY CODE FOR EMPLOYEE REGISTRATION
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_company_code(p_company_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_company RECORD;
    v_departments JSONB;
BEGIN
    SELECT id, company_name, company_code, status
    INTO v_company
    FROM public.companies
    WHERE upper(company_code) = upper(trim(coalesce(p_company_code, '')))
    LIMIT 1;

    IF v_company IS NULL THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'Company code not found.');
    END IF;

    IF v_company.status <> 'active' THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'This company workspace is not currently active.');
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'department_name', department_name) ORDER BY department_name), '[]'::jsonb)
    INTO v_departments
    FROM public.departments
    WHERE company_id = v_company.id;

    RETURN jsonb_build_object(
        'valid', true,
        'company_id', v_company.id,
        'company_name', v_company.company_name,
        'company_code', v_company.company_code,
        'departments', v_departments
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_company_code(TEXT) TO anon, authenticated;

-- ============================================================================
-- REPORTING COMPLIANCE RPC (Excludes weekly holidays, company holidays, approved leave)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.calculate_company_compliance(
    p_company_id UUID,
    p_start_date DATE,
    p_end_date DATE
)
RETURNS TABLE (
    employee_profile_id UUID,
    employee_name TEXT,
    employee_code TEXT,
    department_name TEXT,
    required_days INTEGER,
    submitted_days INTEGER,
    leave_days INTEGER,
    compliance_percent NUMERIC
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_working_days INTEGER[];
    v_weekly_holidays INTEGER[];
BEGIN
    IF NOT (public.is_super_admin() OR public.is_company_admin(p_company_id)) THEN
        RAISE EXCEPTION 'Unauthorized compliance access';
    END IF;

    SELECT c.working_days, c.weekly_holidays
    INTO v_working_days, v_weekly_holidays
    FROM public.companies c
    WHERE c.id = p_company_id;

    RETURN QUERY
    WITH date_series AS (
        SELECT d::DATE AS cal_date,
               EXTRACT(ISODOW FROM d)::INTEGER AS iso_dow
        FROM generate_series(p_start_date, p_end_date, INTERVAL '1 day') AS d
    ),
    company_open_days AS (
        SELECT ds.cal_date
        FROM date_series ds
        WHERE ds.iso_dow = ANY(v_working_days)
          AND NOT (ds.iso_dow = ANY(v_weekly_holidays))
          AND NOT EXISTS (
              SELECT 1 FROM public.company_holidays ch
              WHERE ch.company_id = p_company_id AND ch.holiday_date = ds.cal_date
          )
    ),
    active_employees AS (
        SELECT p.id, p.full_name, p.employee_id, d.department_name, p.joining_date
        FROM public.profiles p
        LEFT JOIN public.departments d ON d.id = p.department_id
        WHERE p.company_id = p_company_id
          AND p.role = 'employee'
          AND p.status = 'active'
    )
    SELECT
        ae.id,
        ae.full_name,
        ae.employee_id,
        COALESCE(ae.department_name, 'General'),
        (
            SELECT COUNT(*)::INTEGER
            FROM company_open_days cod
            WHERE cod.cal_date >= COALESCE(ae.joining_date, p_start_date)
              AND NOT EXISTS (
                  SELECT 1 FROM public.employee_leaves el
                  WHERE el.employee_id = ae.id
                    AND el.status = 'approved'
                    AND cod.cal_date BETWEEN el.start_date AND el.end_date
              )
        ) AS required_days,
        (
            SELECT COUNT(DISTINCT r.report_date)::INTEGER
            FROM public.reports r
            WHERE r.employee_id = ae.id
              AND r.report_date BETWEEN p_start_date AND p_end_date
              AND r.status <> 'draft'
        ) AS submitted_days,
        (
            SELECT COUNT(*)::INTEGER
            FROM company_open_days cod
            WHERE EXISTS (
                SELECT 1 FROM public.employee_leaves el
                WHERE el.employee_id = ae.id
                  AND el.status = 'approved'
                  AND cod.cal_date BETWEEN el.start_date AND el.end_date
            )
        ) AS leave_days,
        CASE
            WHEN (
                SELECT COUNT(*)
                FROM company_open_days cod
                WHERE cod.cal_date >= COALESCE(ae.joining_date, p_start_date)
                  AND NOT EXISTS (
                      SELECT 1 FROM public.employee_leaves el
                      WHERE el.employee_id = ae.id
                        AND el.status = 'approved'
                        AND cod.cal_date BETWEEN el.start_date AND el.end_date
                  )
            ) = 0 THEN 100.0
            ELSE ROUND(
                LEAST(
                    100.0,
                    (
                        SELECT COUNT(DISTINCT r.report_date)::NUMERIC
                        FROM public.reports r
                        WHERE r.employee_id = ae.id
                          AND r.report_date BETWEEN p_start_date AND p_end_date
                          AND r.status <> 'draft'
                    ) * 100.0 / (
                        SELECT COUNT(*)::NUMERIC
                        FROM company_open_days cod
                        WHERE cod.cal_date >= COALESCE(ae.joining_date, p_start_date)
                          AND NOT EXISTS (
                              SELECT 1 FROM public.employee_leaves el
                              WHERE el.employee_id = ae.id
                                AND el.status = 'approved'
                                AND cod.cal_date BETWEEN el.start_date AND el.end_date
                          )
                    )
                ),
                1
            )
        END AS compliance_percent
    FROM active_employees ae
    ORDER BY ae.full_name;
END;
$$;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_companies_updated_at
    BEFORE UPDATE ON public.companies
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TRIGGER trg_reports_updated_at
    BEFORE UPDATE ON public.reports
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TRIGGER trg_subscriptions_updated_at
    BEFORE UPDATE ON public.subscriptions
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TRIGGER trg_support_requests_updated_at
    BEFORE UPDATE ON public.support_requests
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Prevent client-side privilege escalation or company tampering
CREATE OR REPLACE FUNCTION public.guard_profile_updates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Allow service_role / postgres migrations
    IF current_setting('role', true) IN ('service_role', 'postgres', 'supabase_admin') OR auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    -- Non-super-admin cannot change role, company_id, auth_user_id, or email_verified
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.company_id IS DISTINCT FROM OLD.company_id
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id THEN
        RAISE EXCEPTION 'Forbidden: role or company association cannot be modified directly.';
    END IF;

    -- If updating own profile as employee, cannot self-activate or change employee_id/status/department
    IF OLD.auth_user_id = auth.uid() AND OLD.role = 'employee' THEN
        IF NEW.status IS DISTINCT FROM OLD.status
           OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
           OR NEW.department_id IS DISTINCT FROM OLD.department_id
           OR NEW.joining_date IS DISTINCT FROM OLD.joining_date THEN
            RAISE EXCEPTION 'Forbidden: employees cannot modify their own status, employee ID, or department.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_profile_updates
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.guard_profile_updates();

CREATE OR REPLACE FUNCTION public.guard_company_updates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF current_setting('role', true) IN ('service_role', 'postgres', 'supabase_admin') OR auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF public.is_super_admin() THEN
        RETURN NEW;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.company_code IS DISTINCT FROM OLD.company_code
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
        RAISE EXCEPTION 'Forbidden: only the App Owner can change company approval status or company code.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_company_updates
    BEFORE UPDATE ON public.companies
    FOR EACH ROW EXECUTE FUNCTION public.guard_company_updates();

-- Report code + version history snapshot (never silently overwrite submitted/reviewed reports)
CREATE OR REPLACE FUNCTION public.prepare_report_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.report_code IS NULL THEN
        NEW.report_code := 'RPT-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' ||
                           lpad(nextval('public.report_code_seq')::TEXT, 5, '0');
    END IF;

    IF NEW.status <> 'draft' AND NEW.submitted_at IS NULL THEN
        NEW.submitted_at := now();
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prepare_report_insert
    BEFORE INSERT ON public.reports
    FOR EACH ROW EXECUTE FUNCTION public.prepare_report_insert();

CREATE OR REPLACE FUNCTION public.snapshot_report_version()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_next_ver INTEGER;
    v_actor_id UUID;
    v_allow_edit BOOLEAN;
BEGIN
    v_actor_id := public.get_my_profile_id();

    -- Prevent employee from silently editing already submitted/reviewed reports unless allowed or correction requested
    IF v_actor_id = OLD.employee_id AND NOT public.is_company_admin(OLD.company_id) AND NOT public.is_super_admin() THEN
        SELECT allow_report_edit_after_submit INTO v_allow_edit
        FROM public.companies WHERE id = OLD.company_id;

        IF OLD.status IN ('submitted', 'under_review', 'reviewed', 'resubmitted') AND NOT COALESCE(v_allow_edit, false) THEN
            RAISE EXCEPTION 'Submitted or reviewed reports cannot be edited unless a correction is requested.';
        END IF;
    END IF;

    -- Record version snapshot whenever a non-draft report is modified
    IF OLD.status <> 'draft' THEN
        SELECT COALESCE(MAX(version_number), 0) + 1
        INTO v_next_ver
        FROM public.report_versions
        WHERE report_id = OLD.id;

        INSERT INTO public.report_versions (company_id, report_id, version_number, previous_data, changed_by)
        VALUES (OLD.company_id, OLD.id, v_next_ver, to_jsonb(OLD), v_actor_id);
    END IF;

    IF OLD.status = 'draft' AND NEW.status IN ('submitted', 'resubmitted') AND NEW.submitted_at IS NULL THEN
        NEW.submitted_at := now();
    END IF;

    IF NEW.status = 'reviewed' AND OLD.status <> 'reviewed' THEN
        NEW.reviewed_at := now();
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_snapshot_report_version
    BEFORE UPDATE ON public.reports
    FOR EACH ROW EXECUTE FUNCTION public.snapshot_report_version();

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- ============================================================================
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

-- COMPANIES
CREATE POLICY companies_select ON public.companies FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR id = public.get_my_company_id()
);

CREATE POLICY companies_update ON public.companies FOR UPDATE TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(id)
)
WITH CHECK (
    public.is_super_admin()
    OR public.is_company_admin(id)
);

-- DEPARTMENTS
CREATE POLICY departments_select ON public.departments FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR company_id = public.get_my_company_id()
);

CREATE POLICY departments_manage ON public.departments FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
)
WITH CHECK (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
);

-- PROFILES
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR auth_user_id = auth.uid()
    OR (public.is_company_admin(company_id))
);

CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated
USING (
    public.is_super_admin()
    OR auth_user_id = auth.uid()
    OR (public.is_company_admin(company_id) AND role = 'employee')
)
WITH CHECK (
    public.is_super_admin()
    OR auth_user_id = auth.uid()
    OR (public.is_company_admin(company_id) AND role = 'employee')
);

-- COMPANY ADMINS
CREATE POLICY company_admins_select ON public.company_admins FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
);

-- REPORT TEMPLATES
CREATE POLICY report_templates_select ON public.report_templates FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR company_id IS NULL
    OR company_id = public.get_my_company_id()
);

CREATE POLICY report_templates_manage ON public.report_templates FOR ALL TO authenticated
USING (
    public.is_super_admin()
    OR (company_id IS NOT NULL AND public.is_company_admin(company_id))
)
WITH CHECK (
    public.is_super_admin()
    OR (company_id IS NOT NULL AND public.is_company_admin(company_id))
);

-- REPORTS
CREATE POLICY reports_select ON public.reports FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
    OR (employee_id = public.get_my_profile_id() AND company_id = public.get_my_company_id())
);

CREATE POLICY reports_insert ON public.reports FOR INSERT TO authenticated
WITH CHECK (
    employee_id = public.get_my_profile_id()
    AND company_id = public.get_my_company_id()
    AND public.is_active_company_member(company_id)
);

CREATE POLICY reports_update ON public.reports FOR UPDATE TO authenticated
USING (
    public.is_company_admin(company_id)
    OR (employee_id = public.get_my_profile_id() AND company_id = public.get_my_company_id() AND public.is_active_company_member(company_id))
)
WITH CHECK (
    public.is_company_admin(company_id)
    OR (employee_id = public.get_my_profile_id() AND company_id = public.get_my_company_id() AND public.is_active_company_member(company_id))
);

CREATE POLICY reports_delete ON public.reports FOR DELETE TO authenticated
USING (
    employee_id = public.get_my_profile_id()
    AND company_id = public.get_my_company_id()
    AND status = 'draft'
);

-- REPORT IMAGES
CREATE POLICY report_images_select ON public.report_images FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
    OR EXISTS (
        SELECT 1 FROM public.reports r
        WHERE r.id = report_images.report_id
          AND r.employee_id = public.get_my_profile_id()
    )
);

CREATE POLICY report_images_insert ON public.report_images FOR INSERT TO authenticated
WITH CHECK (
    company_id = public.get_my_company_id()
    AND EXISTS (
        SELECT 1 FROM public.reports r
        WHERE r.id = report_images.report_id
          AND r.employee_id = public.get_my_profile_id()
          AND r.company_id = public.get_my_company_id()
    )
);

CREATE POLICY report_images_delete ON public.report_images FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.reports r
        WHERE r.id = report_images.report_id
          AND r.employee_id = public.get_my_profile_id()
          AND r.status IN ('draft', 'correction_requested')
    )
);

-- REPORT REVIEWS
CREATE POLICY report_reviews_select ON public.report_reviews FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
    OR EXISTS (
        SELECT 1 FROM public.reports r
        WHERE r.id = report_reviews.report_id
          AND r.employee_id = public.get_my_profile_id()
    )
);

CREATE POLICY report_reviews_insert ON public.report_reviews FOR INSERT TO authenticated
WITH CHECK (
    public.is_company_admin(company_id)
    AND admin_id = public.get_my_profile_id()
);

-- REPORT VERSIONS
CREATE POLICY report_versions_select ON public.report_versions FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
    OR EXISTS (
        SELECT 1 FROM public.reports r
        WHERE r.id = report_versions.report_id
          AND r.employee_id = public.get_my_profile_id()
    )
);

-- NOTIFICATIONS
CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR user_id = public.get_my_profile_id()
);

CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated
USING (user_id = public.get_my_profile_id())
WITH CHECK (user_id = public.get_my_profile_id());

-- SUBSCRIPTION PLANS & SUBSCRIPTIONS
CREATE POLICY subscription_plans_select ON public.subscription_plans FOR SELECT TO authenticated
USING (true);

CREATE POLICY subscription_plans_manage ON public.subscription_plans FOR ALL TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR company_id = public.get_my_company_id()
);

CREATE POLICY subscriptions_manage ON public.subscriptions FOR ALL TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- AUDIT LOGS
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
);

CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO authenticated
WITH CHECK (
    user_id = public.get_my_profile_id()
    AND (company_id IS NULL OR company_id = public.get_my_company_id())
);

-- PLATFORM SETTINGS
CREATE POLICY platform_settings_select ON public.platform_settings FOR SELECT TO authenticated
USING (public.is_super_admin());

CREATE POLICY platform_settings_manage ON public.platform_settings FOR ALL TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- USER DEVICES
CREATE POLICY user_devices_manage ON public.user_devices FOR ALL TO authenticated
USING (user_id = public.get_my_profile_id())
WITH CHECK (user_id = public.get_my_profile_id());

-- EMPLOYEE LEAVES & COMPANY HOLIDAYS
CREATE POLICY employee_leaves_select ON public.employee_leaves FOR SELECT TO authenticated
USING (
    public.is_company_admin(company_id)
    OR employee_id = public.get_my_profile_id()
);

CREATE POLICY employee_leaves_insert ON public.employee_leaves FOR INSERT TO authenticated
WITH CHECK (
    company_id = public.get_my_company_id()
    AND (employee_id = public.get_my_profile_id() OR public.is_company_admin(company_id))
);

CREATE POLICY employee_leaves_manage ON public.employee_leaves FOR UPDATE TO authenticated
USING (public.is_company_admin(company_id))
WITH CHECK (public.is_company_admin(company_id));

CREATE POLICY company_holidays_select ON public.company_holidays FOR SELECT TO authenticated
USING (company_id = public.get_my_company_id() OR public.is_super_admin());

CREATE POLICY company_holidays_manage ON public.company_holidays FOR ALL TO authenticated
USING (public.is_company_admin(company_id))
WITH CHECK (public.is_company_admin(company_id));

-- LOGIN HISTORY
CREATE POLICY login_history_select ON public.login_history FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
    OR user_id = public.get_my_profile_id()
);

CREATE POLICY login_history_insert ON public.login_history FOR INSERT TO authenticated
WITH CHECK (user_id = public.get_my_profile_id());

-- SUPPORT REQUESTS
CREATE POLICY support_requests_select ON public.support_requests FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR user_id = public.get_my_profile_id()
    OR public.is_company_admin(company_id)
);

CREATE POLICY support_requests_insert ON public.support_requests FOR INSERT TO authenticated
WITH CHECK (user_id = public.get_my_profile_id());

CREATE POLICY support_requests_update ON public.support_requests FOR UPDATE TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- ============================================================================
-- PRIVATE STORAGE BUCKETS & OBJECT POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('report-images', 'report-images', false, 10485760, ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']),
    ('company-logos', 'company-logos', false, 5242880, ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- Object path convention: <company_id>/<report_id>/<filename>
CREATE POLICY report_images_bucket_select ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'report-images'
    AND (
        public.is_super_admin()
        OR (storage.foldername(name))[1] = public.get_my_company_id()::TEXT
    )
);

CREATE POLICY report_images_bucket_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'report-images'
    AND (storage.foldername(name))[1] = public.get_my_company_id()::TEXT
    AND public.is_active_company_member(public.get_my_company_id())
);

CREATE POLICY report_images_bucket_delete ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'report-images'
    AND (storage.foldername(name))[1] = public.get_my_company_id()::TEXT
);

-- Company logos path convention: <company_id>/<filename>
CREATE POLICY company_logos_bucket_select ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'company-logos'
    AND (
        public.is_super_admin()
        OR (storage.foldername(name))[1] = public.get_my_company_id()::TEXT
    )
);

CREATE POLICY company_logos_bucket_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'company-logos'
    AND public.is_company_admin(((storage.foldername(name))[1])::UUID)
);
