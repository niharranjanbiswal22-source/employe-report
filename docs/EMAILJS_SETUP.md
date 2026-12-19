# EmailJS OTP Integration Guide — EMPLOYE REPORT

EMPLOYE REPORT supports **6-digit Email OTP Login** and **6-digit Email OTP Forgot Password Reset** powered by [EmailJS](https://www.emailjs.com/) + server-side PostgreSQL hash verification (`supabase/functions/otp-auth`).

## 1. Create Your EmailJS Template
1. Sign up at [https://www.emailjs.com/](https://www.emailjs.com/) and connect an Email Service (Gmail, Outlook, SMTP, etc.). Copy the **Service ID** (e.g. `service_xxxxxx`).
2. Create a new Email Template and copy the **Template ID** (e.g. `template_xxxxxx`).
3. Set the template **To Email** field to `{{to_email}}`.
4. Use these template variables in the body/subject:
   - Subject: `{{app_name}} — Your {{purpose}} OTP: {{otp_code}}`
   - Body:
     ```text
     Hello {{to_name}},

     Your 6-digit {{purpose}} verification code for {{app_name}} is:

     {{otp_code}}

     This code expires in {{expires_minutes}} minutes. Do not share it with anyone.
     ```
5. Copy your **Public Key** (from Account → General) and optionally your **Private Key** (from Account → Security if strict server-side API access is enabled).

## 2. Configure Secrets in Supabase (Recommended)
Deploy `otp-auth` and set secrets:
```bash
npx supabase secrets set \
  EMAILJS_SERVICE_ID="service_xxxxxx" \
  EMAILJS_TEMPLATE_ID="template_xxxxxx" \
  EMAILJS_PUBLIC_KEY="your_public_key" \
  EMAILJS_PRIVATE_KEY="your_private_key_optional"
npx supabase functions deploy otp-auth --no-verify-jwt
```
Alternatively, the App Owner can save `service_id`, `template_id`, and `public_key` under **Super Admin Web Dashboard → Platform Settings → EmailJS OTP Configuration**.
