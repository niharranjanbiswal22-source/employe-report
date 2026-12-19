# Supabase Backend Setup Guide — EMPLOYE REPORT

## 1. Create Supabase Project
1. Sign in to [Supabase](https://supabase.com) and create a new PostgreSQL project.
2. Note your Project Ref, Project URL, `anon` key, and `service_role` key.

## 2. Apply Migrations and Seed Data
From the repository root:
```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```
Then run `supabase/seed.sql` in the Supabase SQL Editor (or `psql`) to populate:
- Subscription plans (`FREE_TRIAL`, `BASIC`, `BUSINESS`, `ENTERPRISE`)
- Default platform settings
- Starter report templates (Sales Executive, Field Representative, Marketing Employee, Office Employee, Customer Visit)

## 3. Configure Auth Redirect URLs
In **Authentication → URL Configuration**:
- **Site URL**: `employereport://auth/callback`
- **Additional Redirect URLs**:
  - `employereport://auth/reset-password`
  - `http://localhost:5173/`
  - `https://YOUR_SUPER_ADMIN_DOMAIN/`

Enable **Confirm email** under **Authentication → Providers → Email**.

## 4. Deploy Edge Functions & Secrets
```bash
npx supabase secrets set BOOTSTRAP_SECRET="your-strong-random-secret" CRON_SECRET="your-cron-secret"
npx supabase functions deploy bootstrap-super-admin --no-verify-jwt
npx supabase functions deploy company-register --no-verify-jwt
npx supabase functions deploy employee-register --no-verify-jwt
npx supabase functions deploy admin-actions
npx supabase functions deploy send-notification
npx supabase functions deploy daily-reminder --no-verify-jwt
```

## 5. Bootstrap the First App Owner (Super Admin)
Super Admin accounts cannot be created via public registration. Invoke `bootstrap-super-admin` once:
```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/functions/v1/bootstrap-super-admin" \
  -H "Content-Type: application/json" \
  -H "x-bootstrap-secret: your-strong-random-secret" \
  -d '{"email":"owner@employereport.com","password":"StrongOwnerPassword!123","full_name":"App Owner"}'
```

## 6. Schedule Daily Reminders (pg_cron / Supabase Cron)
Configure a daily cron trigger (e.g. `0 19 * * *` or company timezone schedule) calling `daily-reminder` with header `x-cron-secret: your-cron-secret`.

## 7. Onboard First Company (Strongmate Chemicals Pvt. Ltd.)
Open the mobile app → **Register a New Company** → submit Strongmate Chemicals Pvt. Ltd. details → verify admin email → sign in to the Super Admin Web Dashboard → approve Strongmate Chemicals (automatically generates unique code `SMC001`).
