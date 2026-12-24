import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo-print', () => ({ printAsync: vi.fn(), printToFileAsync: vi.fn() }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }));
vi.mock('expo-file-system', () => ({ File: vi.fn(), Paths: { cache: '' } }));

import {
  calculateDurationMinutes,
  companyRegisterSchema,
  dailyReportSchema,
  employeeRegisterSchema,
  formatDurationLabel,
  generateIdempotencyToken,
  getPasswordStrength,
  isValidSixDigitOtp,
  loginSchema,
  validateImageAttachment,
} from '../lib/validation';
import { buildReportsExcelRows, buildSingleReportPdfHtml } from '../lib/exports';
import { Company, Report } from '../types/database';

describe('Validation & Security Helpers', () => {
  it('enforces minimum 8 character password on login', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: '123' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'StrongPass!1' }).success).toBe(true);
  });

  it('validates company registration & terms acceptance', () => {
    const valid = companyRegisterSchema.safeParse({
      companyName: 'Strongmate Chemicals Pvt. Ltd.',
      companyEmail: 'info@strongmatechemicals.com',
      companyPhone: '+91 9876543210',
      address: 'Plot 42, Industrial Area',
      city: 'Ahmedabad',
      state: 'Gujarat',
      country: 'India',
      website: 'https://strongmatechemicals.com/',
      adminFullName: 'Rajesh Patel',
      adminEmail: 'rajesh@strongmatechemicals.com',
      adminPhone: '+91 9876543211',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      acceptTerms: true,
    });
    expect(valid.success).toBe(true);
  });

  it('rejects mismatched passwords on employee registration', () => {
    const res = employeeRegisterSchema.safeParse({
      companyName: 'Strongmate Chemicals Pvt. Ltd.',
      fullName: 'Amit Shah',
      email: 'amit@strongmatechemicals.com',
      phone: '9876543210',
      designation: 'Sales Executive',
      password: 'Password@123',
      confirmPassword: 'Password@999',
      acceptTerms: true,
    });
    expect(res.success).toBe(false);
  });

  it('validates daily report with only Work Summary compulsory', () => {
    expect(
      dailyReportSchema.safeParse({
        report_date: '2026-12-18',
        work_summary: 'cf',
      }).success
    ).toBe(true);

    expect(
      dailyReportSchema.safeParse({
        report_date: '2026-12-18',
        work_summary: '   ',
      }).success
    ).toBe(false);

    expect(
      dailyReportSchema.safeParse({
        report_date: '18-12-2026',
        work_summary: 'ok',
      }).success
    ).toBe(false);

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    expect(
      dailyReportSchema.safeParse({
        report_date: tomorrowStr,
        work_summary: 'future test',
      }).success
    ).toBe(false);
  });

  it('calculates duration minutes & formats labels cleanly', () => {
    expect(calculateDurationMinutes('09:30', '18:00')).toBe(510);
    expect(formatDurationLabel(510)).toBe('8h 30m');
    expect(calculateDurationMinutes('18:00', '09:00')).toBeNull();
  });

  it('evaluates password strength levels', () => {
    expect(getPasswordStrength('abc').label).toBe('Weak');
    expect(getPasswordStrength('Abcdefg1').label).toBe('Fair');
    expect(getPasswordStrength('Abcdefg1!').label).toBe('Strong');
  });

  it('validates allowed image mime types and max file size', () => {
    expect(
      validateImageAttachment({ mimeType: 'image/jpeg', fileSizeBytes: 1024 * 1024, maxSizeMb: 5 })
        .valid
    ).toBe(true);
    expect(
      validateImageAttachment({ mimeType: 'application/pdf', fileSizeBytes: 1000, maxSizeMb: 5 })
        .valid
    ).toBe(false);
    expect(
      validateImageAttachment({ mimeType: 'image/png', fileSizeBytes: 8 * 1024 * 1024, maxSizeMb: 5 })
        .valid
    ).toBe(false);
  });

  it('generates distinct idempotency tokens for duplicate-submission protection', () => {
    const t1 = generateIdempotencyToken();
    const t2 = generateIdempotencyToken();
    expect(t1).not.toBe(t2);
  });

  it('validates 6-digit EmailJS OTP codes', () => {
    expect(isValidSixDigitOtp('123456')).toBe(true);
    expect(isValidSixDigitOtp(' 908172 ')).toBe(true);
    expect(isValidSixDigitOtp('12345')).toBe(false);
    expect(isValidSixDigitOtp('12ab56')).toBe(false);
  });
});

describe('PDF & Excel Export Builders', () => {
  const sampleCompany: Company = {
    id: 'c1',
    company_code: 'SMC001',
    company_name: 'Strongmate Chemicals Pvt. Ltd.',
    company_email: 'info@strongmatechemicals.com',
    company_phone: '+91 9999999999',
    address: 'Plot 12, GIDC',
    city: 'Vadodara',
    state: 'Gujarat',
    country: 'India',
    website: 'https://strongmatechemicals.com/',
    instagram_url: null,
    facebook_url: null,
    linkedin_url: null,
    youtube_url: null,
    other_links: [],
    logo_url: null,
    notice_title: null,
    notice_message: null,
    notice_updated_at: null,
    banner_media_path: null,
    banner_media_type: null,
    status: 'active',
    rejection_reason: null,
    auto_approve_employees: false,
    require_gps: false,
    require_photo: false,
    max_images_per_report: 5,
    max_image_size_mb: 5,
    working_days: [1, 2, 3, 4, 5, 6],
    weekly_holidays: [7],
    submission_deadline: '21:00:00',
    allow_report_edit_after_submit: false,
    created_at: '2026-12-01T00:00:00Z',
    approved_at: '2026-12-01T00:00:00Z',
  };

  const sampleReport: Report = {
    id: 'r1',
    report_code: 'RPT-20261218-00001',
    company_id: 'c1',
    employee_id: 'e1',
    template_id: null,
    client_submission_token: 'tok1',
    report_date: '2026-12-18',
    report_title: 'Industrial Solvent Demo',
    work_category: 'Field Visit',
    work_summary: 'Demonstrated Strongmate cleaner batch <script>alert(1)</script>',
    work_description: 'Full on-site demo completed.',
    start_time: '09:30',
    end_time: '17:30',
    total_duration_minutes: 480,
    customer_name: 'Apex Coatings',
    contact_person: 'Mr. Mehta',
    customer_phone: '9876500000',
    visit_address: 'Phase II, Vatva',
    visit_purpose: 'Product Trial',
    products_discussed: 'SM-400 Degreaser',
    meeting_summary: 'Positive feedback',
    business_opportunity: '500L monthly order',
    order_received: true,
    order_value: 75000,
    followup_required: true,
    followup_date: '2026-12-22',
    daily_target: '3 visits',
    achievement: '3 visits completed, 1 order booked',
    pending_work: 'Send invoice',
    challenges: null,
    tomorrow_plan: 'Visit Surat dealers',
    additional_notes: null,
    latitude: 23.0225,
    longitude: 72.5714,
    location_address: 'Ahmedabad, Gujarat',
    location_captured_at: '2026-12-18T10:00:00Z',
    status: 'reviewed',
    submitted_at: '2026-12-18T17:45:00Z',
    reviewed_at: '2026-12-18T18:10:00Z',
    created_at: '2026-12-18T17:40:00Z',
    updated_at: '2026-12-18T18:10:00Z',
    profiles: {
      full_name: 'Kiran Desai',
      employee_id: 'EMP001',
      designation: 'Sales Executive',
      department_id: 'd1',
      departments: { department_name: 'Sales' },
    },
  };

  it('builds escaped A4 PDF HTML containing company and report details', () => {
    const html = buildSingleReportPdfHtml({ report: sampleReport, company: sampleCompany });
    expect(html).toContain('Strongmate Chemicals Pvt. Ltd.');
    expect(html).toContain('RPT-20261218-00001');
    expect(html).toContain('Kiran Desai');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('maps report records to Excel export columns', () => {
    const rows = buildReportsExcelRows([sampleReport]);
    expect(rows).toHaveLength(1);
    expect(rows[0]['Employee Name']).toBe('Kiran Desai');
    expect(rows[0]['Employee ID']).toBe('EMP001');
    expect(rows[0]['Customer Name']).toBe('Apex Coatings');
    expect(rows[0].Status).toBe('REVIEWED');
  });
});
