# Test Report & Known Gaps — EMPLOYE REPORT

## 1. Automated Unit & Build Verification Executed in Workspace

| Target | Check | Result | Scope & Details |
| --- | --- | --- | --- |
| `apps/admin-web` | `tsc -b && vite build` | **Passed** | Built production bundle (`dist/index.html`, CSS/JS assets) in 7.40s with zero TypeScript errors. |
| `apps/admin-web` | `vitest run` (`src/__tests__/adminTypes.test.ts`) | **Passed (3/3)** | Verified role definitions (`super_admin`, `company_admin`, `employee`) and company/profile lifecycle status types. |
| `apps/mobile` | `tsc --noEmit` | **Passed** | Strict TypeScript compilation across all Expo Router screens with zero errors. |
| `apps/mobile` | `vitest run` (`src/__tests__/validationAndExports.test.ts`) | **Passed (11/11)** | Verified login/company/employee/report Zod schemas, duration math, password strength, image attachment validation, idempotency tokens, 6-digit OTP format validation, escaped A4 PDF HTML builder, and Excel export row mapping (using mocked RN/Expo modules). |

## 2. Live Supabase Integration & Security Verification Executed (`kpwaytdltyohzsrjbunn`)

| Check | Result | Observed Output |
| --- | --- | --- |
| Migrations (`0001`–`0004`) & `seed.sql` | **Passed** | All 4 migrations and seed data applied to `https://kpwaytdltyohzsrjbunn.supabase.co`. |
| RLS Security Audit (`rls_security_audit.sql`) | **Passed** | Verified RLS enabled on all 19 tables, private storage buckets (`report-images`, `company-logos`), and role check constraints. |
| Edge Functions Deployment | **Passed** | Deployed all 7 functions (`bootstrap-super-admin`, `company-register`, `employee-register`, `admin-actions`, `send-notification`, `daily-reminder`, `otp-auth`). |
| Super Admin Bootstrap & Auth | **Passed (200)** | Bootstrapped `owner@employereport.com` and verified JWT sign-in. |
| Company Registration & Approval | **Passed (200)** | Registered `Strongmate Chemicals Pvt. Ltd.`, approved via `admin-actions`, auto-generated unique code `SMC001`. |
| `verify_company_code('SMC001')` RPC | **Passed (200)** | Returned valid company + 4 default departments. |
| Employee Creation, Login & Report Submit | **Passed (200/201)** | Created `EMP002`, verified employee profile isolation (sees self only), submitted `RPT-20261219-00001`. |
| Cross-Role Privilege Isolation | **Passed (403)** | Employee rejected (`403`) on `email_otps` read and `admin-actions` (`approve_company`). |
| Compliance RPC | **Passed (200)** | Company Admin marked `RPT-20261219-00001` as `reviewed`; `calculate_company_compliance` returned compliance stats. |
| EmailJS Live OTP (`otp-auth`) | **Passed (200)** | Connected Gmail (`service_0q1p2lj`) + OTP template (`template_ug7zk45`); `POST /functions/v1/otp-auth` (`send_otp`) returned `200 {"success":true}`. |

## 3. Remaining External / Hardware Items
1. **Native Device Hardware & Store Builds**: Physical Android/iOS camera, GPS, push notifications, and EAS builds (`.apk`, `.aab`, TestFlight `.ipa`) require Expo EAS (`eas init` & `eas build`).
