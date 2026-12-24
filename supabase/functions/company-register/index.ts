import {
  corsHeaders,
  getAnonClient,
  getServiceClient,
  jsonResponse,
  sanitizeText,
  sendNotification,
  writeAuditLog,
} from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const serviceClient = getServiceClient();
  const anonClient = getAnonClient();

  try {
    const body = await req.json();

    const companyName = sanitizeText(body.companyName, 150);
    const companyEmail = sanitizeText(body.companyEmail, 255).toLowerCase();
    const companyPhone = sanitizeText(body.companyPhone, 30);
    const address = sanitizeText(body.address, 300);
    const city = sanitizeText(body.city, 100);
    const state = sanitizeText(body.state, 100);
    const country = sanitizeText(body.country, 100) || 'India';
    const website = sanitizeText(body.website, 255) || null;

    const adminFullName = sanitizeText(body.adminFullName, 120);
    const adminEmail = sanitizeText(body.adminEmail, 255).toLowerCase();
    const adminPhone = sanitizeText(body.adminPhone, 30);
    const password = typeof body.password === 'string' ? body.password : '';
    const acceptTerms = Boolean(body.acceptTerms);
    const logoBase64 = typeof body.logoBase64 === 'string' ? body.logoBase64 : null;
    const logoMimeType = sanitizeText(body.logoMimeType, 50) || 'image/png';
    const redirectTo = sanitizeText(body.redirectTo, 255) || 'employereport://auth/callback';

    if (!companyName || !companyEmail || !companyPhone || !address || !city || !state || !country) {
      return jsonResponse({ error: 'All required company details must be provided.' }, 400);
    }
    if (!adminFullName || !adminEmail || !adminPhone) {
      return jsonResponse({ error: 'Company Admin details are required.' }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: 'Password must be at least 8 characters.' }, 400);
    }
    if (!acceptTerms) {
      return jsonResponse({ error: 'You must accept the Terms and Conditions.' }, 400);
    }

    // Check duplicate company email or admin email early (case-insensitive)
    const { data: existingCompany } = await serviceClient
      .from('companies')
      .select('id')
      .ilike('company_email', companyEmail)
      .maybeSingle();

    if (existingCompany) {
      return jsonResponse({ error: `A company with email "${companyEmail}" is already registered.` }, 409);
    }

    const { data: existingProfile } = await serviceClient
      .from('profiles')
      .select('id')
      .ilike('email', adminEmail)
      .maybeSingle();

    if (existingProfile) {
      return jsonResponse(
        { error: `An account with admin email "${adminEmail}" already exists. Try logging in or use Forgot Password.` },
        409
      );
    }

    // 1. Sign up via anonClient so Supabase Auth sends the email verification link
    const { data: signUpData, error: signUpErr } = await anonClient.auth.signUp({
      email: adminEmail,
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: { full_name: adminFullName },
      },
    });

    if (signUpErr || !signUpData.user) {
      const rawMsg = signUpErr?.message ?? 'Failed to register admin authentication account.';
      const lower = rawMsg.toLowerCase();
      if (lower.includes('rate limit')) {
        return jsonResponse(
          { error: 'Email verification rate limit reached. Please wait a few minutes and try again.' },
          429
        );
      }
      if (lower.includes('already registered') || lower.includes('already exists')) {
        return jsonResponse(
          { error: `An account with admin email "${adminEmail}" already exists. Try logging in or use Forgot Password.` },
          409
        );
      }
      return jsonResponse({ error: rawMsg }, 400);
    }

    const createdAuthUserId = signUpData.user.id;

    // 2. Create company in PENDING state (company_code assigned upon Super Admin approval)
    const { data: company, error: companyErr } = await serviceClient
      .from('companies')
      .insert({
        company_name: companyName,
        company_email: companyEmail,
        company_phone: companyPhone,
        address,
        city,
        state,
        country,
        website,
        status: 'pending',
      })
      .select()
      .single();

    if (companyErr || !company) {
      await serviceClient.auth.admin.deleteUser(createdAuthUserId);
      return jsonResponse({ error: companyErr?.message ?? 'Failed to create company record.' }, 400);
    }

    // Optional logo upload to private company-logos bucket
    if (logoBase64) {
      try {
        const cleanedBase64 = logoBase64.replace(/^data:[^;]+;base64,/, '');
        const binary = Uint8Array.from(atob(cleanedBase64), (c) => c.charCodeAt(0));
        const lowerMime = logoMimeType.toLowerCase();
        const ext =
          lowerMime.includes('jpeg') || lowerMime.includes('jpg')
            ? 'jpg'
            : lowerMime.includes('webp')
            ? 'webp'
            : lowerMime.includes('gif')
            ? 'gif'
            : lowerMime.includes('avif')
            ? 'avif'
            : 'png';
        const logoPath = `${company.id}/logo.${ext}`;
        const { error: uploadErr } = await serviceClient.storage
          .from('company-logos')
          .upload(logoPath, binary, { contentType: logoMimeType, upsert: true });

        if (!uploadErr) {
          await serviceClient.from('companies').update({ logo_url: logoPath }).eq('id', company.id);
        } else {
          console.error('Optional logo upload failed:', uploadErr);
        }
      } catch (e) {
        console.error('Optional logo upload failed:', e);
      }
    }

    // 3. Create first Company Admin profile (status: pending_approval until App Owner approves)
    const { data: adminEmpId } = await serviceClient.rpc('generate_employee_id', {
      p_company_id: company.id,
    });

    const { data: profile, error: profErr } = await serviceClient
      .from('profiles')
      .insert({
        auth_user_id: createdAuthUserId,
        company_id: company.id,
        full_name: adminFullName,
        email: adminEmail,
        phone: adminPhone,
        employee_id: adminEmpId ?? 'EMP001',
        role: 'company_admin',
        designation: 'Company Administrator',
        status: 'pending_approval',
        email_verified: false,
      })
      .select()
      .single();

    if (profErr || !profile) {
      await serviceClient.from('companies').delete().eq('id', company.id);
      await serviceClient.auth.admin.deleteUser(createdAuthUserId);
      return jsonResponse({ error: profErr?.message ?? 'Failed to create Company Admin profile.' }, 400);
    }

    // 4. Link company_admins, seed default departments, and create FREE_TRIAL subscription
    await serviceClient.from('company_admins').insert({
      company_id: company.id,
      user_id: profile.id,
    });

    await serviceClient.from('departments').insert([
      { company_id: company.id, department_name: 'Sales', description: 'Sales & Dealer Relations' },
      { company_id: company.id, department_name: 'Field Operations', description: 'Field Representatives & Site Visits' },
      { company_id: company.id, department_name: 'Marketing', description: 'Marketing & Business Development' },
      { company_id: company.id, department_name: 'Office & Administration', description: 'Back Office & Dispatch' },
    ]);

    const { data: trialPlan } = await serviceClient
      .from('subscription_plans')
      .select('*')
      .eq('plan_code', 'FREE_TRIAL')
      .maybeSingle();

    const trialDays = trialPlan?.trial_days ?? 14;
    const endDate = new Date(Date.now() + trialDays * 86400000).toISOString().slice(0, 10);

    await serviceClient.from('subscriptions').insert({
      company_id: company.id,
      plan_name: 'FREE_TRIAL',
      status: 'trial',
      start_date: new Date().toISOString().slice(0, 10),
      end_date: endDate,
      employee_limit: trialPlan?.employee_limit ?? 10,
      storage_limit_mb: trialPlan?.storage_limit_mb ?? 512,
    });

    // 5. Notify all App Owners (Super Admins)
    const { data: superAdmins } = await serviceClient
      .from('profiles')
      .select('id')
      .eq('role', 'super_admin')
      .eq('status', 'active');

    if (superAdmins && superAdmins.length > 0) {
      await sendNotification(serviceClient, {
        company_id: company.id,
        user_ids: superAdmins.map((sa) => sa.id),
        title: 'New Company Registration',
        message: `${companyName} (${city}, ${country}) has registered and is awaiting approval.`,
        type: 'COMPANY_REGISTRATION_PENDING',
        metadata: { company_id: company.id, company_name: companyName },
      });
    }

    await writeAuditLog(serviceClient, {
      company_id: company.id,
      user_id: profile.id,
      action: 'COMPANY_REGISTERED',
      entity_type: 'company',
      entity_id: company.id,
      details: { company_name: companyName, admin_email: adminEmail },
    });

    return jsonResponse({
      success: true,
      message: 'Company registered successfully. Please verify your email and wait for App Owner approval.',
      company_id: company.id,
      status: 'pending',
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Registration failed' }, 500);
  }
});
