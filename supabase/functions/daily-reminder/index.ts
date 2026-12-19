import { corsHeaders, getServiceClient, jsonResponse, sendNotification } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const cronSecret = Deno.env.get('CRON_SECRET');
  const providedSecret = req.headers.get('x-cron-secret');
  if (cronSecret && providedSecret !== cronSecret) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const serviceClient = getServiceClient();
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  // JS getDay(): 0=Sun..6=Sat -> ISO weekday 1=Mon..7=Sun
  const isoDay = today.getDay() === 0 ? 7 : today.getDay();

  try {
    const { data: activeCompanies } = await serviceClient
      .from('companies')
      .select('id, company_name, working_days, weekly_holidays')
      .eq('status', 'active');

    let remindedCount = 0;

    for (const company of activeCompanies ?? []) {
      const workingDays: number[] = company.working_days ?? [1, 2, 3, 4, 5, 6];
      const weeklyHolidays: number[] = company.weekly_holidays ?? [7];

      if (!workingDays.includes(isoDay) || weeklyHolidays.includes(isoDay)) {
        continue;
      }

      // Skip company holidays
      const { data: holiday } = await serviceClient
        .from('company_holidays')
        .select('id')
        .eq('company_id', company.id)
        .eq('holiday_date', todayStr)
        .maybeSingle();

      if (holiday) continue;

      // Active employees
      const { data: employees } = await serviceClient
        .from('profiles')
        .select('id, full_name, notification_preferences')
        .eq('company_id', company.id)
        .eq('role', 'employee')
        .eq('status', 'active');

      if (!employees || employees.length === 0) continue;

      // Employees on approved leave today
      const { data: leaves } = await serviceClient
        .from('employee_leaves')
        .select('employee_id')
        .eq('company_id', company.id)
        .eq('status', 'approved')
        .lte('start_date', todayStr)
        .gte('end_date', todayStr);

      const onLeaveIds = new Set((leaves ?? []).map((l) => l.employee_id));

      // Employees who already submitted today's report (non-draft)
      const { data: submittedReports } = await serviceClient
        .from('reports')
        .select('employee_id')
        .eq('company_id', company.id)
        .eq('report_date', todayStr)
        .neq('status', 'draft');

      const submittedIds = new Set((submittedReports ?? []).map((r) => r.employee_id));

      const toRemind = employees
        .filter((e) => !onLeaveIds.has(e.id) && !submittedIds.has(e.id))
        .filter((e) => e.notification_preferences?.daily_reminder !== false)
        .map((e) => e.id);

      if (toRemind.length > 0) {
        await sendNotification(serviceClient, {
          company_id: company.id,
          user_ids: toRemind,
          title: 'Daily Report Reminder',
          message: `Please submit your daily work report for ${todayStr} (${company.company_name}).`,
          type: 'DAILY_REPORT_REMINDER',
          metadata: { date: todayStr },
        });
        remindedCount += toRemind.length;
      }
    }

    return jsonResponse({ success: true, date: todayStr, reminded_employees: remindedCount });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Reminder job failed' }, 500);
  }
});
