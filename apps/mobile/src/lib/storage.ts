import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export interface LocalPhotoDraft {
  localUri: string;
  description: string;
  mimeType: string;
  fileSizeBytes?: number;
}

const R2_PREFIX = 'r2:';
let cachedR2Configured: boolean | null = null;
let cachedR2CheckedAt = 0;

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i += 1) {
    lookup[chars.charCodeAt(i)] = i;
  }
  const clean = base64.replace(/=+$/, '');
  const bytesLength = Math.floor((clean.length * 3) / 4);
  const bytes = new Uint8Array(bytesLength);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const e1 = lookup[clean.charCodeAt(i)];
    const e2 = lookup[clean.charCodeAt(i + 1)];
    const e3 = lookup[clean.charCodeAt(i + 2)];
    const e4 = lookup[clean.charCodeAt(i + 3)];
    bytes[p++] = (e1 << 2) | (e2 >> 4);
    if (i + 2 < clean.length) bytes[p++] = ((e2 & 15) << 4) | (e3 >> 2);
    if (i + 3 < clean.length) bytes[p++] = ((e3 & 3) << 6) | (e4 & 63);
  }
  return bytes;
}

async function compressWebImageBlob(uri: string): Promise<Blob> {
  const resp = await fetch(uri);
  const originalBlob = await resp.blob();
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return originalBlob;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const objUrl = URL.createObjectURL(originalBlob);

    img.onload = () => {
      try {
        const maxWidth = 1280;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objUrl);
          resolve(originalBlob);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        canvas.toBlob(
          (compressedBlob) => {
            URL.revokeObjectURL(objUrl);
            if (compressedBlob && compressedBlob.size < originalBlob.size) {
              resolve(compressedBlob);
            } else {
              resolve(originalBlob);
            }
          },
          'image/jpeg',
          0.7
        );
      } catch {
        URL.revokeObjectURL(objUrl);
        resolve(originalBlob);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(originalBlob);
    };

    img.src = objUrl;
  });
}

export async function compressImage(uri: string): Promise<{ uri: string; mimeType: string; webBlob?: Blob }> {
  if (Platform.OS === 'web') {
    const webBlob = await compressWebImageBlob(uri);
    return { uri, mimeType: webBlob.type || 'image/jpeg', webBlob };
  }
  const manipulated = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: 1280 } }],
    { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
  );
  return { uri: manipulated.uri, mimeType: 'image/jpeg' };
}

async function isR2Enabled(): Promise<boolean> {
  const now = Date.now();
  if (cachedR2Configured !== null && now - cachedR2CheckedAt < 60_000) {
    return cachedR2Configured;
  }
  try {
    const { data, error } = await supabase.functions.invoke('r2-storage', {
      body: { action: 'status' },
    });
    const enabled = Boolean(!error && data?.configured);
    cachedR2Configured = enabled;
    cachedR2CheckedAt = now;
    return enabled;
  } catch {
    return false;
  }
}

async function prepareBinaryPayload(
  uri: string
): Promise<{ binaryPayload: Uint8Array | Blob; sizeBytes: number; contentType: string }> {
  const compressed = await compressImage(uri);
  if (Platform.OS === 'web') {
    const blob = compressed.webBlob ?? (await (await fetch(compressed.uri)).blob());
    return { binaryPayload: blob, sizeBytes: blob.size, contentType: blob.type || 'image/jpeg' };
  }
  const base64 = await FileSystem.readAsStringAsync(compressed.uri, {
    encoding: 'base64',
  });
  const bytes = decodeBase64ToUint8Array(base64);
  return { binaryPayload: bytes, sizeBytes: bytes.byteLength, contentType: compressed.mimeType };
}

async function tryUploadToR2(params: {
  folder: 'report-images' | 'avatars' | 'company-logos';
  companyId: string;
  reportId?: string;
  fileName: string;
  contentType: string;
  binaryPayload: Uint8Array | Blob;
}): Promise<string | null> {
  const enabled = await isR2Enabled();
  if (!enabled) return null;

  const { data, error } = await supabase.functions.invoke('r2-storage', {
    body: {
      action: 'sign_upload',
      folder: params.folder,
      companyId: params.companyId,
      reportId: params.reportId,
      fileName: params.fileName,
      contentType: params.contentType,
    },
  });
  if (error || !data?.configured || !data?.uploadUrl || !data?.storagePath) {
    return null;
  }

  const putRes = await fetch(data.uploadUrl as string, {
    method: 'PUT',
    headers: { 'Content-Type': params.contentType },
    body: params.binaryPayload as BodyInit,
  });
  if (!putRes.ok) {
    throw new Error(`Cloudflare R2 upload failed (${putRes.status})`);
  }
  return data.storagePath as string;
}

async function signDownloadUrlsHybrid(
  bucket: 'report-images' | 'avatars' | 'company-logos',
  paths: string[]
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return map;

  const r2Paths = unique.filter((p) => p.startsWith(R2_PREFIX));
  const sbPaths = unique.filter((p) => !p.startsWith(R2_PREFIX));

  await Promise.all([
    (async () => {
      if (r2Paths.length === 0) return;
      const { data } = await supabase.functions.invoke('r2-storage', {
        body: { action: 'sign_downloads', paths: r2Paths },
      });
      const urls = (data?.urls ?? {}) as Record<string, string>;
      Object.assign(map, urls);
    })(),
    (async () => {
      if (sbPaths.length === 0) return;
      const { data } = await supabase.storage.from(bucket).createSignedUrls(sbPaths, 3600);
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) {
          map[item.path] = item.signedUrl;
        }
      }
    })(),
  ]);

  return map;
}

export async function uploadReportPhotoWithRetry(params: {
  companyId: string;
  reportId: string;
  photo: LocalPhotoDraft;
  onProgress?: (pct: number) => void;
  maxRetries?: number;
}): Promise<{ imagePath: string; fileSizeBytes: number }> {
  const { companyId, reportId, photo, onProgress, maxRetries = 3 } = params;
  onProgress?.(0.15);

  const { binaryPayload, sizeBytes, contentType } = await prepareBinaryPayload(photo.localUri);
  onProgress?.(0.45);

  const fileName = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  const storagePath = `${companyId}/${reportId}/${fileName}`;

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    onProgress?.(0.45 + attempt * 0.15);
    try {
      const r2Path = await tryUploadToR2({
        folder: 'report-images',
        companyId,
        reportId,
        fileName,
        contentType,
        binaryPayload,
      });
      if (r2Path) {
        onProgress?.(1);
        return { imagePath: r2Path, fileSizeBytes: sizeBytes };
      }

      const { error } = await supabase.storage
        .from('report-images')
        .upload(storagePath, binaryPayload, {
          contentType,
          upsert: false,
        });

      if (!error) {
        onProgress?.(1);
        return { imagePath: storagePath, fileSizeBytes: sizeBytes };
      }
      lastError = new Error(error.message);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Upload failed');
    }
    await new Promise((res) => setTimeout(res, 700 * attempt));
  }

  throw lastError ?? new Error('Image upload failed after retries');
}

export async function getSignedReportImageUrls(paths: string[]): Promise<Record<string, string>> {
  return signDownloadUrlsHybrid('report-images', paths);
}

export async function getSignedCompanyLogoUrl(path?: string | null): Promise<string | null> {
  if (!path) return null;
  const map = await signDownloadUrlsHybrid('company-logos', [path]);
  return map[path] ?? null;
}

export async function uploadProfileAvatar(params: {
  companyId: string;
  profileId: string;
  localUri: string;
}): Promise<string> {
  const { binaryPayload, contentType } = await prepareBinaryPayload(params.localUri);
  const fileName = `avatar_${Date.now()}.jpg`;

  const r2Path = await tryUploadToR2({
    folder: 'avatars',
    companyId: params.companyId,
    fileName,
    contentType,
    binaryPayload,
  });
  if (r2Path) return r2Path;

  const storagePath = `${params.companyId}/${params.profileId}/${fileName}`;
  const { error } = await supabase.storage
    .from('avatars')
    .upload(storagePath, binaryPayload, {
      contentType,
      upsert: true,
    });

  if (error) throw new Error(error.message);
  return storagePath;
}

export async function getSignedAvatarUrls(
  paths: (string | null | undefined)[]
): Promise<Record<string, string>> {
  const valid = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  return signDownloadUrlsHybrid('avatars', valid);
}

export async function uploadCompanyLogo(params: {
  companyId: string;
  localUri: string;
}): Promise<string> {
  const { binaryPayload, contentType } = await prepareBinaryPayload(params.localUri);
  const fileName = `logo_${Date.now()}.jpg`;

  const r2Path = await tryUploadToR2({
    folder: 'company-logos',
    companyId: params.companyId,
    fileName,
    contentType,
    binaryPayload,
  });
  if (r2Path) return r2Path;

  const storagePath = `${params.companyId}/${fileName}`;
  const { error } = await supabase.storage
    .from('company-logos')
    .upload(storagePath, binaryPayload, {
      contentType,
      upsert: true,
    });

  if (error) throw new Error(error.message);
  return storagePath;
}
