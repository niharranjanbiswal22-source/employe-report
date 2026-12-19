import { corsHeaders, getServiceClient, jsonResponse, sanitizeText, writeAuditLog } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const configuredSecret = Deno.env.get('BOOTSTRAP_SECRET');
  const providedSecret = req.headers.get('x-bootstrap-secret');
  if (!configuredSecret || !providedSecret || providedSecret !== configuredSecret) {
    return jsonResponse({ error: 'Unauthorized bootstrap request' }, 401);
  }

  const serviceClient = getServiceClient();

  try {
    const body = await req.json();
    const email = sanitizeText(body.email, 255).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const fullName = sanitizeText(body.full_name, 120) || 'Platform Owner';

    if (!email || !email.includes('@')) {
      return jsonResponse({ error: 'Valid email is required' }, 400);
    }
    if (password.length < 10) {
      return jsonResponse({ error: 'Super Admin password must be at least 10 characters' }, 400);
    }

    // Enforce single initial bootstrap unless manually removed in DB
    const { data: existingAdmin } = await serviceClient
      .from('profiles')
      .select('id')
      .eq('role', 'super_admin')
      .limit(1)
      .maybeSingle();

    if (existingAdmin) {
      return jsonResponse({ error: 'Super Admin already bootstrapped' }, 409);
    }

    const { data: authCreated, error: authErr } = await serviceClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: 'super_admin' },
    });

    if (authErr || !authCreated?.user) {
      return jsonResponse({ error: authErr?.message ?? 'Failed to create Super Admin auth user' }, 400);
    }

    const { data: profile, error: profErr } = await serviceClient
      .from('profiles')
      .insert({
        auth_user_id: authCreated.user.id,
        company_id: null,
        full_name: fullName,
        email,
        role: 'super_admin',
        designation: 'App Owner & Super Admin',
        status: 'active',
        email_verified: true,
      })
      .select()
      .single();

    if (profErr) {
      await serviceClient.auth.admin.deleteUser(authCreated.user.id);
      return jsonResponse({ error: profErr.message }, 400);
    }

    await writeAuditLog(serviceClient, {
      user_id: profile.id,
      action: 'BOOTSTRAP_SUPER_ADMIN',
      entity_type: 'profile',
      entity_id: profile.id,
      details: { email },
    });

    return jsonResponse({
      success: true,
      message: 'Super Admin bootstrapped successfully.',
      profile_id: profile.id,
      email: profile.email,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
