export type UserRole = 'super_admin' | 'company_admin' | 'employee';
export type CompanyStatus = 'pending' | 'active' | 'rejected' | 'suspended' | 'deactivated';
export type ProfileStatus = 'pending_approval' | 'active' | 'blocked' | 'rejected' | 'deactivated';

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
  instagram_url?: string | null;
  facebook_url?: string | null;
  linkedin_url?: string | null;
  youtube_url?: string | null;
  other_links?: Array<{ label: string; url: string }> | null;
  logo_url: string | null;
  notice_title?: string | null;
  notice_message?: string | null;
  notice_updated_at?: string | null;
  banner_media_path?: string | null;
  banner_media_type?: 'image' | 'video' | null;
  status: CompanyStatus;
  rejection_reason: string | null;
  created_at: string;
  approved_at: string | null;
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
  designation: string | null;
  status: ProfileStatus;
  email_verified: boolean;
  last_login_at: string | null;
  created_at: string;
  companies?: Company | null;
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
  is_active?: boolean;
}

export interface GatewayConfig {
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
  subscription_id: string | null;
  initiated_by: string | null;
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
  notes: Record<string, unknown>;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string;
  companies?: { company_name: string; company_code: string | null } | null;
}

export interface Subscription {
  id: string;
  company_id: string;
  plan_name: string;
  status: string;
  start_date: string;
  end_date: string;
  employee_limit: number;
  storage_limit_mb: number;
  companies?: { company_name: string; company_code: string | null };
}

export interface AuditLog {
  id: string;
  company_id: string | null;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface SupportRequest {
  id: string;
  company_id: string | null;
  user_id: string | null;
  subject: string;
  message: string;
  priority: string;
  status: string;
  admin_notes: string | null;
  created_at: string;
  companies?: { company_name: string } | null;
  profiles?: { full_name: string; email: string } | null;
}
