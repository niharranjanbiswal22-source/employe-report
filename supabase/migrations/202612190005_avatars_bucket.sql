-- EMPLOYE REPORT: Private Avatars Bucket for Employee & Admin Profile Photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'avatars',
    'avatars',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Path convention: <company_id>/<profile_id>/<filename>
CREATE POLICY avatars_bucket_select ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'avatars'
    AND (
        public.is_super_admin()
        OR (storage.foldername(name))[1] = public.get_my_company_id()::TEXT
    )
);

CREATE POLICY avatars_bucket_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = public.get_my_company_id()::TEXT
    AND (storage.foldername(name))[2] = public.get_my_profile_id()::TEXT
);

CREATE POLICY avatars_bucket_update ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = public.get_my_company_id()::TEXT
    AND (storage.foldername(name))[2] = public.get_my_profile_id()::TEXT
);
