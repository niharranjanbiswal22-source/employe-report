import {
  corsHeaders,
  getServiceClient,
  jsonResponse,
  sanitizeText,
  writeAuditLog,
} from '../_shared/supabase.ts';

async function sha256Hex(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSixDigitOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

async function resolveEmailJsConfig(serviceClient: ReturnType<typeof getServiceClient>) {
  let serviceId = Deno.env.get('EMAILJS_SERVICE_ID') || '';
  let templateId = Deno.env.get('EMAILJS_TEMPLATE_ID') || '';
  let publicKey = Deno.env.get('EMAILJS_PUBLIC_KEY') || '';
  const privateKey = Deno.env.get('EMAILJS_PRIVATE_KEY') || '';

  if (!serviceId || !templateId || !publicKey) {
    const { data: setting } = await serviceClient
      .from('platform_settings')
      .select('setting_value')
      .eq('setting_key', 'emailjs_config')
      .maybeSingle();

    const cfg = (setting?.setting_value ?? {}) as Record<string, string>;
    serviceId = serviceId || cfg.service_id || '';
    templateId = templateId || cfg.template_id || '';
    publicKey = publicKey || cfg.public_key || '';
  }

  return { serviceId, templateId, publicKey, privateKey };
}

async function sendViaEmailJs(params: {
  serviceId: string;
  templateId: string;
  publicKey: string;
  privateKey?: string;
  toEmail: string;
  toName: string;
  otpCode: string;
  purpose: 'login' | 'forgot_password';
}) {
  const payload: Record<string, unknown> = {
    service_id: params.serviceId,
    template_id: params.templateId,
    user_id: params.publicKey,
    template_params: {
      to_email: params.toEmail,
      to_name: params.toName,
      otp_code: params.otpCode,
      purpose: params.purpose === 'login' ? 'Sign-In Verification' : 'Password Reset',
      app_name: 'EMPLOYE REPORT',
      expires_minutes: '10',
    },
  };

  if (params.privateKey) {
    payload.accessToken = params.privateKey;
  }

  const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`EmailJS delivery error (${res.status}): ${text}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const serviceClient = getServiceClient();
  const pepper = Deno.env.get('OTP_SECRET') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'otp-salt';

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 60);
    const email = sanitizeText(body.email, 255).toLowerCase();

    if (!email || !email.includes('@')) {
      return jsonResponse({ error: 'Valid email address is required.' }, 400);
    }

    // =========================================================================
    // 1. SEND OTP VIA EMAILJS
    // =========================================================================
    if (action === 'send_otp') {
      const purpose = body.purpose === 'forgot_password' ? 'forgot_password' : 'login';

      // Rate limit: 45 seconds cooldown per email + purpose
      const { data: latest } = await serviceClient
        .from('email_otps')
        .select('created_at')
        .eq('email', email)
        .eq('purpose', purpose)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latest && Date.now() - new Date(latest.created_at).getTime() < 45000) {
        return jsonResponse({ error: 'Please wait 45 seconds before requesting another OTP.' }, 429);
      }

      const { data: profile } = await serviceClient
        .from('profiles')
        .select('id, full_name, role, status, email_verified, companies(status)')
        .eq('email', email)
        .maybeSingle();

      if (purpose === 'login') {
        if (!profile) {
          return jsonResponse({ error: 'No registered account found for this email.' }, 404);
        }
        if (['blocked', 'rejected', 'deactivated'].includes(profile.status)) {
          return jsonResponse({ error: `Account is ${profile.status}. Access denied.` }, 403);
        }
        if (profile.status === 'pending_approval' || profile.companies?.status === 'pending') {
          return jsonResponse({ error: 'Account is still pending approval.' }, 403);
        }
        if (profile.role !== 'super_admin' && profile.companies?.status !== 'active') {
          return jsonResponse({ error: 'Company workspace is not active.' }, 403);
        }
      } else {
        // Forgot password: never leak whether email exists when absent
        if (!profile) {
          return jsonResponse({
            success: true,
            message: 'If this email is registered, a 6-digit OTP has been sent.',
          });
        }
      }

      const emailJsCfg = await resolveEmailJsConfig(serviceClient);
      if (!emailJsCfg.serviceId || !emailJsCfg.templateId || !emailJsCfg.publicKey) {
        return jsonResponse(
          {
            error:
              'EmailJS is not configured yet. Set EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, and EMAILJS_PUBLIC_KEY in Supabase secrets or Super Admin Platform Settings.',
          },
          503
        );
      }

      const otpCode = generateSixDigitOtp();
      const codeHash = await sha256Hex(`${email}:${purpose}:${otpCode}:${pepper}`);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      await serviceClient.from('email_otps').insert({
        email,
        purpose,
        code_hash: codeHash,
        expires_at: expiresAt,
      });

      await sendViaEmailJs({
        ...emailJsCfg,
        toEmail: email,
        toName: profile?.full_name ?? 'User',
        otpCode,
        purpose,
      });

      return jsonResponse({
        success: true,
        message:
          purpose === 'forgot_password'
            ? 'If this email is registered, a 6-digit OTP has been sent.'
            : 'A 6-digit login OTP has been sent to your email via EmailJS.',
      });
    }

    // =========================================================================
    // 2. VERIFY OTP FOR LOGIN (Mints real Supabase Auth session via verifyOtp)
    // =========================================================================
    if (action === 'verify_otp_login' || action === 'verify_otp_reset_password') {
      const otp = sanitizeText(body.otp, 10);
      const purpose = action === 'verify_otp_login' ? 'login' : 'forgot_password';

      if (!/^\d{6}$/.test(otp)) {
        return jsonResponse({ error: 'Enter a valid 6-digit OTP code.' }, 400);
      }

      const { data: otpRecord } = await serviceClient
        .from('email_otps')
        .select('*')
        .eq('email', email)
        .eq('purpose', purpose)
        .is('consumed_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRecord) {
        return jsonResponse({ error: 'No active OTP found. Request a new code.' }, 400);
      }
      if (new Date(otpRecord.expires_at).getTime() < Date.now()) {
        return jsonResponse({ error: 'OTP has expired. Request a new code.' }, 400);
      }
      if (otpRecord.attempts >= otpRecord.max_attempts) {
        return jsonResponse({ error: 'Too many invalid attempts. Request a new OTP.' }, 429);
      }

      const candidateHash = await sha256Hex(`${email}:${purpose}:${otp}:${pepper}`);
      if (candidateHash !== otpRecord.code_hash) {
        await serviceClient
          .from('email_otps')
          .update({ attempts: otpRecord.attempts + 1 })
          .eq('id', otpRecord.id);
        return jsonResponse({ error: 'Invalid OTP code.' }, 400);
      }

      await serviceClient
        .from('email_otps')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', otpRecord.id);

      const { data: profile } = await serviceClient
        .from('profiles')
        .select('id, auth_user_id, company_id, role, status, companies(status)')
        .eq('email', email)
        .single();

      if (!profile) {
        return jsonResponse({ error: 'Profile not found.' }, 404);
      }

      if (action === 'verify_otp_login') {
        if (['blocked', 'rejected', 'deactivated', 'pending_approval'].includes(profile.status)) {
          return jsonResponse({ error: `Account status is ${profile.status}.` }, 403);
        }
        if (profile.role !== 'super_admin' && profile.companies?.status !== 'active') {
          return jsonResponse({ error: 'Company workspace is not active.' }, 403);
        }

        const { data: linkData, error: linkErr } = await serviceClient.auth.admin.generateLink({
          type: 'magiclink',
          email,
        });

        if (linkErr || !linkData?.properties?.hashed_token) {
          return jsonResponse({ error: linkErr?.message ?? 'Unable to create OTP session.' }, 500);
        }

        await writeAuditLog(serviceClient, {
          company_id: profile.company_id,
          user_id: profile.id,
          action: 'OTP_LOGIN_VERIFIED',
          entity_type: 'profile',
          entity_id: profile.id,
          details: { provider: 'emailjs' },
        });

        return jsonResponse({
          success: true,
          email,
          token_hash: linkData.properties.hashed_token,
        });
      }

      // verify_otp_reset_password
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const minLen = profile.role === 'super_admin' ? 10 : 8;
      if (newPassword.length < minLen) {
        return jsonResponse({ error: `Password must be at least ${minLen} characters.` }, 400);
      }

      const { error: updErr } = await serviceClient.auth.admin.updateUserById(
        profile.auth_user_id,
        { password: newPassword }
      );
      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400);
      }

      await writeAuditLog(serviceClient, {
        company_id: profile.company_id,
        user_id: profile.id,
        action: 'OTP_PASSWORD_RESET',
        entity_type: 'profile',
        entity_id: profile.id,
        details: { provider: 'emailjs' },
      });

      return jsonResponse({
        success: true,
        message: 'Password has been reset successfully. You can now log in.',
      });
    }

    return jsonResponse({ error: 'Unsupported OTP action' }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'OTP service error' }, 500);
  }
});
