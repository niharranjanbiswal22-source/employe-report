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

    const companyCode = sanitizeText(body.companyCode, 30).toUpperCase();
    const companyName = sanitizeText(body.companyName, 160);
    const fullName = sanitizeText(body.fullName, 120);
    const email = sanitizeText(body.email, 255).toLowerCase();
    const phone = sanitizeText(body.phone, 30);
    const departmentId = sanitizeText(body.departmentId, 60) || null;
    const designation = sanitizeText(body.designation, 100);
    const requestedEmployeeId = sanitizeText(body.employeeId, 40).toUpperCase() || null;
    const password = typeof body.password === 'string' ? body.password : '';
    const acceptTerms = Boolean(body.acceptTerms);
    const redirectTo = sanitizeText(body.redirectTo, 255) || 'employereport://auth/callback';

    if ((!companyName && !companyCode) || !fullName || !email || !phone || !designation) {
      return jsonResponse({ error: 'All required employee fields must be filled.' }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: 'Password must be at least 8 characters.' }, 400);
    }
    if (!acceptTerms) {
      return jsonResponse({ error: 'You must accept the Terms and Conditions.' }, 400);
    }

    // 1. Verify company exists and is ACTIVE (by Company Name or optional Company Code)
    let companyQuery = serviceClient
      .from('companies')
      .select('id, company_name, status, auto_approve_employees');
    if (companyCode) {
      companyQuery = companyQuery.eq('company_code', companyCode);
    } else {
      companyQuery = companyQuery.ilike('company_name', companyName);
    }
    const { data: company, error: compErr } = await companyQuery.maybeSingle();

    if (compErr || !company) {
      return jsonResponse({ error: 'Invalid Company Name.' }, 404);
    }
    if (company.status !== 'active') {
      return jsonResponse({ error: 'This company workspace is not active.' }, 403);
    }

    // 2. Enforce subscription employee limit
    const { data: subscription } = await serviceClient
      .from('subscriptions')
      .select('employee_limit, status')
      .eq('company_id', company.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { count: currentCount } = await serviceClient
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', company.id)
      .in('status', ['active', 'pending_approval']);

    if (subscription && (currentCount ?? 0) >= subscription.employee_limit) {
      return jsonResponse({ error: 'This company has reached its subscription employee limit.' }, 403);
    }

    // Check email uniqueness (case-insensitive)
    const { data: existingEmail } = await serviceClient
      .from('profiles')
      .select('id')
      .ilike('email', email)
      .maybeSingle();

    if (existingEmail) {
      return jsonResponse(
        { error: `An account with email "${email}" already exists. Try logging in or use Forgot Password.` },
        409
      );
    }

    // Determine employee_id
    let finalEmpId = requestedEmployeeId;
    if (finalEmpId) {
      const { data: dupEmp } = await serviceClient
        .from('profiles')
        .select('id')
        .eq('company_id', company.id)
        .eq('employee_id', finalEmpId)
        .maybeSingle();
      if (dupEmp) {
        return jsonResponse(
          {
            error: `Employee ID "${finalEmpId}" is already assigned in this company. Enter a different ID or leave blank to auto-generate.`,
          },
          409
        );
      }
    } else {
      const { data: generatedId } = await serviceClient.rpc('generate_employee_id', {
        p_company_id: company.id,
      });
      finalEmpId = generatedId ?? 'EMP001';
    }

    // Validate department belongs to this company if provided
    let validDeptId: string | null = null;
    if (departmentId) {
      const { data: dept } = await serviceClient
        .from('departments')
        .select('id')
        .eq('id', departmentId)
        .eq('company_id', company.id)
        .maybeSingle();
      if (dept) validDeptId = dept.id;
    }

    // 3. Create Supabase Auth user & send email verification link
    const { data: signUpData, error: signUpErr } = await anonClient.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: { full_name: fullName },
      },
    });

    if (signUpErr || !signUpData.user) {
      const rawMsg = signUpErr?.message ?? 'Failed to create authentication account.';
      const lower = rawMsg.toLowerCase();
      if (lower.includes('rate limit')) {
        return jsonResponse(
          {
            error:
              'Email verification rate limit reached. Please try again in a few minutes, or ask your Company Admin to create your account directly.',
          },
          429
        );
      }
      if (lower.includes('already registered') || lower.includes('already exists')) {
        return jsonResponse(
          { error: `An account with email "${email}" already exists. Try logging in or use Forgot Password.` },
          409
        );
      }
      return jsonResponse({ error: rawMsg }, 400);
    }

    const initialStatus = company.auto_approve_employees ? 'active' : 'pending_approval';

    const { data: profile, error: profErr } = await serviceClient
      .from('profiles')
      .insert({
        auth_user_id: signUpData.user.id,
        company_id: company.id,
        full_name: fullName,
        email,
        phone,
        employee_id: finalEmpId,
        role: 'employee',
        department_id: validDeptId,
        designation,
        status: initialStatus,
        email_verified: false,
      })
      .select()
      .single();

    if (profErr || !profile) {
      await serviceClient.auth.admin.deleteUser(signUpData.user.id);
      return jsonResponse({ error: profErr?.message ?? 'Failed to create employee profile.' }, 400);
    }

    // 4. Notify Company Admins
    const { data: companyAdmins } = await serviceClient
      .from('profiles')
      .select('id')
      .eq('company_id', company.id)
      .eq('role', 'company_admin')
      .eq('status', 'active');

    if (companyAdmins && companyAdmins.length > 0) {
      await sendNotification(serviceClient, {
        company_id: company.id,
        user_ids: companyAdmins.map((ca) => ca.id),
        title: 'New Employee Registration',
        message: company.auto_approve_employees
          ? `${fullName} (${finalEmpId}) joined ${company.company_name}.`
          : `${fullName} (${finalEmpId}) registered and is awaiting approval.`,
        type: 'EMPLOYEE_REGISTRATION',
        metadata: { profile_id: profile.id, employee_id: finalEmpId },
      });
    }

    await writeAuditLog(serviceClient, {
      company_id: company.id,
      user_id: profile.id,
      action: 'EMPLOYEE_REGISTERED',
      entity_type: 'profile',
      entity_id: profile.id,
      details: { employee_id: finalEmpId, status: initialStatus },
    });

    return jsonResponse({
      success: true,
      company_name: company.company_name,
      employee_id: finalEmpId,
      status: initialStatus,
      message: company.auto_approve_employees
        ? 'Registration successful. Please verify your email before logging in.'
        : 'Registration submitted. Verify your email and wait for Company Admin approval.',
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Registration failed' }, 500);
  }
});
