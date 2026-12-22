-- EMPLOYE REPORT: Add YouTube URL and flexible Other Links (JSONB) to companies
-- Strictly isolated per company via existing companies_select / companies_update RLS policies.

ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS youtube_url TEXT,
    ADD COLUMN IF NOT EXISTS other_links JSONB NOT NULL DEFAULT '[]'::jsonb;
