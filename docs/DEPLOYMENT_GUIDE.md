# Deployment & Build Guide — EMPLOYE REPORT

## 1. Mobile App (Android APK, Android AAB, iOS TestFlight / App Store)

### Prerequisites
1. Install Expo EAS CLI: `npm install -g eas-cli`
2. Log in to Expo: `eas login`
3. Configure `apps/mobile/.env` with production `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
4. Link EAS project ID inside `apps/mobile`:
   ```bash
   cd apps/mobile
   eas init
   ```

### Android APK (Internal Testing)
```bash
cd apps/mobile
eas build --platform android --profile preview-apk
```
Download the `.apk` from the EAS build URL and install on Android test devices.

### Android AAB (Google Play Store)
```bash
cd apps/mobile
eas build --platform android --profile production
```
Upload the resulting `.aab` to Google Play Console (Internal Testing → Production) or run `eas submit --platform android`.

### iOS TestFlight / App Store
Requires an Apple Developer account and macOS/EAS cloud signing:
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
3. Deploy `apps/admin-web/dist/` to Vercel, Netlify, Cloudflare Pages, or Firebase Hosting over HTTPS.
