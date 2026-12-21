# Deployment & Store Build Guide — EMPLOYE REPORT

## 1. Mobile App (Google Play Store, Indus App Store, Apple App Store / TestFlight)

### Prerequisites
1. Install Expo EAS CLI: `npm install -g eas-cli`
2. Log in to Expo: `eas login`
3. Verify `apps/mobile/.env` has production `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
4. Link EAS project ID inside `apps/mobile` (one-time):
   ```bash
   cd apps/mobile
   eas init
   ```

### Android APK (Direct Testing & Indus App Store APK option)
```bash
cd apps/mobile
eas build --platform android --profile preview-apk
```
Download the signed `.apk` from the EAS build URL to test on Android devices or upload where `.apk` is accepted.

### Android AAB (Google Play Store & Indus App Store)
```bash
cd apps/mobile
eas build --platform android --profile production
```
* **Google Play Store:** Upload the generated `.aab` (`com.employereport.app`) in Google Play Console (Internal Testing → Production), or run `eas submit --platform android`.
* **Indus App Store:** Upload the exact same production-signed `.aab` (or signed release `.apk`) in Indus App Store Developer Console (`indusappstore.com`) under package ID `com.employereport.app`.

### iOS TestFlight / Apple App Store (`.ipa`)
Requires an active Apple Developer Program membership; EAS handles cloud iOS signing without needing a Mac:
```bash
cd apps/mobile
eas build --platform ios --profile production
eas submit --platform ios
```

## 2. Super Admin Web Dashboard (`apps/admin-web`)
1. Configure `apps/admin-web/.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Build static production assets:
   ```bash
   npm run admin-web:build
   ```
3. Deploy `apps/admin-web/dist/` to Vercel, Netlify, or Cloudflare Pages over HTTPS.

## 3. Private Media Storage (Backblaze B2 — 10 GB Free)
Media uploads (`report-images`, `avatars`, `company-logos`) use the `r2-storage` Supabase Edge Function configured with `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` stored strictly in Supabase Edge Function Secrets (never in client code or Git).
