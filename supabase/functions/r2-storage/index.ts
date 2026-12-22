import {
  corsHeaders,
  getAuthenticatedProfile,
  getServiceClient,
  jsonResponse,
  sanitizeText,
} from '../_shared/supabase.ts';

const ALLOWED_FOLDERS = new Set(['report-images', 'avatars', 'company-logos', 'company-banners']);
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);
const ALLOWED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

interface ObjectStorageConfig {
  host: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  providerLabel: string;
  configured: boolean;
}

function getStorageConfig(): ObjectStorageConfig {
  const customEndpoint = (Deno.env.get('S3_ENDPOINT') ?? '')
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  const accountId = (Deno.env.get('R2_ACCOUNT_ID') ?? '').trim();

  const host = customEndpoint || (accountId ? `${accountId}.r2.cloudflarestorage.com` : '');
  const inferredRegion = customEndpoint.startsWith('s3.')
    ? customEndpoint.split('.')[1] || 'us-east-1'
    : 'auto';
  const region = (Deno.env.get('S3_REGION') ?? '').trim() || inferredRegion;

  const bucket = (Deno.env.get('S3_BUCKET_NAME') ?? Deno.env.get('R2_BUCKET_NAME') ?? '').trim();
  const accessKeyId = (
    Deno.env.get('S3_ACCESS_KEY_ID') ??
    Deno.env.get('R2_ACCESS_KEY_ID') ??
    ''
  ).trim();
  const secretAccessKey = (
    Deno.env.get('S3_SECRET_ACCESS_KEY') ??
    Deno.env.get('R2_SECRET_ACCESS_KEY') ??
    ''
  ).trim();

  const providerLabel = host.includes('backblazeb2.com')
    ? 'backblaze_b2'
    : host.includes('r2.cloudflarestorage.com')
      ? 'cloudflare_r2'
      : host
        ? 's3_compatible'
        : 'supabase_storage';

  return {
    host,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    providerLabel,
    configured: Boolean(host && region && bucket && accessKeyId && secretAccessKey),
  };
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodePath(key: string): string {
  return key
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeRfc3986(seg))
    .join('/');
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256(keyBytes: Uint8Array, data: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return toHex(digest);
}

async function createPresignedR2Url(params: {
  cfg: ObjectStorageConfig;
  method: 'GET' | 'PUT' | 'DELETE';
  objectKey: string;
  expiresSeconds: number;
}): Promise<string> {
  const { cfg, method, objectKey, expiresSeconds } = params;
  const host = cfg.host;
  const region = cfg.region;
  const service = 's3';

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const credential = `${cfg.accessKeyId}/${credentialScope}`;

  const queryEntries: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', credential],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  queryEntries.sort(([a], [b]) => a.localeCompare(b));
  const canonicalQueryString = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalUri = `/${encodeRfc3986(cfg.bucket)}/${encodePath(objectKey)}`;
  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const hashedCanonical = await sha256Hex(canonicalRequest);
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    hashedCanonical,
  ].join('\n');

  const kDate = await hmacSha256(new TextEncoder().encode(`AWS4${cfg.secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signatureBytes = await hmacSha256(kSigning, stringToSign);
  const signatureHex = toHex(signatureBytes.buffer);

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signatureHex}`;
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[/\\]/g, '')
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || `img_${Date.now()}.jpg`;
}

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
  const cfg = getStorageConfig();

  try {
    const body = await req.json();
    const action = sanitizeText(body.action, 40);

    if (action === 'status') {
      return jsonResponse({
        configured: cfg.configured,
        provider: cfg.configured ? cfg.providerLabel : 'supabase_storage',
      });
    }

    if (!cfg.configured) {
      return jsonResponse({ configured: false, provider: 'supabase_storage' });
    }

    if (action === 'sign_upload') {
      const folder = sanitizeText(body.folder, 30);
      const companyId = sanitizeText(body.companyId, 60);
      const reportId = sanitizeText(body.reportId, 60);
      const fileName = sanitizeFileName(sanitizeText(body.fileName, 120));
      const contentType = sanitizeText(body.contentType, 40).toLowerCase() || 'image/jpeg';

      if (!ALLOWED_FOLDERS.has(folder)) {
        return jsonResponse({ error: 'Invalid storage folder.' }, 400);
      }
      const isValidType =
        ALLOWED_IMAGE_TYPES.has(contentType) ||
        (folder === 'company-banners' && ALLOWED_VIDEO_TYPES.has(contentType));
      if (!isValidType) {
        return jsonResponse({ error: 'Unsupported media content type.' }, 400);
      }
      if (!companyId) {
        return jsonResponse({ error: 'Missing companyId.' }, 400);
      }
      if (caller.role !== 'super_admin' && caller.company_id !== companyId) {
        return jsonResponse({ error: 'Forbidden: company workspace mismatch.' }, 403);
      }
      if (
        (folder === 'company-logos' || folder === 'company-banners') &&
        !['super_admin', 'company_admin'].includes(caller.role)
      ) {
        return jsonResponse({ error: 'Forbidden: only Company Admin can upload company media.' }, 403);
      }

      let objectKey = '';
      if (folder === 'report-images') {
        if (!reportId) return jsonResponse({ error: 'Missing reportId.' }, 400);
        objectKey = `report-images/${companyId}/${reportId}/${fileName}`;
      } else if (folder === 'avatars') {
        objectKey = `avatars/${companyId}/${caller.id}/${fileName}`;
      } else if (folder === 'company-banners') {
        objectKey = `company-banners/${companyId}/${fileName}`;
      } else {
        objectKey = `company-logos/${companyId}/${fileName}`;
      }

      const uploadUrl = await createPresignedR2Url({
        cfg,
        method: 'PUT',
        objectKey,
        expiresSeconds: 300,
      });

      return jsonResponse({
        configured: true,
        uploadUrl,
        storagePath: `r2:${objectKey}`,
        contentType,
      });
    }

    if (action === 'sign_downloads') {
      const paths = Array.isArray(body.paths) ? body.paths.slice(0, 100) : [];
      const urls: Record<string, string> = {};

      for (const rawPath of paths) {
        if (typeof rawPath !== 'string' || !rawPath.startsWith('r2:')) continue;
        const objectKey = rawPath.slice(3);
        const parts = objectKey.split('/');
        if (parts.length < 3) continue;
        const [folder, ownerCompanyId] = parts;
        if (!ALLOWED_FOLDERS.has(folder)) continue;
        if (caller.role !== 'super_admin' && caller.company_id !== ownerCompanyId) {
          continue;
        }
        urls[rawPath] = await createPresignedR2Url({
          cfg,
          method: 'GET',
          objectKey,
          expiresSeconds: 3600,
        });
      }

      return jsonResponse({ configured: true, urls });
    }

    if (action === 'delete_object') {
      const rawPath = sanitizeText(body.path, 300);
      if (!rawPath.startsWith('r2:')) {
        return jsonResponse({ error: 'Invalid R2 path.' }, 400);
      }
      const objectKey = rawPath.slice(3);
      const parts = objectKey.split('/');
      if (parts.length < 3) return jsonResponse({ error: 'Malformed R2 path.' }, 400);
      const [folder, ownerCompanyId] = parts;
      if (!ALLOWED_FOLDERS.has(folder)) return jsonResponse({ error: 'Invalid folder.' }, 400);
      if (caller.role !== 'super_admin' && caller.company_id !== ownerCompanyId) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      if (
        (folder === 'company-logos' || folder === 'company-banners') &&
        !['super_admin', 'company_admin'].includes(caller.role)
      ) {
        return jsonResponse({ error: 'Forbidden: only Company Admin can delete company media.' }, 403);
      }

      const deleteUrl = await createPresignedR2Url({
        cfg,
        method: 'DELETE',
        objectKey,
        expiresSeconds: 120,
      });
      const delRes = await fetch(deleteUrl, { method: 'DELETE' });
      if (!delRes.ok && delRes.status !== 404) {
        return jsonResponse({ error: `R2 delete failed (${delRes.status})` }, 502);
      }
      return jsonResponse({ success: true });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected R2 storage error' },
      500
    );
  }
});
