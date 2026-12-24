export type UserRole = 'super_admin' | 'company_admin' | 'employee';
export type CompanyStatus = 'pending' | 'active' | 'rejected' | 'suspended' | 'deactivated';
export type ProfileStatus = 'pending_approval' | 'active' | 'blocked' | 'rejected' | 'deactivated';
export type ReportStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'reviewed'
  | 'correction_requested'
  | 'resubmitted';

export interface CompanyOtherLink {
  label: string;
  url: string;
}

export interface Company {
  id: string;
  company_code: string | null;
  company_name: string;
  company_email: string;
  company_phone: string;
  address: string;
  city: string;
  state: string;
  country: string;
  website: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  linkedin_url: string | null;
  youtube_url: string | null;
  other_links: CompanyOtherLink[] | null;
  logo_url: string | null;
  notice_title: string | null;
  notice_message: string | null;
  notice_updated_at: string | null;
  banner_media_path: string | null;
  banner_media_type: 'image' | 'video' | null;
  status: CompanyStatus;
  rejection_reason: string | null;
  auto_approve_employees: boolean;
  require_gps: boolean;
  require_photo: boolean;
  max_images_per_report: number;
  max_image_size_mb: number;
  working_days: number[];
  weekly_holidays: number[];
  submission_deadline: string;
  allow_report_edit_after_submit: boolean;
  created_at: string;
  approved_at: string | null;
}

export interface Department {
  id: string;
  company_id: string;
  department_name: string;
  description: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  auth_user_id: string;
  company_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  employee_id: string | null;
  role: UserRole;
  department_id: string | null;
  designation: string | null;
  status: ProfileStatus;
  email_verified: boolean;
  joining_date: string | null;
  last_login_at: string | null;
  avatar_url?: string | null;
  notification_preferences: {
    push: boolean;
    in_app: boolean;
    email: boolean;
    daily_reminder: boolean;
  };
  created_at: string;
  companies?: Company | null;
  departments?: Department | null;
}

export interface ReportTemplate {
  id: string;
  company_id: string | null;
  template_name: string;
  target_role_type: string;
  description: string | null;
  fields_config: {
    sections?: string[];
    required_fields?: string[];
    labels?: Record<string, string>;
  };
  is_active: boolean;
}

export interface ReportImage {
  id: string;
  company_id: string;
  report_id: string;
  image_path: string;
  description: string | null;
  file_size_bytes: number | null;
  mime_type: string | null;
  uploaded_at: string;
  signedUrl?: string;
}

export interface ReportReview {
  id: string;
  company_id: string;
  report_id: string;
  admin_id: string;
  comments: string;
  review_status: 'under_review' | 'reviewed' | 'correction_requested';
  created_at: string;
  profiles?: { full_name: string; designation: string | null } | null;
}

export interface ReportVersion {
  id: string;
  report_id: string;
  version_number: number;
  previous_data: Record<string, unknown>;
  changed_by: string | null;
  changed_at: string;
}

export interface Report {
  id: string;
  report_code: string | null;
  company_id: string;
  employee_id: string;
  template_id: string | null;
  client_submission_token: string | null;
  report_date: string;
  report_title: string;
  work_category: string;
  work_summary: string;
  work_description: string | null;
  start_time: string | null;
  end_time: string | null;
  total_duration_minutes: number | null;
  customer_name: string | null;
  contact_person: string | null;
  customer_phone: string | null;
  visit_address: string | null;
  visit_purpose: string | null;
  products_discussed: string | null;
  meeting_summary: string | null;
  business_opportunity: string | null;
  order_received: boolean;
  order_value: number | null;
  followup_required: boolean;
  followup_date: string | null;
  daily_target: string | null;
  achievement: string | null;
  pending_work: string | null;
  challenges: string | null;
  tomorrow_plan: string | null;
  additional_notes: string | null;
  latitude: number | null;
  longitude: number | null;
  location_address: string | null;
  location_captured_at: string | null;
  status: ReportStatus;
  submitted_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  profiles?: {
    full_name: string;
    employee_id: string | null;
    designation: string | null;
    department_id: string | null;
    departments?: { department_name: string } | null;
  } | null;
  report_images?: ReportImage[];
  report_reviews?: ReportReview[];
}

export interface NotificationItem {
  id: string;
  company_id: string | null;
  user_id: string;
  title: string;
  message: string;
  type: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

export interface ComplianceRow {
  employee_profile_id: string;
  employee_name: string;
  employee_code: string | null;
  department_name: string;
  required_days: number;
  submitted_days: number;
  leave_days: number;
  compliance_percent: number;
}

export interface SubscriptionPlan {
  id: string;
  plan_code: 'FREE_TRIAL' | 'BASIC' | 'BUSINESS' | 'ENTERPRISE';
  plan_name: string;
  description: string | null;
  price_monthly: number;
  price_yearly: number;
  employee_limit: number;
  storage_limit_mb: number;
  trial_days: number;
  max_company_admins: number;
  features?: string[];
  is_active?: boolean;
}

export interface CompanySubscription {
  id: string;
  company_id: string;
  plan_name: string;
  status: string;
  start_date: string;
  end_date: string;
  employee_limit: number;
  storage_limit_mb: number;
}

export interface PaymentGatewayPublicConfig {
  enabled: boolean;
  allow_self_serve: boolean;
  currency: string;
  key_id: string;
  gateway_mode: string;
  checkout_mode?: 'payment_link' | 'checkout';
  secret_configured?: boolean;
  intro_first_month_enabled?: boolean;
  intro_first_month_price?: number;
  support_whatsapp?: string;
}

export interface PaymentTransaction {
  id: string;
  company_id: string;
  initiated_by?: string | null;
  plan_code: string;
  billing_cycle: 'monthly' | 'yearly' | 'custom';
  provider: 'razorpay' | 'razorpay_link' | 'manual';
  currency: string;
  amount_paise: number;
  amount_display: number;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_payment_link_id: string | null;
  razorpay_payment_link_url: string | null;
  status: 'created' | 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled';
  receipt: string;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string;
}
