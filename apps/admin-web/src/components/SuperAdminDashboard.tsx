import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Building2,
  Clock,
  CheckCircle2,
  PauseCircle,
  Users,
  CreditCard,
  BarChart3,
  ShieldAlert,
  LifeBuoy,
  Settings,
  LogOut,
  Search,
  Menu,
  X,
  Bell,
  KeyRound,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Copy,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { extractEdgeFunctionError, supabase } from '../lib/supabase';
import {
  AuditLog,
  Company,
  GatewayConfig,
  PaymentTransaction,
  Profile,
  Subscription,
  SubscriptionPlan,
  SupportRequest,
} from '../types/database';
import { buildCompanyPaymentRows, formatCurrencyAmount, summarizeTransactions } from '../lib/billing';
import { ConfirmDialog } from './ConfirmDialog';
import { CompanyDetailsModal } from './CompanyDetailsModal';

type NavKey =
  | 'overview'
  | 'companies'
  | 'pending'
  | 'active'
  | 'suspended'
  | 'users'
  | 'subscriptions'
  | 'analytics'
  | 'audit'
  | 'support'
  | 'settings';

interface SuperAdminDashboardProps {
  profile: Profile;
  onLogout: () => void;
}

const CHART_COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#DC2626', '#64748B'];

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  profile,
  onLogout,
}) => {
  const [activeNav, setActiveNav] = useState<NavKey>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig>({
    enabled: true,
    allow_self_serve: true,
    currency: 'INR',
    key_id: '',
    gateway_mode: 'live',
    checkout_mode: 'payment_link',
    secret_configured: false,
    intro_first_month_enabled: true,
    intro_first_month_price: 1,
    support_whatsapp: '9556637112',
  });
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [savingGateway, setSavingGateway] = useState(false);
  const [txBusyId, setTxBusyId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [supportRequests, setSupportRequests] = useState<SupportRequest[]>([]);
  const [reportStats, setReportStats] = useState<{
    total: number;
    today: number;
    monthlySeries: { month: string; reports: number }[];
  }>({ total: 0, today: 0, monthlySeries: [] });

  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    action: string;
    title: string;
    message: string;
    confirmLabel: string;
    variant: 'primary' | 'danger' | 'warning';
    requireReason?: boolean;
    targetId: string;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Platform Settings & Broadcast state
  const [trialDaysSetting, setTrialDaysSetting] = useState('14');
  const [maxImagesSetting, setMaxImagesSetting] = useState('5');
  const [maxSizeMbSetting, setMaxSizeMbSetting] = useState('5');
  const [emailjsServiceId, setEmailjsServiceId] = useState('');
  const [emailjsTemplateId, setEmailjsTemplateId] = useState('');
  const [emailjsPublicKey, setEmailjsPublicKey] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const todayStr = new Date().toISOString().slice(0, 10);
      const [
        { data: compData },
        { data: userData },
        { data: planData },
        { data: subData },
        { data: auditData },
        { data: supData },
        { data: rptData },
        { data: settingsData },
      ] = await Promise.all([
        supabase.from('companies').select('*').order('created_at', { ascending: false }),
        supabase
          .from('profiles')
          .select('*, companies(company_name, company_code)')
          .order('created_at', { ascending: false }),
        supabase.from('subscription_plans').select('*').order('price_monthly'),
        supabase
          .from('subscriptions')
          .select('*, companies(company_name, company_code)')
          .order('created_at', { ascending: false }),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(150),
        supabase
          .from('support_requests')
          .select('*, companies(company_name), profiles(full_name, email)')
          .order('created_at', { ascending: false }),
        supabase.from('reports').select('id, report_date, status').neq('status', 'draft'),
        supabase.from('platform_settings').select('*'),
      ]);

      const { data: billingRes } = await supabase.functions.invoke('razorpay-payments', {
        body: { action: 'get_billing_overview' },
      });

      setCompanies((compData ?? []) as Company[]);
      setUsers((userData ?? []) as Profile[]);
      setPlans((planData ?? []) as SubscriptionPlan[]);
      setSubscriptions((subData ?? []) as Subscription[]);
      if (billingRes?.gateway) setGatewayConfig(billingRes.gateway as GatewayConfig);
      if (billingRes?.transactions) {
        setTransactions(billingRes.transactions as PaymentTransaction[]);
      }
      setAuditLogs((auditData ?? []) as AuditLog[]);
      setSupportRequests((supData ?? []) as SupportRequest[]);

      const allReports = rptData ?? [];
      const todayCount = allReports.filter((r) => r.report_date === todayStr).length;
      const monthCounts = new Map<string, number>();
      allReports.forEach((r) => {
        const key = String(r.report_date).slice(0, 7);
        monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
      });
      const monthlySeries = Array.from(monthCounts.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-6)
        .map(([month, reports]) => ({ month, reports }));

      setReportStats({
        total: allReports.length,
        today: todayCount,
        monthlySeries,
      });

      const settingsMap = new Map((settingsData ?? []).map((s) => [s.setting_key, s.setting_value]));
      const td = settingsMap.get('default_trial_days') as { days?: number } | undefined;
      const img = settingsMap.get('default_image_limits') as
        | { max_images_per_report?: number; max_image_size_mb?: number }
        | undefined;
      const ejs = settingsMap.get('emailjs_config') as
        | { service_id?: string; template_id?: string; public_key?: string }
        | undefined;
      if (td?.days) setTrialDaysSetting(String(td.days));
      if (img?.max_images_per_report) setMaxImagesSetting(String(img.max_images_per_report));
      if (img?.max_image_size_mb) setMaxSizeMbSetting(String(img.max_image_size_mb));
      if (ejs?.service_id) setEmailjsServiceId(ejs.service_id);
      if (ejs?.template_id) setEmailjsTemplateId(ejs.template_id);
      if (ejs?.public_key) setEmailjsPublicKey(ejs.public_key);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const stats = useMemo(() => {
    return {
      totalCompanies: companies.length,
      activeCompanies: companies.filter((c) => c.status === 'active').length,
      pendingCompanies: companies.filter((c) => c.status === 'pending').length,
      rejectedCompanies: companies.filter((c) => c.status === 'rejected').length,
      suspendedCompanies: companies.filter((c) => c.status === 'suspended').length,
      totalEmployees: users.filter((u) => u.role === 'employee').length,
      totalAdmins: users.filter((u) => u.role === 'company_admin').length,
    };
  }, [companies, users]);

  const adminByCompany = useMemo(() => {
    const map = new Map<string, Profile>();
    users
      .filter((u) => u.role === 'company_admin' && u.company_id)
      .forEach((u) => {
        if (u.company_id && !map.has(u.company_id)) map.set(u.company_id, u);
      });
    return map;
  }, [users]);

  const filteredCompanies = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return companies.filter((c) => {
      if (activeNav === 'pending' && c.status !== 'pending') return false;
      if (activeNav === 'active' && c.status !== 'active') return false;
      if (activeNav === 'suspended' && c.status !== 'suspended') return false;
      if (!q) return true;
      return (
        c.company_name.toLowerCase().includes(q) ||
        (c.company_code ?? '').toLowerCase().includes(q) ||
        c.company_email.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    });
  }, [companies, activeNav, searchTerm]);

  const promptCompanyAction = (action: string, company: Company) => {
    const config: Record<
      string,
      { title: string; message: string; label: string; variant: 'primary' | 'danger' | 'warning'; reason?: boolean }
    > = {
      approve_company: {
        title: `Approve ${company.company_name}?`,
        message: 'This will activate the company workspace, activate the Company Admin account, and generate a unique Company Code.',
        label: 'Approve Company',
        variant: 'primary',
      },
      reject_company: {
        title: `Reject ${company.company_name}?`,
        message: 'Please provide a reason for rejecting this company registration.',
        label: 'Reject Company',
        variant: 'danger',
        reason: true,
      },
      suspend_company: {
        title: `Suspend ${company.company_name}?`,
        message: 'All active sessions will be revoked and workspace access paused until reactivated.',
        label: 'Suspend',
        variant: 'warning',
      },
      reactivate_company: {
        title: `Reactivate ${company.company_name}?`,
        message: 'Workspace access will be restored for this company and its users.',
        label: 'Reactivate',
        variant: 'primary',
      },
      deactivate_company: {
        title: `Deactivate ${company.company_name}?`,
        message: 'All active sessions will be revoked and the company marked deactivated.',
        label: 'Deactivate',
        variant: 'danger',
      },
    };
    const c = config[action];
    if (!c) return;
    setConfirmState({
      open: true,
      action,
      title: c.title,
      message: c.message,
      confirmLabel: c.label,
      variant: c.variant,
      requireReason: c.reason,
      targetId: company.id,
    });
  };

  const executeConfirmedAction = async (reason?: string) => {
    if (!confirmState) return;
    setActionBusy(true);
    try {
      if (confirmState.action === 'revoke_user_sessions') {
        const { data, error } = await supabase.functions.invoke('admin-actions', {
          body: { action: 'revoke_user_sessions', profileId: confirmState.targetId },
        });
        if (error || data?.error) {
          throw new Error(await extractEdgeFunctionError(error, data, 'Failed to revoke user sessions.'));
        }
        showToast('User sessions revoked globally.');
      } else if (confirmState.action === 'refund_payment') {
        const { data, error } = await supabase.functions.invoke('razorpay-payments', {
          body: {
            action: 'refund_payment',
            transactionId: confirmState.targetId,
            reason: reason || 'Refund issued by Super Admin.',
            cancelSubscription: true,
          },
        });
        if (error || data?.error) {
          throw new Error(await extractEdgeFunctionError(error, data, 'Refund failed'));
        }
        showToast(
          data?.refundId
            ? `Razorpay refund processed (${data.refundId}).`
            : 'Payment marked refunded and subscription cancelled.'
        );
      } else {
        const { data, error } = await supabase.functions.invoke('admin-actions', {
          body: {
            action: confirmState.action,
            companyId: confirmState.targetId,
            reason,
          },
        });
        if (error || data?.error) {
          throw new Error(await extractEdgeFunctionError(error, data, 'Action failed.'));
        }
        if (data?.company_code) {
          showToast(`Company approved! Generated Company Code: ${data.company_code}`);
        } else {
          showToast('Company status updated successfully.');
        }
      }
      setConfirmState(null);
      setSelectedCompany(null);
      await fetchAllData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const savePlanEdit = async (plan: SubscriptionPlan) => {
    const { data, error } = await supabase.functions.invoke('razorpay-payments', {
      body: {
        action: 'update_plan_full',
        planCode: plan.plan_code,
        planName: plan.plan_name,
        priceMonthly: plan.price_monthly,
        priceYearly: plan.price_yearly,
        employeeLimit: plan.employee_limit,
        storageLimitMb: plan.storage_limit_mb,
        trialDays: plan.trial_days,
        maxCompanyAdmins: plan.max_company_admins,
        isActive: plan.is_active ?? true,
      },
    });
    if (error || data?.error) {
      const msg = await extractEdgeFunctionError(error, data, 'Failed to save plan');
      showToast(msg);
    } else {
      showToast(`Saved ${plan.plan_name} configuration.`);
    }
    await fetchAllData();
  };

  const saveGatewaySettings = async () => {
    setSavingGateway(true);
    try {
      const { data, error } = await supabase.functions.invoke('razorpay-payments', {
        body: {
          action: 'update_gateway_settings',
          enabled: gatewayConfig.enabled,
          allowSelfServe: gatewayConfig.allow_self_serve,
          currency: gatewayConfig.currency,
          keyId: gatewayConfig.key_id,
          checkoutMode: gatewayConfig.checkout_mode || 'payment_link',
          introFirstMonthEnabled: gatewayConfig.intro_first_month_enabled ?? true,
          introFirstMonthPrice: gatewayConfig.intro_first_month_price ?? 1,
          supportWhatsapp: gatewayConfig.support_whatsapp || '9556637112',
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Failed to save Razorpay gateway settings');
        showToast(msg);
        return;
      }
      if (data?.gateway) setGatewayConfig(data.gateway as GatewayConfig);
      showToast('Razorpay Payment Gateway settings updated.');
    } finally {
      setSavingGateway(false);
    }
  };

  const syncTransactionStatus = async (txId: string) => {
    setTxBusyId(txId);
    try {
      const { data, error } = await supabase.functions.invoke('razorpay-payments', {
        body: { action: 'sync_transaction_status', transactionId: txId },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Sync failed');
        showToast(msg);
        return;
      }
      showToast(`Razorpay status synced: ${String(data?.status || 'checked').toUpperCase()}`);
      await fetchAllData();
    } finally {
      setTxBusyId(null);
    }
  };

  const savePlatformSettings = async () => {
    await Promise.all([
      supabase
        .from('platform_settings')
        .upsert({ setting_key: 'default_trial_days', setting_value: { days: Number(trialDaysSetting) || 14 } }, { onConflict: 'setting_key' }),
      supabase.from('platform_settings').upsert(
        {
          setting_key: 'default_image_limits',
          setting_value: {
            max_images_per_report: Number(maxImagesSetting) || 5,
            max_image_size_mb: Number(maxSizeMbSetting) || 5,
          },
        },
        { onConflict: 'setting_key' }
      ),
      supabase.from('platform_settings').upsert(
        {
          setting_key: 'emailjs_config',
          setting_value: {
            service_id: emailjsServiceId.trim(),
            template_id: emailjsTemplateId.trim(),
            public_key: emailjsPublicKey.trim(),
          },
        },
        { onConflict: 'setting_key' }
      ),
    ]);
    showToast('Platform & EmailJS OTP settings saved.');
  };

  const sendPlatformBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMsg.trim()) return;
    await supabase.functions.invoke('send-notification', {
      body: { event: 'platform_broadcast', title: broadcastTitle, message: broadcastMsg },
    });
    setBroadcastTitle('');
    setBroadcastMsg('');
    showToast('Platform notification sent to all active Company Admins.');
  };

  const navItems: { key: NavKey; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { key: 'companies', label: 'Companies', icon: <Building2 className="h-4 w-4" />, badge: stats.totalCompanies },
    { key: 'pending', label: 'Pending Approvals', icon: <Clock className="h-4 w-4" />, badge: stats.pendingCompanies },
    { key: 'active', label: 'Active Companies', icon: <CheckCircle2 className="h-4 w-4" /> },
    { key: 'suspended', label: 'Suspended Companies', icon: <PauseCircle className="h-4 w-4" /> },
    { key: 'users', label: 'Platform Users', icon: <Users className="h-4 w-4" /> },
    { key: 'subscriptions', label: 'Subscriptions', icon: <CreditCard className="h-4 w-4" /> },
    { key: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { key: 'audit', label: 'Audit Logs', icon: <ShieldAlert className="h-4 w-4" /> },
    { key: 'support', label: 'Support Requests', icon: <LifeBuoy className="h-4 w-4" /> },
    { key: 'settings', label: 'Platform Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  const statusBadge = (status: string) => {
    const styles: Record<string, string> = {
      active: 'bg-emerald-50 text-emerald-700',
      paid: 'bg-emerald-50 text-emerald-700',
      trial: 'bg-blue-50 text-blue-700',
      created: 'bg-amber-50 text-amber-700',
      pending: 'bg-amber-50 text-amber-700',
      pending_approval: 'bg-amber-50 text-amber-700',
      rejected: 'bg-red-50 text-red-700',
      failed: 'bg-red-50 text-red-700',
      refunded: 'bg-purple-50 text-purple-700',
      suspended: 'bg-orange-50 text-orange-700',
      expired: 'bg-orange-50 text-orange-700',
      blocked: 'bg-red-50 text-red-700',
      cancelled: 'bg-slate-100 text-slate-600',
      deactivated: 'bg-slate-100 text-slate-600',
    };
    return (
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${styles[status] ?? 'bg-slate-100 text-slate-600'}`}>
        {status.replace('_', ' ')}
      </span>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F5F7FB]">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#102B50] text-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="Logo" className="h-10 w-10 rounded-xl bg-white p-0.5" />
            <div>
              <p className="text-sm font-extrabold tracking-wide">EMPLOYE REPORT</p>
              <p className="text-[11px] text-blue-200">Super Admin</p>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => {
                setActiveNav(item.key);
                setSidebarOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                activeNav === item.key
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-3">
                {item.icon}
                {item.label}
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <p className="truncate text-xs font-semibold text-white">{profile.full_name}</p>
          <p className="truncate text-[11px] text-blue-200">{profile.email}</p>
          <button
            onClick={onLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 py-2 text-xs font-semibold text-white hover:bg-red-500/80"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 p-2 lg:hidden"
            >
              <Menu className="h-5 w-5 text-[#102B50]" />
            </button>
            <div>
              <h1 className="text-lg font-bold capitalize text-[#102B50]">
                {navItems.find((n) => n.key === activeNav)?.label}
              </h1>
              <p className="text-xs text-slate-500">Every Employee. Every Activity. One Report.</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative hidden sm:block">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search companies, users..."
                className="w-64 rounded-xl border border-slate-200 bg-[#F5F7FB] py-2 pl-9 pr-4 text-xs focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <button
              onClick={fetchAllData}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-[#102B50] hover:bg-slate-50"
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </header>

        {toast && (
          <div className="mx-6 mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-[#102B50]">
            {toast}
          </div>
        )}

        <main className="flex-1 p-6">
          {/* OVERVIEW */}
          {activeNav === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { label: 'Total Companies', val: stats.totalCompanies, color: 'text-[#102B50]' },
                  { label: 'Active Companies', val: stats.activeCompanies, color: 'text-emerald-600' },
                  { label: 'Pending Approvals', val: stats.pendingCompanies, color: 'text-amber-600' },
                  { label: 'Rejected / Suspended', val: stats.rejectedCompanies + stats.suspendedCompanies, color: 'text-red-600' },
                  { label: 'Total Employees', val: stats.totalEmployees, color: 'text-[#2563EB]' },
                ].map((k) => (
                  <div key={k.label} className="rounded-2xl bg-white p-5 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500">{k.label}</p>
                    <p className={`mt-2 text-3xl font-extrabold ${k.color}`}>{k.val}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold text-slate-500">Company Admin Accounts</p>
                  <p className="mt-2 text-2xl font-bold text-[#102B50]">{stats.totalAdmins}</p>
                </div>
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold text-slate-500">Total Submitted Reports</p>
                  <p className="mt-2 text-2xl font-bold text-[#102B50]">{reportStats.total}</p>
                </div>
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold text-slate-500">Today&apos;s Reports</p>
                  <p className="mt-2 text-2xl font-bold text-[#2563EB]">{reportStats.today}</p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#102B50]">Monthly Report Volume</h3>
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={reportStats.monthlySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="reports" fill="#2563EB" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#102B50]">Recent Company Registrations</h3>
                  <div className="mt-4 space-y-3">
                    {companies.slice(0, 5).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 p-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#102B50]">{c.company_name}</p>
                          <p className="text-xs text-slate-500">
                            {c.city}, {c.country} • {new Date(c.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {statusBadge(c.status)}
                          <button
                            onClick={() => setSelectedCompany(c)}
                            className="text-xs font-semibold text-[#2563EB] hover:underline"
                          >
                            View
                          </button>
                        </div>
                      </div>
                    ))}
                    {companies.length === 0 && (
                      <p className="text-sm text-slate-500">No companies registered yet.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* COMPANIES TABLES (All / Pending / Active / Suspended) */}
          {(['companies', 'pending', 'active', 'suspended'] as NavKey[]).includes(activeNav) && (
            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-3 pr-4">Company Name</th>
                      <th className="py-3 pr-4">Company Code</th>
                      <th className="py-3 pr-4">Admin Name</th>
                      <th className="py-3 pr-4">Email</th>
                      <th className="py-3 pr-4">Registered</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCompanies.map((c) => {
                      const admin = adminByCompany.get(c.id);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/60">
                          <td className="py-3 pr-4 font-semibold text-[#102B50]">{c.company_name}</td>
                          <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                            {c.company_code ?? '—'}
                          </td>
                          <td className="py-3 pr-4 text-slate-700">{admin?.full_name ?? '—'}</td>
                          <td className="py-3 pr-4 text-slate-500">{c.company_email}</td>
                          <td className="py-3 pr-4 text-xs text-slate-500">
                            {new Date(c.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-3 pr-4">{statusBadge(c.status)}</td>
                          <td className="py-3 text-right">
                            <div className="flex justify-end gap-2">
                              {c.status === 'pending' && (
                                <>
                                  <button
                                    onClick={() => promptCompanyAction('approve_company', c)}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    onClick={() => promptCompanyAction('reject_company', c)}
                                    className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              <button
                                onClick={() => setSelectedCompany(c)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#102B50] hover:bg-slate-100"
                              >
                                View Details
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredCompanies.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                          No matching companies found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PLATFORM USERS */}
          {activeNav === 'users' && (
            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-3 pr-4">Full Name</th>
                      <th className="py-3 pr-4">Email</th>
                      <th className="py-3 pr-4">Role</th>
                      <th className="py-3 pr-4">Company</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 text-right">Security</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users
                      .filter((u) => {
                        const q = searchTerm.toLowerCase();
                        return (
                          !q ||
                          u.full_name.toLowerCase().includes(q) ||
                          u.email.toLowerCase().includes(q)
                        );
                      })
                      .map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 pr-4 font-semibold text-[#102B50]">{u.full_name}</td>
                          <td className="py-3 pr-4 text-slate-600">{u.email}</td>
                          <td className="py-3 pr-4 text-xs font-semibold uppercase text-[#2563EB]">
                            {u.role}
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            {u.companies?.company_name ?? 'Platform Owner'}
                          </td>
                          <td className="py-3 pr-4">{statusBadge(u.status)}</td>
                          <td className="py-3 text-right">
                            {u.role !== 'super_admin' && (
                              <button
                                onClick={() =>
                                  setConfirmState({
                                    open: true,
                                    action: 'revoke_user_sessions',
                                    title: `Revoke sessions for ${u.full_name}?`,
                                    message: 'This signs the user out across all mobile and web devices.',
                                    confirmLabel: 'Revoke Sessions',
                                    variant: 'warning',
                                    targetId: u.id,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                              >
                                <KeyRound className="h-3 w-3" /> Revoke Session
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUBSCRIPTIONS & RAZORPAY CONTROL */}
          {activeNav === 'subscriptions' && (() => {
            const txSummary = summarizeTransactions(transactions);
            const curSymbol = gatewayConfig.currency === 'USD' ? '$' : '₹';
            const companyPaymentRows = buildCompanyPaymentRows(
              companies,
              subscriptions,
              transactions,
              adminByCompany
            );
            const paidCompaniesCount = companyPaymentRows.filter((r) => r.paymentState === 'paid').length;
            const unpaidCompaniesCount = companyPaymentRows.filter((r) => r.paymentState !== 'paid').length;
            const filteredPaymentRows = companyPaymentRows.filter((r) => {
              if (paymentFilter === 'paid' && r.paymentState !== 'paid') return false;
              if (paymentFilter === 'unpaid' && r.paymentState === 'paid') return false;
              const q = searchTerm.trim().toLowerCase();
              if (!q) return true;
              return (
                r.company.company_name.toLowerCase().includes(q) ||
                (r.company.company_code ?? '').toLowerCase().includes(q) ||
                (r.admin?.full_name ?? '').toLowerCase().includes(q) ||
                (r.admin?.email ?? '').toLowerCase().includes(q) ||
                (r.lastPaidTx?.razorpay_payment_id ?? '').toLowerCase().includes(q)
              );
            });
            return (
              <div className="space-y-6">
                {/* Razorpay Gateway Master Controls */}
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                        <CreditCard className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-[#102B50]">
                          Razorpay Payment Gateway Control
                        </h3>
                        <p className="text-xs text-slate-500">
                          Super Admin controls live gateway status, checkout mode, currency, and plan pricing.
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                        gatewayConfig.secret_configured
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {gatewayConfig.secret_configured
                        ? `Live Secret Secured (${gatewayConfig.gateway_mode.toUpperCase()})`
                        : 'Server Secret Missing'}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-4 md:grid-cols-4">
                    <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs font-semibold text-[#102B50]">
                      <span>Gateway Enabled</span>
                      <input
                        type="checkbox"
                        checked={gatewayConfig.enabled}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                        className="h-4 w-4 accent-[#2563EB]"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs font-semibold text-[#102B50]">
                      <span>Allow Self-Serve Upgrade</span>
                      <input
                        type="checkbox"
                        checked={gatewayConfig.allow_self_serve}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({
                            ...prev,
                            allow_self_serve: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#2563EB]"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-600">Currency</span>
                      <select
                        value={gatewayConfig.currency}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({ ...prev, currency: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                      </select>
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-600">Razorpay Key ID</span>
                      <input
                        type="text"
                        value={gatewayConfig.key_id}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({ ...prev, key_id: e.target.value }))
                        }
                        placeholder="rzp_live_..."
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                      />
                    </label>
                  </div>

                  <div className="mt-3 grid gap-4 md:grid-cols-4">
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-600">Checkout Mode</span>
                      <select
                        value={gatewayConfig.checkout_mode ?? 'payment_link'}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({
                            ...prev,
                            checkout_mode: e.target.value as 'payment_link' | 'checkout',
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                      >
                        <option value="payment_link">Hosted Link (Recommended — Live Now)</option>
                        <option value="checkout">In-App Modal (Needs Approved Domain)</option>
                      </select>
                    </label>
                    <label className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs font-semibold text-[#102B50]">
                      <span>First Month Intro Offer (₹1)</span>
                      <input
                        type="checkbox"
                        checked={gatewayConfig.intro_first_month_enabled ?? true}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({
                            ...prev,
                            intro_first_month_enabled: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#16A34A]"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-600">
                        First Month Intro Price ({curSymbol})
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={gatewayConfig.intro_first_month_price ?? 1}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({
                            ...prev,
                            intro_first_month_price: Number(e.target.value),
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold text-slate-600">
                        User Support WhatsApp Number
                      </span>
                      <input
                        type="text"
                        value={gatewayConfig.support_whatsapp ?? '9556637112'}
                        onChange={(e) =>
                          setGatewayConfig((prev) => ({
                            ...prev,
                            support_whatsapp: e.target.value,
                          }))
                        }
                        placeholder="9556637112"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                      />
                    </label>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-slate-500">
                      Key Secret is stored strictly inside Supabase Edge Function Secrets and is never sent to browsers or mobile devices.
                    </p>
                    <button
                      type="button"
                      disabled={savingGateway}
                      onClick={saveGatewaySettings}
                      className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {savingGateway ? 'Saving...' : 'Save Gateway Settings'}
                    </button>
                  </div>
                </div>

                {/* Revenue KPI Cards */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl bg-white p-4 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500">Total Revenue Collected</p>
                    <p className="mt-1 text-2xl font-bold text-emerald-600">
                      {formatCurrencyAmount(txSummary.totalPaidRevenue, gatewayConfig.currency)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white p-4 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500">Paid Transactions</p>
                    <p className="mt-1 text-2xl font-bold text-[#102B50]">{txSummary.paidCount}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-4 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500">Pending Links / Orders</p>
                    <p className="mt-1 text-2xl font-bold text-amber-600">{txSummary.pendingCount}</p>
                  </div>
                  <div className="rounded-2xl bg-white p-4 shadow-sm">
                    <p className="text-xs font-semibold text-slate-500">Refunded Payments</p>
                    <p className="mt-1 text-2xl font-bold text-red-600">{txSummary.refundedCount}</p>
                  </div>
                </div>

                {/* Subscription Plan Editor */}
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {plans.map((p, idx) => (
                    <div key={p.id} className="rounded-2xl bg-white p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-[#102B50]">{p.plan_name}</h3>
                          <span className="text-[10px] font-semibold uppercase text-slate-400">
                            {p.plan_code}
                          </span>
                        </div>
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                          <input
                            type="checkbox"
                            checked={p.is_active ?? true}
                            onChange={(e) => {
                              const copy = [...plans];
                              copy[idx] = { ...p, is_active: e.target.checked };
                              setPlans(copy);
                            }}
                            className="h-3.5 w-3.5 accent-[#16A34A]"
                          />
                          Active
                        </label>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{p.description}</p>
                      <div className="mt-4 space-y-2 text-xs">
                        <label className="block">
                          <span className="text-slate-500">Monthly Price ({curSymbol})</span>
                          <input
                            type="number"
                            value={p.price_monthly}
                            onChange={(e) => {
                              const copy = [...plans];
                              copy[idx] = { ...p, price_monthly: Number(e.target.value) };
                              setPlans(copy);
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">Yearly Price ({curSymbol})</span>
                          <input
                            type="number"
                            value={p.price_yearly}
                            onChange={(e) => {
                              const copy = [...plans];
                              copy[idx] = { ...p, price_yearly: Number(e.target.value) };
                              setPlans(copy);
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">Employee Limit</span>
                          <input
                            type="number"
                            value={p.employee_limit}
                            onChange={(e) => {
                              const copy = [...plans];
                              copy[idx] = { ...p, employee_limit: Number(e.target.value) };
                              setPlans(copy);
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-500">Storage Limit (MB)</span>
                          <input
                            type="number"
                            value={p.storage_limit_mb}
                            onChange={(e) => {
                              const copy = [...plans];
                              copy[idx] = { ...p, storage_limit_mb: Number(e.target.value) };
                              setPlans(copy);
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5"
                          />
                        </label>
                      </div>
                      <button
                        onClick={() => savePlanEdit(p)}
                        className="mt-4 w-full rounded-xl bg-[#102B50] py-2 text-xs font-semibold text-white hover:bg-[#1d457d]"
                      >
                        Save Plan
                      </button>
                    </div>
                  ))}
                </div>

                {/* Company Payment Status: Paid vs Not Paid Yet */}
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#102B50]">
                        Company Payment Tracker (Kisne Payment Kiya / Kisne Nahi)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Track paid companies, unpaid companies, admin contacts, Razorpay Payment IDs, and first-month ₹1 usage.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setPaymentFilter('all')}
                        className={`rounded-xl px-3 py-1.5 font-semibold ${
                          paymentFilter === 'all'
                            ? 'bg-[#102B50] text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        All ({companyPaymentRows.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentFilter('paid')}
                        className={`rounded-xl px-3 py-1.5 font-semibold ${
                          paymentFilter === 'paid'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        Paid ({paidCompaniesCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentFilter('unpaid')}
                        className={`rounded-xl px-3 py-1.5 font-semibold ${
                          paymentFilter === 'unpaid'
                            ? 'bg-red-600 text-white'
                            : 'bg-red-50 text-red-700 hover:bg-red-100'
                        }`}
                      >
                        Not Paid Yet ({unpaidCompaniesCount})
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pr-3">Company</th>
                          <th className="py-2 pr-3">Admin Details</th>
                          <th className="py-2 pr-3">Current Plan</th>
                          <th className="py-2 pr-3">Payment Status</th>
                          <th className="py-2 pr-3">Payment Details</th>
                          <th className="py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPaymentRows.map((row) => (
                          <tr key={row.company.id}>
                            <td className="py-3 pr-3">
                              <div className="font-semibold text-[#102B50]">
                                {row.company.company_name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {row.company.company_code ?? 'Pending Code'} • {row.company.city}
                              </div>
                            </td>
                            <td className="py-3 pr-3">
                              <div className="font-medium text-slate-800">
                                {row.admin?.full_name ?? '—'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {row.admin?.email ?? row.company.company_email}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {row.admin?.phone ?? row.company.company_phone}
                              </div>
                            </td>
                            <td className="py-3 pr-3">
                              <div className="font-semibold text-[#102B50]">
                                {row.subscription?.plan_name ?? 'FREE_TRIAL'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Valid till {row.subscription?.end_date ?? '—'}
                              </div>
                            </td>
                            <td className="py-3 pr-3">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                                  row.paymentState === 'paid'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : row.paymentState === 'pending'
                                      ? 'bg-amber-50 text-amber-700'
                                      : 'bg-red-50 text-red-700'
                                }`}
                              >
                                {row.paymentState === 'paid'
                                  ? `PAID (${row.paidCount})`
                                  : row.paymentState === 'pending'
                                    ? 'PAYMENT PENDING'
                                    : 'NOT PAID YET'}
                              </span>
                            </td>
                            <td className="py-3 pr-3">
                              {row.lastPaidTx ? (
                                <div>
                                  <div className="font-bold text-emerald-700">
                                    Total: {formatCurrencyAmount(row.totalPaid, row.lastPaidTx.currency)}
                                    {row.usedIntroOffer && (
                                      <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">
                                        1st Month ₹1
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-600">
                                    Last: {formatCurrencyAmount(row.lastPaidTx.amount_display, row.lastPaidTx.currency)} on{' '}
                                    {new Date(row.lastPaidTx.paid_at || row.lastPaidTx.created_at).toLocaleDateString()}
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-500">
                                    {row.lastPaidTx.razorpay_payment_id || row.lastPaidTx.razorpay_order_id || row.lastPaidTx.receipt}
                                  </div>
                                </div>
                              ) : row.lastAttemptTx ? (
                                <div>
                                  <div className="font-semibold text-amber-700">
                                    Attempted {formatCurrencyAmount(row.lastAttemptTx.amount_display, row.lastAttemptTx.currency)} ({row.lastAttemptTx.status})
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-500">
                                    {row.lastAttemptTx.razorpay_order_id || row.lastAttemptTx.razorpay_payment_link_id || row.lastAttemptTx.receipt}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">
                                  No payment yet (Eligible for ₹{gatewayConfig.intro_first_month_price ?? 1} 1st month)
                                </span>
                              )}
                            </td>
                            <td className="py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedCompany(row.company)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#102B50] hover:bg-slate-50"
                              >
                                View Details
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Company Subscriptions */}
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-[#102B50]">Company Subscriptions</h3>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pr-4">Company</th>
                          <th className="py-2 pr-4">Plan</th>
                          <th className="py-2 pr-4">Employee Limit</th>
                          <th className="py-2 pr-4">Storage</th>
                          <th className="py-2 pr-4">End Date</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 text-right">Billing Control</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {subscriptions.map((s) => {
                          const compObj = companies.find((c) => c.id === s.company_id) ?? null;
                          return (
                            <tr key={s.id}>
                              <td className="py-2.5 pr-4 font-semibold text-[#102B50]">
                                {s.companies?.company_name ?? s.company_id}
                              </td>
                              <td className="py-2.5 pr-4 font-semibold">{s.plan_name}</td>
                              <td className="py-2.5 pr-4">{s.employee_limit}</td>
                              <td className="py-2.5 pr-4">{s.storage_limit_mb} MB</td>
                              <td className="py-2.5 pr-4">{s.end_date}</td>
                              <td className="py-2.5 pr-4">{statusBadge(s.status)}</td>
                              <td className="py-2.5 text-right">
                                {compObj && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCompany(compObj)}
                                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#102B50] hover:bg-slate-50"
                                  >
                                    Manage / Payment Link
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Payment Transactions Ledger */}
                <div className="rounded-2xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#102B50]">
                      Razorpay & Manual Payment Transactions
                    </h3>
                    <button
                      type="button"
                      onClick={fetchAllData}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-3 w-3" /> Refresh
                    </button>
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Company</th>
                          <th className="py-2 pr-3">Recharged By</th>
                          <th className="py-2 pr-3">Plan</th>
                          <th className="py-2 pr-3">Amount</th>
                          <th className="py-2 pr-3">Gateway Ref</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Super Admin Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {transactions.map((tx) => {
                          const payer = tx.initiated_by
                            ? users.find((u) => u.id === tx.initiated_by)
                            : null;
                          return (
                          <tr key={tx.id}>
                            <td className="py-2.5 pr-3 text-slate-500">
                              {new Date(tx.created_at).toLocaleString()}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold text-[#102B50]">
                              {tx.companies?.company_name ?? tx.company_id}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-700">
                              {payer ? (
                                <div>
                                  <div className="font-semibold text-[#102B50]">{payer.full_name}</div>
                                  <div className="text-[10px] text-slate-400">{payer.email}</div>
                                </div>
                              ) : (
                                <span className="text-slate-400">Admin / System</span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3">
                              {tx.plan_code}{' '}
                              <span className="text-[10px] uppercase text-slate-400">
                                ({tx.billing_cycle})
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 font-bold text-[#102B50]">
                              {formatCurrencyAmount(tx.amount_display, tx.currency)}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600">
                              <div>
                                {tx.razorpay_payment_id ||
                                  tx.razorpay_order_id ||
                                  tx.razorpay_payment_link_id ||
                                  tx.receipt}
                              </div>
                              {tx.razorpay_payment_link_url && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(tx.razorpay_payment_link_url!);
                                    showToast('Payment link copied to clipboard.');
                                  }}
                                  className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-sans font-semibold text-[#2563EB] hover:underline"
                                >
                                  <Copy className="h-3 w-3" /> Copy Payment Link
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 pr-3">{statusBadge(tx.status)}</td>
                            <td className="py-2.5 text-right">
                              <div className="flex justify-end gap-1.5">
                                {(tx.status === 'created' || tx.status === 'pending') &&
                                  tx.provider !== 'manual' && (
                                    <button
                                      type="button"
                                      disabled={txBusyId === tx.id}
                                      onClick={() => syncTransactionStatus(tx.id)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 px-2.5 py-1 text-xs font-semibold text-[#2563EB] hover:bg-blue-50"
                                    >
                                      <RefreshCw className="h-3 w-3" /> Sync
                                    </button>
                                  )}
                                {tx.status === 'paid' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmState({
                                        open: true,
                                        action: 'refund_payment',
                                        title: 'Issue Refund & Cancel Subscription?',
                                        message:
                                          tx.provider === 'manual'
                                            ? 'This marks the manual payment as refunded and cancels the subscription.'
                                            : 'This calls Razorpay Refunds API for this payment and cancels the company subscription.',
                                        confirmLabel: 'Confirm Refund',
                                        variant: 'danger',
                                        requireReason: true,
                                        targetId: tx.id,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                                  >
                                    <RotateCcw className="h-3 w-3" /> Refund
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          );
                        })}
                        {transactions.length === 0 && (
                          <tr>
                            <td colSpan={8} className="py-6 text-center text-slate-400">
                              No subscription payment transactions recorded yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ANALYTICS */}
          {activeNav === 'analytics' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="text-sm font-bold text-[#102B50]">Company Status Breakdown</h3>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: 'Active', value: stats.activeCompanies },
                          { name: 'Pending', value: stats.pendingCompanies },
                          { name: 'Suspended', value: stats.suspendedCompanies },
                          { name: 'Rejected', value: stats.rejectedCompanies },
                        ].filter((d) => d.value > 0)}
                        dataKey="value"
                        nameKey="name"
                        outerRadius={95}
                        label
                      >
                        {CHART_COLORS.map((color, idx) => (
                          <Cell key={color} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="text-sm font-bold text-[#102B50]">Reports Submitted by Month</h3>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportStats.monthlySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="month" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="reports" fill="#102B50" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* AUDIT LOGS */}
          {activeNav === 'audit' && (
            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-[#102B50]">Security & Audit Logs</h3>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Timestamp</th>
                      <th className="py-2 pr-4">Action</th>
                      <th className="py-2 pr-4">Entity</th>
                      <th className="py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 pr-4 text-slate-500">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-[#102B50]">{log.action}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{log.entity_type}</td>
                        <td className="py-2.5 font-mono text-[11px] text-slate-500">
                          {JSON.stringify(log.details)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUPPORT REQUESTS */}
          {activeNav === 'support' && (
            <div className="space-y-4">
              {supportRequests.map((req) => (
                <div key={req.id} className="rounded-2xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#102B50]">{req.subject}</h4>
                      <p className="text-xs text-slate-500">
                        {req.companies?.company_name ?? 'Platform'} • {req.profiles?.full_name} (
                        {req.profiles?.email})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {statusBadge(req.status)}
                      {req.status !== 'resolved' && (
                        <button
                          onClick={async () => {
                            await supabase
                              .from('support_requests')
                              .update({ status: 'resolved' })
                              .eq('id', req.id);
                            showToast('Support request marked resolved.');
                            fetchAllData();
                          }}
                          className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-slate-700">{req.message}</p>
                </div>
              ))}
              {supportRequests.length === 0 && (
                <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                  No support requests submitted.
                </div>
              )}
            </div>
          )}

          {/* PLATFORM SETTINGS */}
          {activeNav === 'settings' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl bg-white p-6 shadow-sm">
                <h3 className="text-base font-bold text-[#102B50]">Global Platform Defaults</h3>
                <div className="mt-4 space-y-4 text-sm">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Default Trial Period (Days)</label>
                    <input
                      type="number"
                      value={trialDaysSetting}
                      onChange={(e) => setTrialDaysSetting(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Default Max Images Per Report</label>
                    <input
                      type="number"
                      value={maxImagesSetting}
                      onChange={(e) => setMaxImagesSetting(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Default Max Image Size (MB)</label>
                    <input
                      type="number"
                      value={maxSizeMbSetting}
                      onChange={(e) => setMaxSizeMbSetting(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </div>
                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-xs font-bold uppercase text-[#102B50]">EmailJS OTP Settings</p>
                    <div className="mt-2 space-y-2">
                      <input
                        type="text"
                        value={emailjsServiceId}
                        onChange={(e) => setEmailjsServiceId(e.target.value)}
                        placeholder="EmailJS Service ID (service_...)"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={emailjsTemplateId}
                        onChange={(e) => setEmailjsTemplateId(e.target.value)}
                        placeholder="EmailJS Template ID (template_...)"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={emailjsPublicKey}
                        onChange={(e) => setEmailjsPublicKey(e.target.value)}
                        placeholder="EmailJS Public Key"
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <button
                    onClick={savePlatformSettings}
                    className="rounded-xl bg-[#102B50] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1b4176]"
                  >
                    Save Global Settings
                  </button>
                </div>
              </div>

              <form onSubmit={sendPlatformBroadcast} className="rounded-2xl bg-white p-6 shadow-sm">
                <div className="flex items-center gap-2">
                  <Bell className="h-5 w-5 text-[#2563EB]" />
                  <h3 className="text-base font-bold text-[#102B50]">Broadcast Platform Notification</h3>
                </div>
                <div className="mt-4 space-y-4 text-sm">
                  <input
                    type="text"
                    required
                    value={broadcastTitle}
                    onChange={(e) => setBroadcastTitle(e.target.value)}
                    placeholder="Announcement title"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                  <textarea
                    required
                    rows={4}
                    value={broadcastMsg}
                    onChange={(e) => setBroadcastMsg(e.target.value)}
                    placeholder="Message sent to all active Company Admins..."
                    className="w-full rounded-xl border border-slate-200 p-3"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#2563EB] px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Send Platform Alert
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      <CompanyDetailsModal
        company={selectedCompany}
        onClose={() => setSelectedCompany(null)}
        onAction={promptCompanyAction}
        onRefresh={fetchAllData}
      />

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          requireReason={confirmState.requireReason}
          loading={actionBusy}
          onCancel={() => setConfirmState(null)}
          onConfirm={executeConfirmedAction}
        />
      )}
    </div>
  );
};
