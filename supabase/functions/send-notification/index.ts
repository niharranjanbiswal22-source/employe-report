import {
  corsHeaders,
  getAuthenticatedProfile,
  getServiceClient,
  jsonResponse,
  sanitizeText,
  sendNotification,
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
    const event = sanitizeText(body.event, 60);

    if (event === 'report_submitted' || event === 'report_resubmitted') {
      const reportId = sanitizeText(body.reportId, 60);
      const { data: report } = await serviceClient
        .from('reports')
        .select('id, report_code, report_title, company_id, employee_id')
        .eq('id', reportId)
        .eq('employee_id', caller.id)
        .single();

      if (!report) {
        return jsonResponse({ error: 'Report not found' }, 404);
      }

      // Confirmation notification to employee
      await sendNotification(serviceClient, {
        company_id: report.company_id,
        user_ids: [caller.id],
        title: event === 'report_resubmitted' ? 'Report Resubmitted' : 'Report Submitted',
        message: `Your report ${report.report_code ?? ''} (${report.report_title}) was received.`,
        type: event.toUpperCase(),
        metadata: { report_id: report.id },
      });

      // Notify Company Admins
      const { data: admins } = await serviceClient
        .from('profiles')
        .select('id')
        .eq('company_id', report.company_id)
        .eq('role', 'company_admin')
        .eq('status', 'active');

      if (admins && admins.length > 0) {
        await sendNotification(serviceClient, {
          company_id: report.company_id,
          user_ids: admins.map((a) => a.id),
          title: event === 'report_resubmitted' ? 'Report Resubmitted' : 'New Daily Report Submitted',
          message: `${caller.full_name} (${caller.employee_id ?? ''}) submitted: ${report.report_title}`,
          type: event === 'report_resubmitted' ? 'EMPLOYEE_REPORT_RESUBMITTED' : 'EMPLOYEE_REPORT_SUBMITTED',
          metadata: { report_id: report.id, employee_id: caller.id },
        });
      }

      return jsonResponse({ success: true });
    }

    if (event === 'platform_broadcast') {
      if (caller.role !== 'super_admin') {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      const title = sanitizeText(body.title, 120);
      const message = sanitizeText(body.message, 500);
      if (!title || !message) {
        return jsonResponse({ error: 'Title and message are required' }, 400);
      }

      const { data: targetProfiles } = await serviceClient
        .from('profiles')
        .select('id')
        .eq('role', 'company_admin')
        .eq('status', 'active');

      await sendNotification(serviceClient, {
        user_ids: (targetProfiles ?? []).map((p) => p.id),
        title,
        message,
        type: 'PLATFORM_ALERT',
      });

      return jsonResponse({ success: true, recipients: targetProfiles?.length ?? 0 });
    }

    return jsonResponse({ error: 'Unsupported event' }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Notification failed' }, 500);
  }
});
