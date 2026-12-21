-- EMPLOYE REPORT: Public Safe Company Lookup by Company Name (with optional code fallback)

CREATE OR REPLACE FUNCTION public.verify_company_lookup(p_query TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_q TEXT := trim(coalesce(p_query, ''));
    v_company RECORD;
    v_departments JSONB;
    v_matches JSONB;
    v_match_count INTEGER;
BEGIN
    IF length(v_q) < 2 THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'Enter at least 2 characters of your Company Name.');
    END IF;

    -- 1. Try exact case-insensitive Company Name or exact Company Code match
    SELECT id, company_name, company_code, status
    INTO v_company
    FROM public.companies
    WHERE lower(trim(company_name)) = lower(v_q)
       OR (company_code IS NOT NULL AND upper(trim(company_code)) = upper(v_q))
    ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END
    LIMIT 1;

    IF v_company IS NULL THEN
        -- 2. Try partial match on active companies
        SELECT
            COUNT(*)::INTEGER,
            COALESCE(
                jsonb_agg(
                    jsonb_build_object(
                        'company_id', id,
                        'company_name', company_name,
                        'company_code', company_code,
                        'city', city,
                        'state', state
                    ) ORDER BY company_name
                ),
                '[]'::jsonb
            )
        INTO v_match_count, v_matches
        FROM public.companies
        WHERE status = 'active'
          AND company_name ILIKE '%' || v_q || '%';

        IF v_match_count = 1 THEN
            SELECT id, company_name, company_code, status
            INTO v_company
            FROM public.companies
            WHERE status = 'active'
              AND company_name ILIKE '%' || v_q || '%'
            LIMIT 1;
        ELSIF v_match_count > 1 THEN
            RETURN jsonb_build_object(
                'valid', false,
                'multiple', true,
                'matches', v_matches,
                'reason', 'Multiple matching companies found. Tap your company below.'
            );
        ELSE
            -- Check if matching non-active company exists for accurate feedback
            SELECT id, company_name, company_code, status
            INTO v_company
            FROM public.companies
            WHERE company_name ILIKE '%' || v_q || '%'
            LIMIT 1;

            IF v_company IS NULL THEN
                RETURN jsonb_build_object('valid', false, 'reason', 'Company Name not found. Check spelling or register your company first.');
            END IF;
        END IF;
    END IF;

    IF v_company.status <> 'active' THEN
        RETURN jsonb_build_object('valid', false, 'reason', 'This company workspace is not currently active.');
    END IF;

    SELECT COALESCE(
        jsonb_agg(jsonb_build_object('id', id, 'department_name', department_name) ORDER BY department_name),
        '[]'::jsonb
    )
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

GRANT EXECUTE ON FUNCTION public.verify_company_lookup(TEXT) TO anon, authenticated;
