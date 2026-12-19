import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn() }));

import { formatPlanPrice } from '../lib/razorpay';

describe('Mobile Razorpay Pricing Formatter', () => {
  it('formats INR and USD plan amounts cleanly', () => {
    expect(formatPlanPrice(499, 'INR')).toBe('₹499');
    expect(formatPlanPrice(4990, 'INR')).toBe('₹4,990');
    expect(formatPlanPrice(79, 'USD')).toBe('$79');
  });
});
