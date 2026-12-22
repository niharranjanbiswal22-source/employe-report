-- EMPLOYE REPORT: Allow AVIF and GIF image MIME types in private storage buckets

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
    'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime'
]
WHERE id = 'company-banners';

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
    'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'image/gif'
]
WHERE id IN ('company-logos', 'avatars', 'report-images');
