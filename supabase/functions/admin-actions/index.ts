import {
  corsHeaders,
  getAnonClient,
  getAuthenticatedProfile,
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
  const authResult = await getAuthenticatedProfile(req, serviceClient);
  if ('error' in authResult) {
    return jsonResponse({ error: authResult.error }, authResult.status);
  }

  const { profile: caller } = authResult;

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 80);

    // =========================================================================
    // SUPER ADMIN ACTIONS
    // =========================================================================
    if (
      [
        'approve_company',
        'reject_company',
        'suspend_company',
        'reactivate_company',
        'deactivate_company',
        'update_company_subscription',
        'update_company_profile',
        'update_member_status',
        'delete_report',
        'delete_company',
        'revoke_user_sessions',
        'update_subscription_plan',
      ].includes(action)
    ) {
      if (caller.role !== 'super_admin') {
        return jsonResponse({ error: 'Forbidden: Super Admin privileges required' }, 403);
      }

      if (action === 'approve_company') {
        const companyId = sanitizeText(body.companyId, 60);
        const { data: company, error: compErr } = await serviceClient
          .from('companies')
          .select('*')
          .eq('id', companyId)
          .single();

        if (compErr || !company) {
          return jsonResponse({ error: 'Company not found' }, 404);
        }

        let companyCode = company.company_code;
        if (!companyCode) {
          const { data: genCode, error: genErr } = await serviceClient.rpc('generate_company_code', {
            p_company_name: company.company_name,
          });
          if (genErr || !genCode) {
            return jsonResponse({ error: 'Failed to generate unique Company Code' }, 500);
          }
          companyCode = genCode;
        }

        await serviceClient
          .from('companies')
          .update({
            status: 'active',
            company_code: companyCode,
            approved_at: new Date().toISOString(),
            rejection_reason: null,
          })
          .eq('id', companyId);

        // Activate pending Company Admin accounts for this company
        const { data: admins } = await serviceClient
          .from('profiles')
          .update({ status: 'active' })
          .eq('company_id', companyId)
          .eq('role', 'company_admin')
          .eq('status', 'pending_approval')
          .select('id');

        await sendNotification(serviceClient, {
          company_id: companyId,
          user_ids: (admins ?? []).map((a) => a.id),
          title: 'Company Approved!',
          message: `${company.company_name} is now active. Your Company Code is ${companyCode}.`,
          type: 'COMPANY_APPROVED',
          metadata: { company_code: companyCode },
        });

        await writeAuditLog(serviceClient, {
          company_id: companyId,
          user_id: caller.id,
          action: 'COMPANY_APPROVED',
          entity_type: 'company',
          entity_id: companyId,
          details: { company_code: companyCode },
        });

        return jsonResponse({ success: true, company_code: companyCode });
      }

      if (action === 'reject_company') {
        const companyId = sanitizeText(body.companyId, 60);
        const reason = sanitizeText(body.reason, 400) || 'Registration rejected by platform administrator.';

        await serviceClient
          .from('companies')
          .update({ status: 'rejected', rejection_reason: reason })
          .eq('id', companyId);

        const { data: admins } = await serviceClient
          .from('profiles')
          .update({ status: 'rejected' })
          .eq('company_id', companyId)
          .eq('role', 'company_admin')
          .select('id');

        await sendNotification(serviceClient, {
          company_id: companyId,
          user_ids: (admins ?? []).map((a) => a.id),
          title: 'Company Registration Rejected',
          message: reason,
          type: 'COMPANY_REJECTED',
        });

        await writeAuditLog(serviceClient, {
          company_id: companyId,
          user_id: caller.id,
          action: 'COMPANY_REJECTED',
          entity_type: 'company',
          entity_id: companyId,
          details: { reason },
        });

        return jsonResponse({ success: true });
      }

      if (['suspend_company', 'reactivate_company', 'deactivate_company'].includes(action)) {
        const companyId = sanitizeText(body.companyId, 60);
        const nextStatus =
          action === 'suspend_company' ? 'suspended' : action === 'reactivate_company' ? 'active' : 'deactivated';

        await serviceClient.from('companies').update({ status: nextStatus }).eq('id', companyId);

        // If suspending or deactivating, revoke active sessions of company members
        if (nextStatus !== 'active') {
          const { data: members } = await serviceClient
            .from('profiles')
            .select('auth_user_id')
            .eq('company_id', companyId);

          for (const m of members ?? []) {
            await serviceClient.auth.admin.signOut(m.auth_user_id, 'global').catch(() => {});
          }
        }

        await writeAuditLog(serviceClient, {
          company_id: companyId,
          user_id: caller.id,
          action: action.toUpperCase(),
          entity_type: 'company',
          entity_id: companyId,
          details: { status: nextStatus },
        });

        return jsonResponse({ success: true, status: nextStatus });
      }

      if (action === 'update_company_subscription') {
        const companyId = sanitizeText(body.companyId, 60);
        const planName = sanitizeText(body.planName, 40);
        const status = sanitizeText(body.status, 30) || 'active';
        const employeeLimit = Number(body.employeeLimit) || 35;
        const storageLimitMb = Number(body.storageLimitMb) || 2048;
        const endDate = sanitizeText(body.endDate, 20);

        const { data: existingSub } = await serviceClient
          .from('subscriptions')
          .select('id')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (existingSub) {
          await serviceClient
            .from('subscriptions')
            .update({
              plan_name: planName,
              status,
              employee_limit: employeeLimit,
              storage_limit_mb: storageLimitMb,
              end_date: endDate,
            })
            .eq('id', existingSub.id);
        } else {
          await serviceClient.from('subscriptions').insert({
            company_id: companyId,
            plan_name: planName,
            status,
            employee_limit: employeeLimit,
            storage_limit_mb: storageLimitMb,
            end_date: endDate,
          });
        }

        await writeAuditLog(serviceClient, {
          company_id: companyId,
          user_id: caller.id,
          action: 'SUBSCRIPTION_UPDATED',
          entity_type: 'subscription',
          entity_id: companyId,
          details: { planName, status, employeeLimit, storageLimitMb, endDate },
        });

        return jsonResponse({ success: true });
      }

      if (action === 'update_subscription_plan') {
        const planCode = sanitizeText(body.planCode, 40);
        const updates: Record<string, unknown> = {};
        if (body.priceMonthly !== undefined) updates.price_monthly = Number(body.priceMonthly);
        if (body.priceYearly !== undefined) updates.price_yearly = Number(body.priceYearly);
        if (body.employeeLimit !== undefined) updates.employee_limit = Number(body.employeeLimit);
        if (body.storageLimitMb !== undefined) updates.storage_limit_mb = Number(body.storageLimitMb);
        if (body.trialDays !== undefined) updates.trial_days = Number(body.trialDays);

        await serviceClient.from('subscription_plans').update(updates).eq('plan_code', planCode);

        await writeAuditLog(serviceClient, {
          user_id: caller.id,
          action: 'SUBSCRIPTION_PLAN_CONFIGURED',
          entity_type: 'subscription_plan',
          entity_id: planCode,
          details: updates,
        });

        return jsonResponse({ success: true });
      }

      if (action === 'update_company_profile') {
        const companyId = sanitizeText(body.companyId, 60);
        if (!companyId) return jsonResponse({ error: 'Missing companyId.' }, 400);
        const updates: Record<string, unknown> = {};
        if (typeof body.company_name === 'string' && body.company_name.trim()) updates.company_name = sanitizeText(body.company_name, 160);
        if (typeof body.company_phone === 'string') updates.company_phone = sanitizeText(body.company_phone, 40);
        if (typeof body.address === 'string') updates.address = sanitizeText(body.address, 300);
        if (typeof body.city === 'string') updates.city = sanitizeText(body.city, 100);
        if (typeof body.state === 'string') updates.state = sanitizeText(body.state, 100);
        if (typeof body.country === 'string') updates.country = sanitizeText(body.country, 80);
        if ('website' in body) updates.website = sanitizeText(body.website, 300) || null;
        if ('instagram_url' in body) updates.instagram_url = sanitizeText(body.instagram_url, 300) || null;
        if ('facebook_url' in body) updates.facebook_url = sanitizeText(body.facebook_url, 300) || null;
        if ('linkedin_url' in body) updates.linkedin_url = sanitizeText(body.linkedin_url, 300) || null;
        if ('youtube_url' in body) updates.youtube_url = sanitizeText(body.youtube_url, 300) || null;
        if (Array.isArray(body.other_links)) updates.other_links = body.other_links;
        if ('notice_title' in body) updates.notice_title = sanitizeText(body.notice_title, 160) || null;
        if ('notice_message' in body) {
          const msg = sanitizeText(body.notice_message, 2000) || null;
          updates.notice_message = msg;
          updates.notice_updated_at = msg ? new Date().toISOString() : null;
        }
        if (body.clear_banner === true) {
          updates.banner_media_path = null;
          updates.banner_media_type = null;
        }
        const { data: updated, error: updErr } = await serviceClient
          .from('companies')
          .update(updates)
          .eq('id', companyId)
          .select('*')
          .single();
        if (updErr) return jsonResponse({ error: updErr.message }, 400);
        await writeAuditLog(serviceClient, {
          company_id: companyId,
          user_id: caller.id,
          action: 'COMPANY_PROFILE_UPDATED_BY_SUPER_ADMIN',
          entity_type: 'company',
          entity_id: companyId,
          details: updates,
        });
        return jsonResponse({ success: true, company: updated });
      }

      if (action === 'update_member_status') {
        const targetId = sanitizeText(body.profileId, 60);
        const status = sanitizeText(body.status, 30);
        if (!['active', 'blocked', 'deactivated', 'rejected', 'pending_approval'].includes(status)) {
          return jsonResponse({ error: 'Invalid status.' }, 400);
        }
        const { data: target, error: tErr } = await serviceClient
          .from('profiles')
          .select('id, auth_user_id, company_id, email, role')
          .eq('id', targetId)
          .single();
        if (tErr || !target) return jsonResponse({ error: 'User not found.' }, 404);
        if (target.role === 'super_admin' && target.id !== caller.id && status !== 'active') {
          return jsonResponse({ error: 'Cannot block another Super Admin.' }, 403);
        }
        await serviceClient.from('profiles').update({ status }).eq('id', targetId);
        if (['blocked', 'deactivated', 'rejected'].includes(status)) {
          await serviceClient.auth.admin.signOut(target.auth_user_id, 'global').catch(() => {});
        }
        await writeAuditLog(serviceClient, {
          company_id: target.company_id,
          user_id: caller.id,
          action: 'MEMBER_STATUS_UPDATED',
          entity_type: 'profile',
          entity_id: targetId,
          details: { status, target_email: target.email },
        });
        return jsonResponse({ success: true, status });
      }

      if (action === 'delete_report') {
        const reportId = sanitizeText(body.reportId, 60);
        const { error: delErr } = await serviceClient.from('reports').delete().eq('id', reportId);
        if (delErr) return jsonResponse({ error: delErr.message }, 400);
        await writeAuditLog(serviceClient, {
          company_id: null,
          user_id: caller.id,
          action: 'REPORT_DELETED',
          entity_type: 'report',
          entity_id: reportId,
          details: {},
        });
        return jsonResponse({ success: true });
      }

      if (action === 'delete_company') {
        const companyId = sanitizeText(body.companyId, 60);
        const { error: delErr } = await serviceClient.from('companies').delete().eq('id', companyId);
        if (delErr) return jsonResponse({ error: delErr.message }, 400);
        await writeAuditLog(serviceClient, {
          company_id: null,
          user_id: caller.id,
          action: 'COMPANY_DELETED',
          entity_type: 'company',
          entity_id: companyId,
          details: {},
        });
        return jsonResponse({ success: true });
      }

      if (action === 'revoke_user_sessions') {
        const targetProfileId = sanitizeText(body.profileId, 60);
        const { data: target } = await serviceClient
          .from('profiles')
          .select('id, auth_user_id, company_id, email')
          .eq('id', targetProfileId)
          .single();

        if (!target) {
          return jsonResponse({ error: 'User not found' }, 404);
        }

        await serviceClient.auth.admin.signOut(target.auth_user_id, 'global');

        await writeAuditLog(serviceClient, {
          company_id: target.company_id,
          user_id: caller.id,
          action: 'USER_SESSIONS_REVOKED',
          entity_type: 'profile',
          entity_id: target.id,
          details: { target_email: target.email },
        });

        return jsonResponse({ success: true });
      }
    }

    // =========================================================================
    // COMPANY ADMIN & SUPER ADMIN ACTIONS
    // Super Admin has full control across all companies; Company Admin is
    // strictly isolated to their own active caller.company_id.
    // =========================================================================
    const isSuperAdmin = caller.role === 'super_admin';
    if (
      !isSuperAdmin &&
      (caller.role !== 'company_admin' || !caller.company_id || caller.companies?.status !== 'active')
    ) {
      return jsonResponse({ error: 'Forbidden: Active Admin privileges required' }, 403);
    }

    const requestedCompanyId = sanitizeText(body.companyId, 60);
    let companyId = (isSuperAdmin && requestedCompanyId ? requestedCompanyId : caller.company_id) as string;

    if (isSuperAdmin && !companyId) {
      const lookupProfileId = sanitizeText(body.profileId, 60);
      const lookupReportId = sanitizeText(body.reportId, 60);
      if (lookupProfileId) {
        const { data: tp } = await serviceClient
          .from('profiles')
          .select('company_id')
          .eq('id', lookupProfileId)
          .maybeSingle();
        if (tp?.company_id) companyId = tp.company_id;
      } else if (lookupReportId) {
        const { data: tr } = await serviceClient
          .from('reports')
          .select('company_id')
          .eq('id', lookupReportId)
          .maybeSingle();
        if (tr?.company_id) companyId = tr.company_id;
      }
    }

    if (action === 'create_company_member') {
      const fullName = sanitizeText(body.fullName, 120);
      const email = sanitizeText(body.email, 255).toLowerCase();
      const phone = sanitizeText(body.phone, 30);
      const designation = sanitizeText(body.designation, 100);
      const departmentId = sanitizeText(body.departmentId, 60) || null;
      const requestedEmpId = sanitizeText(body.employeeId, 40).toUpperCase() || null;
      const role = body.role === 'company_admin' ? 'company_admin' : 'employee';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!fullName || !email || password.length < 8) {
        return jsonResponse({ error: 'Full name, email, and password (min 8 chars) are required.' }, 400);
      }

      if (requestedEmpId) {
        const { data: dupEmp } = await serviceClient
          .from('profiles')
          .select('id')
          .eq('company_id', companyId)
          .eq('employee_id', requestedEmpId)
          .maybeSingle();
        if (dupEmp) {
          return jsonResponse({ error: `Employee ID "${requestedEmpId}" is already assigned in your company.` }, 409);
        }
      }

      // Check subscription limits
      const { data: sub } = await serviceClient
        .from('subscriptions')
        .select('employee_limit, plan_name')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const { count: memberCount } = await serviceClient
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .in('status', ['active', 'pending_approval']);

      if (sub && (memberCount ?? 0) >= sub.employee_limit) {
        return jsonResponse({ error: 'Company employee limit reached for current subscription plan.' }, 403);
      }

      const { data: authRes, error: authErr } = await serviceClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

      if (authErr || !authRes.user) {
        return jsonResponse({ error: authErr?.message ?? 'Failed to create member auth user.' }, 400);
      }

      let empId = requestedEmpId;
      if (!empId) {
        const { data: generatedId } = await serviceClient.rpc('generate_employee_id', { p_company_id: companyId });
        empId = generatedId ?? 'EMP001';
      }

      const { data: newProf, error: profErr } = await serviceClient
        .from('profiles')
        .insert({
          auth_user_id: authRes.user.id,
          company_id: companyId,
          full_name: fullName,
          email,
          phone,
          employee_id: empId ?? 'EMP001',
          role,
          department_id: departmentId,
          designation: designation || (role === 'company_admin' ? 'Company Admin' : 'Employee'),
          status: 'active',
          email_verified: true,
        })
        .select()
        .single();

      if (profErr || !newProf) {
        await serviceClient.auth.admin.deleteUser(authRes.user.id);
        return jsonResponse({ error: profErr?.message ?? 'Failed to create profile.' }, 400);
      }

      if (role === 'company_admin') {
        await serviceClient.from('company_admins').insert({
          company_id: companyId,
          user_id: newProf.id,
        });
      }

      await sendNotification(serviceClient, {
        company_id: companyId,
        user_ids: [newProf.id],
        title: 'Welcome to EMPLOYE REPORT',
        message: `Your ${role === 'company_admin' ? 'Company Admin' : 'Employee'} account has been created (${empId}).`,
        type: 'ACCOUNT_CREATED',
      });

      await writeAuditLog(serviceClient, {
        company_id: companyId,
        user_id: caller.id,
        action: role === 'company_admin' ? 'COMPANY_ADMIN_ADDED' : 'EMPLOYEE_ADDED',
        entity_type: 'profile',
        entity_id: newProf.id,
        details: { employee_id: empId, role },
      });

      return jsonResponse({ success: true, profile: newProf });
    }

    if (action === 'update_member_profile') {
      const targetId = sanitizeText(body.profileId, 60);
      const nextEmpId = sanitizeText(body.employeeId, 40).toUpperCase();
      const nextDesignation = sanitizeText(body.designation, 100);
      const nextDeptId = sanitizeText(body.departmentId, 60) || null;

      if (!nextEmpId) {
        return jsonResponse({ error: 'Employee ID cannot be empty.' }, 400);
      }

      const { data: target } = await serviceClient
        .from('profiles')
        .select('id, employee_id, company_id')
        .eq('id', targetId)
        .eq('company_id', companyId)
        .single();

      if (!target) {
        return jsonResponse({ error: 'Member not found in your company.' }, 404);
      }

      if (nextEmpId !== target.employee_id) {
        const { data: dupEmp } = await serviceClient
          .from('profiles')
          .select('id')
          .eq('company_id', companyId)
          .eq('employee_id', nextEmpId)
          .neq('id', targetId)
          .maybeSingle();

        if (dupEmp) {
          return jsonResponse({ error: `Employee ID "${nextEmpId}" is already in use.` }, 409);
        }
      }

      const { error: updErr } = await serviceClient
        .from('profiles')
        .update({
          employee_id: nextEmpId,
          designation: nextDesignation || null,
          department_id: nextDeptId,
        })
        .eq('id', targetId)
        .eq('company_id', companyId);

      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400);
      }

      await writeAuditLog(serviceClient, {
        company_id: companyId,
        user_id: caller.id,
        action: 'MEMBER_PROFILE_UPDATED',
        entity_type: 'profile',
        entity_id: targetId,
        details: { previous_employee_id: target.employee_id, employee_id: nextEmpId },
      });

      return jsonResponse({ success: true, employee_id: nextEmpId });
    }

    if (
      ['approve_employee', 'reject_employee', 'block_employee', 'unblock_employee', 'deactivate_employee'].includes(
        action
      )
    ) {
      const targetId = sanitizeText(body.profileId, 60);
      const { data: target, error: tErr } = await serviceClient
        .from('profiles')
        .select('*')
        .eq('id', targetId)
        .eq('company_id', companyId)
        .single();

      if (tErr || !target) {
        return jsonResponse({ error: 'Employee not found in your company.' }, 404);
      }
      if (target.id === caller.id) {
        return jsonResponse({ error: 'You cannot change your own account status here.' }, 400);
      }

      const statusMap: Record<string, string> = {
        approve_employee: 'active',
        reject_employee: 'rejected',
        block_employee: 'blocked',
        unblock_employee: 'active',
        deactivate_employee: 'deactivated',
      };
      const nextStatus = statusMap[action];

      await serviceClient
        .from('profiles')
        .update({ status: nextStatus })
        .eq('id', target.id)
        .eq('company_id', companyId);

      if (['block_employee', 'deactivate_employee', 'reject_employee'].includes(action)) {
        await serviceClient.auth.admin.signOut(target.auth_user_id, 'global').catch(() => {});
      }

      const notifMessages: Record<string, { title: string; message: string; type: string }> = {
        approve_employee: {
          title: 'Account Approved',
          message: 'Your employee account has been approved. You can now submit daily reports.',
          type: 'ACCOUNT_APPROVED',
        },
        reject_employee: {
          title: 'Registration Rejected',
          message: 'Your employee registration was rejected by your Company Admin.',
          type: 'ACCOUNT_REJECTED',
        },
        block_employee: {
          title: 'Account Blocked',
          message: 'Your account has been temporarily blocked by your Company Admin.',
          type: 'ACCOUNT_BLOCKED',
        },
        unblock_employee: {
          title: 'Account Unblocked',
          message: 'Your account has been unblocked and restored.',
          type: 'ACCOUNT_APPROVED',
        },
        deactivate_employee: {
          title: 'Account Deactivated',
          message: 'Your account has been deactivated by your Company Admin.',
          type: 'ACCOUNT_DEACTIVATED',
        },
      };

      await sendNotification(serviceClient, {
        company_id: companyId,
        user_ids: [target.id],
        ...notifMessages[action],
      });

      await writeAuditLog(serviceClient, {
        company_id: companyId,
        user_id: caller.id,
        action: action.toUpperCase(),
        entity_type: 'profile',
        entity_id: target.id,
        details: { next_status: nextStatus },
      });

      return jsonResponse({ success: true, status: nextStatus });
    }

    if (action === 'send_employee_password_reset') {
      const targetId = sanitizeText(body.profileId, 60);
      const { data: target } = await serviceClient
        .from('profiles')
        .select('id, email')
        .eq('id', targetId)
        .eq('company_id', companyId)
        .single();

      if (!target) {
        return jsonResponse({ error: 'Employee not found in your company.' }, 404);
      }

      const anonClient = getAnonClient();
      const { error: resetErr } = await anonClient.auth.resetPasswordForEmail(target.email, {
        redirectTo: sanitizeText(body.redirectTo, 255) || 'employereport://auth/reset-password',
      });

      if (resetErr) {
        return jsonResponse({ error: resetErr.message }, 400);
      }

      await writeAuditLog(serviceClient, {
        company_id: companyId,
        user_id: caller.id,
        action: 'PASSWORD_RESET_TRIGGERED',
        entity_type: 'profile',
        entity_id: target.id,
      });

      return jsonResponse({ success: true, message: 'Secure password reset link emailed to employee.' });
    }

    if (action === 'review_report') {
      const reportId = sanitizeText(body.reportId, 60);
      const reviewStatus = sanitizeText(body.reviewStatus, 30);
      const comments = sanitizeText(body.comments, 2000);

      if (!['under_review', 'reviewed', 'correction_requested'].includes(reviewStatus)) {
        return jsonResponse({ error: 'Invalid review status.' }, 400);
      }
      if (!comments) {
        return jsonResponse({ error: 'Review comments or feedback are required.' }, 400);
      }

      const { data: report } = await serviceClient
        .from('reports')
        .select('*')
        .eq('id', reportId)
        .eq('company_id', companyId)
        .single();

      if (!report) {
        return jsonResponse({ error: 'Report not found in your company.' }, 404);
      }

      await serviceClient
        .from('reports')
        .update({
          status: reviewStatus,
          reviewed_at: reviewStatus === 'reviewed' ? new Date().toISOString() : report.reviewed_at,
        })
        .eq('id', reportId)
        .eq('company_id', companyId);

      await serviceClient.from('report_reviews').insert({
        company_id: companyId,
        report_id: reportId,
        admin_id: caller.id,
        comments,
        review_status: reviewStatus,
      });

      const titleMap: Record<string, string> = {
        under_review: 'Report Under Review',
        reviewed: 'Report Reviewed & Approved',
        correction_requested: 'Correction Requested on Report',
      };

      await sendNotification(serviceClient, {
        company_id: companyId,
        user_ids: [report.employee_id],
        title: titleMap[reviewStatus],
        message: `${report.report_code ?? 'Daily Report'}: ${comments.slice(0, 140)}`,
        type: reviewStatus === 'correction_requested' ? 'CORRECTION_REQUESTED' : 'FEEDBACK_RECEIVED',
        metadata: { report_id: reportId, review_status: reviewStatus },
      });

      await writeAuditLog(serviceClient, {
        company_id: companyId,
        user_id: caller.id,
        action: `REPORT_${reviewStatus.toUpperCase()}`,
        entity_type: 'report',
        entity_id: reportId,
        details: { comments },
      });

      return jsonResponse({ success: true, status: reviewStatus });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Action failed' }, 500);
  }
});
