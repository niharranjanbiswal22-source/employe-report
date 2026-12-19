import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' }, Linking: { openURL: vi.fn() } }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: {} }));

import { formatPlanPrice } from '../lib/razorpay';
import { buildWhatsAppSupportUrl, normalizeWhatsAppDigits } from '../lib/support';

describe('Mobile Razorpay & WhatsApp Support Helpers', () => {
  it('formats INR and USD plan amounts cleanly', () => {
    expect(formatPlanPrice(1, 'INR')).toBe('₹1');
    expect(formatPlanPrice(499, 'INR')).toBe('₹499');
    expect(formatPlanPrice(4990, 'INR')).toBe('₹4,990');
    expect(formatPlanPrice(79, 'USD')).toBe('$79');
  });

  it('builds valid wa.me WhatsApp support link for 9556637112', () => {
    expect(normalizeWhatsAppDigits('9556637112')).toBe('919556637112');
    const url = buildWhatsAppSupportUrl({
      phone: '9556637112',
      name: 'Rajesh',
      companyName: 'Strongmate',
      companyCode: 'SMC001',
    });
    expect(url.startsWith('https://wa.me/919556637112?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('SMC001');
  });
});
