import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const companyRegisterSchema = z
  .object({
    companyName: z.string().trim().min(2, 'Company name is required'),
    companyEmail: z.string().trim().email('Valid company email is required'),
    companyPhone: z.string().trim().min(7, 'Valid company phone is required'),
    address: z.string().trim().min(5, 'Company address is required'),
    city: z.string().trim().min(2, 'City is required'),
    state: z.string().trim().min(2, 'State is required'),
    country: z.string().trim().min(2, 'Country is required'),
    website: z.string().trim().optional(),
    adminFullName: z.string().trim().min(2, 'Admin full name is required'),
    adminEmail: z.string().trim().email('Valid admin email is required'),
    adminPhone: z.string().trim().min(7, 'Admin mobile number is required'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string().min(8, 'Confirm your password'),
    acceptTerms: z.boolean().refine((v) => v === true, 'You must accept the Terms & Conditions'),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export const employeeRegisterSchema = z
  .object({
    companyName: z.string().trim().min(2, 'Enter your Company Name'),
    fullName: z.string().trim().min(2, 'Full name is required'),
    email: z.string().trim().email('Valid email address is required'),
    phone: z.string().trim().min(7, 'Valid mobile number is required'),
    departmentId: z.string().optional(),
    designation: z.string().trim().min(2, 'Designation is required'),
    employeeId: z.string().trim().optional(),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string().min(8, 'Confirm your password'),
    acceptTerms: z.boolean().refine((v) => v === true, 'You must accept the Terms & Conditions'),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export const dailyReportSchema = z.object({
  report_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
    .refine((val) => val <= getLocalDateStr(), {
      message: 'Future dates are not allowed. Select today or a past date.',
    }),
  report_title: z.string().trim().optional().default(''),
  work_category: z.string().trim().optional().default(''),
  work_summary: z.string().trim().min(1, 'Work Summary is required'),
  work_description: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  customer_name: z.string().optional(),
  contact_person: z.string().optional(),
  customer_phone: z.string().optional(),
  visit_address: z.string().optional(),
  visit_purpose: z.string().optional(),
  products_discussed: z.string().optional(),
  meeting_summary: z.string().optional(),
  business_opportunity: z.string().optional(),
  order_received: z.boolean().default(false),
  order_value: z.string().optional(),
  followup_required: z.boolean().default(false),
  followup_date: z.string().optional(),
  daily_target: z.string().optional(),
  achievement: z.string().optional(),
  pending_work: z.string().optional(),
  challenges: z.string().optional(),
  tomorrow_plan: z.string().optional(),
  additional_notes: z.string().optional(),
});

export function calculateDurationMinutes(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const m1 = /^(\d{1,2}):(\d{2})$/.exec(start.trim());
  const m2 = /^(\d{1,2}):(\d{2})$/.exec(end.trim());
  if (!m1 || !m2) return null;
  const startMin = Number(m1[1]) * 60 + Number(m1[2]);
  const endMin = Number(m2[1]) * 60 + Number(m2[2]);
  if (endMin < startMin) return null;
  return endMin - startMin;
}

export function formatDurationLabel(minutes?: number | null): string {
  if (minutes === null || minutes === undefined || minutes < 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function getPasswordStrength(password: string): {
  score: number;
  label: 'Weak' | 'Fair' | 'Strong';
} {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  if (score <= 1) return { score, label: 'Weak' };
  if (score <= 3) return { score, label: 'Fair' };
  return { score, label: 'Strong' };
}

export function validateImageAttachment(params: {
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  maxSizeMb: number;
}): { valid: boolean; reason?: string } {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (params.mimeType && !allowed.includes(params.mimeType.toLowerCase())) {
    return { valid: false, reason: 'Only JPG, JPEG, PNG, and WEBP images are supported.' };
  }
  if (params.fileSizeBytes && params.fileSizeBytes > params.maxSizeMb * 1024 * 1024) {
    return { valid: false, reason: `Image exceeds the ${params.maxSizeMb} MB limit.` };
  }
  return { valid: true };
}

export function generateIdempotencyToken(): string {
  return `rpt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function isValidSixDigitOtp(otp: string): boolean {
  return /^\d{6}$/.test(otp.trim());
}

export function getLocalDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
