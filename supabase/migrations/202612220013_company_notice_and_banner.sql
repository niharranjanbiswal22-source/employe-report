-- EMPLOYE REPORT: Company Notice Board & Landscape Advertisement Banner (Image / Video)
-- Strictly isolated per company: only that company's Admin can update, only that company's employees can view.

ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS notice_title TEXT,
    ADD COLUMN IF NOT EXISTS notice_message TEXT,
    ADD COLUMN IF NOT EXISTS notice_updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS banner_media_path TEXT,
    ADD COLUMN IF NOT EXISTS banner_media_type TEXT CHECK (banner_media_type IN ('image', 'video'));

-- Private fallback storage bucket for company banners (images <= 5 MB, videos <= 20 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'company-banners',
    'company-banners',
    false,
    20971520,
    ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS company_banners_select ON storage.objects;
CREATE POLICY company_banners_select ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'company-banners'
    AND (
        public.is_super_admin()
        OR (storage.foldername(name))[1] = public.get_my_company_id()::text
    )
);

DROP POLICY IF EXISTS company_banners_insert ON storage.objects;
CREATE POLICY company_banners_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'company-banners'
    AND (
        public.is_super_admin()
        OR public.is_company_admin(((storage.foldername(name))[1])::uuid)
    )
);

DROP POLICY IF EXISTS company_banners_update ON storage.objects;
CREATE POLICY company_banners_update ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'company-banners'
    AND (
        public.is_super_admin()
        OR public.is_company_admin(((storage.foldername(name))[1])::uuid)
    )
);

DROP POLICY IF EXISTS company_banners_delete ON storage.objects;
CREATE POLICY company_banners_delete ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'company-banners'
    AND (
        public.is_super_admin()
        OR public.is_company_admin(((storage.foldername(name))[1])::uuid)
    )
);
