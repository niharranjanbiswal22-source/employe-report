import { Linking } from 'react-native';
import { supabase } from './supabase';

export const DEFAULT_SUPPORT_WHATSAPP = '9556637112';

export function normalizeWhatsAppDigits(rawPhone?: string | null): string {
  const digits = String(rawPhone || DEFAULT_SUPPORT_WHATSAPP).replace(/\D/g, '');
  if (!digits) return `91${DEFAULT_SUPPORT_WHATSAPP}`;
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppSupportUrl(params: {
  phone?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  companyName?: string | null;
  companyCode?: string | null;
  subject?: string | null;
}): string {
  const waNumber = normalizeWhatsAppDigits(params.phone);
  const lines = [
    'Hello EMPLOYE REPORT Support,',
    params.name ? `Name: ${params.name}` : '',
    params.role ? `Role: ${params.role}` : '',
    params.companyName
      ? `Company: ${params.companyName}${params.companyCode ? ` (${params.companyCode})` : ''}`
      : '',
    params.email ? `Email: ${params.email}` : '',
    params.subject ? `Message: ${params.subject}` : 'Need help with EMPLOYE REPORT.',
  ].filter(Boolean);

  return `https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export async function fetchSupportWhatsappNumber(): Promise<string> {
  try {
    const { data } = await supabase
      .from('platform_settings')
      .select('setting_value')
      .eq('setting_key', 'support_contact')
      .maybeSingle();
    const wa = (data?.setting_value as { whatsapp?: string } | undefined)?.whatsapp;
    return wa?.trim() || DEFAULT_SUPPORT_WHATSAPP;
  } catch {
    return DEFAULT_SUPPORT_WHATSAPP;
  }
}

export async function openWhatsAppSupport(params: {
  phone?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | null;
  companyName?: string | null;
  companyCode?: string | null;
  subject?: string | null;
}): Promise<void> {
  const url = buildWhatsAppSupportUrl(params);
  await Linking.openURL(url);
}
