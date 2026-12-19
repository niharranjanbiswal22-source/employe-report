import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-bootstrap-secret, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function getServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function getAnonClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getAuthenticatedProfile(req: Request, serviceClient: SupabaseClient) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return { error: 'Missing Authorization header', status: 401 };
  }
  const token = authHeader.replace('Bearer ', '').trim();
  const { data: userData, error: userErr } = await serviceClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { error: 'Invalid or expired session', status: 401 };
  }

  const { data: profile, error: profErr } = await serviceClient
    .from('profiles')
    .select('*, companies(*)')
    .eq('auth_user_id', userData.user.id)
    .single();

  if (profErr || !profile) {
    return { error: 'User profile not found', status: 403 };
  }

  if (profile.status === 'blocked' || profile.status === 'deactivated' || profile.status === 'rejected') {
    return { error: `Account is ${profile.status}. Access denied.`, status: 403 };
  }

  return { user: userData.user, profile };
}

export async function writeAuditLog(
  serviceClient: SupabaseClient,
  params: {
    company_id?: string | null;
    user_id?: string | null;
    action: string;
    entity_type: string;
    entity_id?: string | null;
    details?: Record<string, unknown>;
  }
) {
  await serviceClient.from('audit_logs').insert({
    company_id: params.company_id ?? null,
    user_id: params.user_id ?? null,
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id ?? null,
    details: params.details ?? {},
  });
}

export async function sendNotification(
  serviceClient: SupabaseClient,
  params: {
    company_id?: string | null;
    user_ids: string[];
    title: string;
    message: string;
    type: string;
    metadata?: Record<string, unknown>;
  }
) {
  const uniqueIds = [...new Set(params.user_ids.filter(Boolean))];
  if (uniqueIds.length === 0) return;

  const rows = uniqueIds.map((uid) => ({
    company_id: params.company_id ?? null,
    user_id: uid,
    title: params.title,
    message: params.message,
    type: params.type,
    metadata: params.metadata ?? {},
  }));

  await serviceClient.from('notifications').insert(rows);

  // Fetch Expo push tokens for users with push enabled
  const { data: devices } = await serviceClient
    .from('user_devices')
    .select('device_token, user_id')
    .in('user_id', uniqueIds);

  if (!devices || devices.length === 0) return;

  const expoTokens = devices
    .map((d) => d.device_token)
    .filter((t) => typeof t === 'string' && (t.startsWith('ExponentPushToken[') || t.startsWith('ExpoPushToken[')));

  if (expoTokens.length === 0) return;

  const messages = expoTokens.map((to) => ({
    to,
    sound: 'default',
    title: params.title,
    body: params.message,
    data: { type: params.type, ...(params.metadata ?? {}) },
  }));

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
  } catch (err) {
    console.error('Expo push dispatch failed:', err);
  }
}

export function sanitizeText(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}
