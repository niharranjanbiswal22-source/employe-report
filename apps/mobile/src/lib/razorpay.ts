import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

export interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export class RazorpayCheckoutError extends Error {
  razorpayPaymentId?: string;
  constructor(message: string, razorpayPaymentId?: string) {
    super(message);
    this.name = 'RazorpayCheckoutError';
    this.razorpayPaymentId = razorpayPaymentId;
  }
}

export function formatPlanPrice(amount: number, currency = 'INR'): string {
  const cur = (currency || 'INR').toUpperCase();
  const symbol = cur === 'INR' ? '₹' : cur === 'USD' ? '$' : `${cur} `;
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function loadRazorpayWebScript(): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  const win = window as unknown as { Razorpay?: unknown };
  if (win.Razorpay) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(win.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.setAttribute('data-razorpay-checkout', 'true');
    script.onload = () => resolve(Boolean(win.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export async function openRazorpayWebCheckout(params: {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  companyName: string;
  description: string;
  prefill: { name: string; email: string; contact?: string };
}): Promise<RazorpaySuccessPayload> {
  const loaded = await loadRazorpayWebScript();
  const win = window as unknown as {
    Razorpay?: new (opts: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: unknown) => void) => void;
    };
  };

  if (!loaded || !win.Razorpay) {
    throw new Error('Unable to load Razorpay Checkout SDK. Check your internet connection.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const RazorpayCtor = win.Razorpay!;
    const instance = new RazorpayCtor({
      key: params.keyId,
      amount: params.amountPaise,
      currency: params.currency,
      name: 'EMPLOYE REPORT',
      description: params.description,
      order_id: params.orderId,
      prefill: params.prefill,
      theme: { color: '#102B50' },
      handler: (response: RazorpaySuccessPayload) => {
        if (settled) return;
        settled = true;
        resolve(response);
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          reject(new Error('Payment window closed before completing payment.'));
        },
      },
    });

    instance.on('payment.failed', (resp: unknown) => {
      if (settled) return;
      settled = true;
      const errObj = resp as {
        error?: { description?: string; reason?: string; metadata?: { payment_id?: string } };
      };
      const desc =
        errObj?.error?.description ||
        errObj?.error?.reason ||
        'Payment failed in Razorpay checkout.';
      const paymentId = errObj?.error?.metadata?.payment_id;
      reject(new RazorpayCheckoutError(desc, paymentId));
    });

    instance.open();
  });
}

export async function openRazorpayPaymentLink(url: string): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    // Navigate in the same tab so popup blockers never block Razorpay Hosted Checkout
    // and callback_url returns straight back to /subscription with payment_link_id.
    window.location.assign(url);
    return;
  }
  await WebBrowser.openBrowserAsync(url);
}
