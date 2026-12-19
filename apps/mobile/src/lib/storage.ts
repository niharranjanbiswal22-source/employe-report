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

export async function compressImage(uri: string): Promise<{ uri: string; mimeType: string }> {
  if (Platform.OS === 'web') {
    return { uri, mimeType: 'image/jpeg' };
  }
  const manipulated = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: 1400 } }],
    { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG }
  );
  return { uri: manipulated.uri, mimeType: 'image/jpeg' };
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

  const compressed = await compressImage(photo.localUri);
  onProgress?.(0.4);

  let binaryPayload: Uint8Array | Blob;
  let sizeBytes = 0;

  if (Platform.OS === 'web') {
    const resp = await fetch(compressed.uri);
    const blob = await resp.blob();
    binaryPayload = blob;
    sizeBytes = blob.size;
  } else {
    const base64 = await FileSystem.readAsStringAsync(compressed.uri, {
      encoding: 'base64',
    });
    const bytes = decodeBase64ToUint8Array(base64);
    binaryPayload = bytes;
    sizeBytes = bytes.byteLength;
  }

  const fileName = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  const storagePath = `${companyId}/${reportId}/${fileName}`;

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    onProgress?.(0.4 + attempt * 0.15);
    const { error } = await supabase.storage
      .from('report-images')
      .upload(storagePath, binaryPayload, {
        contentType: compressed.mimeType,
        upsert: false,
      });

    if (!error) {
      onProgress?.(1);
      return { imagePath: storagePath, fileSizeBytes: sizeBytes };
    }
    lastError = new Error(error.message);
    await new Promise((res) => setTimeout(res, 700 * attempt));
  }

  throw lastError ?? new Error('Image upload failed after retries');
}

export async function getSignedReportImageUrls(paths: string[]): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  if (paths.length === 0) return map;

  const { data } = await supabase.storage.from('report-images').createSignedUrls(paths, 3600);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) {
      map[item.path] = item.signedUrl;
    }
  }
  return map;
}

export async function getSignedCompanyLogoUrl(path?: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from('company-logos').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

export async function uploadProfileAvatar(params: {
  companyId: string;
  profileId: string;
  localUri: string;
}): Promise<string> {
  const compressed = await compressImage(params.localUri);
  let binaryPayload: Uint8Array | Blob;

  if (Platform.OS === 'web') {
    const resp = await fetch(compressed.uri);
    binaryPayload = await resp.blob();
  } else {
    const base64 = await FileSystem.readAsStringAsync(compressed.uri, {
      encoding: 'base64',
    });
    binaryPayload = decodeBase64ToUint8Array(base64);
  }

  const storagePath = `${params.companyId}/${params.profileId}/avatar_${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from('avatars')
    .upload(storagePath, binaryPayload, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (error) throw new Error(error.message);
  return storagePath;
}

export async function getSignedAvatarUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const valid = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const map: Record<string, string> = {};
  if (valid.length === 0) return map;

  const { data } = await supabase.storage.from('avatars').createSignedUrls(valid, 3600);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) {
      map[item.path] = item.signedUrl;
    }
  }
  return map;
}

export async function uploadCompanyLogo(params: {
  companyId: string;
  localUri: string;
}): Promise<string> {
  const compressed = await compressImage(params.localUri);
  let binaryPayload: Uint8Array | Blob;

  if (Platform.OS === 'web') {
    const resp = await fetch(compressed.uri);
    binaryPayload = await resp.blob();
  } else {
    const base64 = await FileSystem.readAsStringAsync(compressed.uri, {
      encoding: 'base64',
    });
    binaryPayload = decodeBase64ToUint8Array(base64);
  }

  const storagePath = `${params.companyId}/logo_${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from('company-logos')
    .upload(storagePath, binaryPayload, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (error) throw new Error(error.message);
  return storagePath;
}
