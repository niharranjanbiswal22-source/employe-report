-- EMPLOYE REPORT: Company Social Media Links + Strongmate Chemicals Pvt. Ltd. Full Name & 1-Year Free Plan

ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS instagram_url TEXT,
    ADD COLUMN IF NOT EXISTS facebook_url TEXT,
    ADD COLUMN IF NOT EXISTS linkedin_url TEXT;

-- 1. Rename Strongmate to its official full legal name & ensure official website is set
UPDATE public.companies
SET company_name = 'Strongmate Chemicals Pvt. Ltd.',
    website = COALESCE(NULLIF(trim(website), ''), 'https://strongmatechemicals.com/'),
    updated_at = now()
WHERE company_code = 'SMC001'
   OR company_name ILIKE '%strongmate%';

-- 2. Grant Strongmate Chemicals Pvt. Ltd. 1 full year free active subscription (new companies keep standard flow)
DO $$
DECLARE
    v_company_id UUID;
    v_sub_id UUID;
BEGIN
    SELECT id INTO v_company_id
    FROM public.companies
    WHERE company_code = 'SMC001'
       OR company_name ILIKE '%strongmate%'
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_company_id IS NOT NULL THEN
        SELECT id INTO v_sub_id
        FROM public.subscriptions
        WHERE company_id = v_company_id
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_sub_id IS NOT NULL THEN
            UPDATE public.subscriptions
            SET plan_name = 'BUSINESS',
                status = 'active',
                start_date = CURRENT_DATE,
                end_date = (CURRENT_DATE + INTERVAL '1 year')::date,
                employee_limit = GREATEST(employee_limit, 100),
                storage_limit_mb = GREATEST(storage_limit_mb, 10240),
                updated_at = now()
            WHERE id = v_sub_id;
        ELSE
            INSERT INTO public.subscriptions (
                company_id,
                plan_name,
                status,
                start_date,
                end_date,
                employee_limit,
                storage_limit_mb
            ) VALUES (
                v_company_id,
                'BUSINESS',
                'active',
                CURRENT_DATE,
                (CURRENT_DATE + INTERVAL '1 year')::date,
                100,
                10240
            );
        END IF;
    END IF;
END $$;
