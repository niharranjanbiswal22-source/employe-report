# Environment Variables — EMPLOYE REPORT

## 1. Mobile App (`apps/mobile/.env`)
Copy `apps/mobile/.env.example` to `apps/mobile/.env`:

| Variable | Required | Description |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL (`https://<project-ref>.supabase.co`). |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase public `anon` key. Never place `SERVICE_ROLE_KEY` in the mobile app. |
| `EXPO_PUBLIC_APP_ENV` | Optional | `development`, `staging`, or `production`. |

## 2. Super Admin Web Dashboard (`apps/admin-web/.env`)
Copy `apps/admin-web/.env.example` to `apps/admin-web/.env`:

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Your Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Yes | Supabase public `anon` key. |

## 3. Supabase Edge Functions Secrets (Server-Side Only)
Configure these in Supabase Dashboard → Edge Functions → Secrets or via `supabase secrets set`:

| Secret | Required | Description |
| --- | --- | --- |
| `SUPABASE_URL` | Auto-injected | Supabase API URL. |
| `SUPABASE_ANON_KEY` | Auto-injected | Supabase anon key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Auto-injected | Service role key (server-side only). |
| `BOOTSTRAP_SECRET` | Yes | One-time secret header (`x-bootstrap-secret`) used to create the first Super Admin via `bootstrap-super-admin`. |
| `CRON_SECRET` | Yes | Secret header (`x-cron-secret`) protecting the scheduled `daily-reminder` job. |
