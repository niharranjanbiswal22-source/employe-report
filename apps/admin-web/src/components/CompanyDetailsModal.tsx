import React, { useEffect, useState } from 'react';
import { X, Building2, Users, FileText, CreditCard, Globe, Phone, Mail, MapPin } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Company, Profile, Subscription } from '../types/database';

interface CompanyDetailsModalProps {
  company: Company | null;
  onClose: () => void;
  onAction: (action: string, company: Company) => void;
  onRefresh: () => void;
}

export const CompanyDetailsModal: React.FC<CompanyDetailsModalProps> = ({
  company,
  onClose,
  onAction,
  onRefresh,
}) => {
  const [members, setMembers] = useState<Profile[]>([]);
  const [reportCount, setReportCount] = useState(0);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [planName, setPlanName] = useState('FREE_TRIAL');
  const [employeeLimit, setEmployeeLimit] = useState(10);
  const [storageLimitMb, setStorageLimitMb] = useState(512);
  const [endDate, setEndDate] = useState('');
  const [savingSub, setSavingSub] = useState(false);

  useEffect(() => {
    if (!company) return;
    let active = true;

    (async () => {
      const [{ data: memData }, { count: rptCount }, { data: subData }] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('company_id', company.id)
          .order('role', { ascending: true }),
        supabase
          .from('reports')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', company.id),
        supabase
          .from('subscriptions')
          .select('*')
          .eq('company_id', company.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (!active) return;
      setMembers((memData ?? []) as Profile[]);
      setReportCount(rptCount ?? 0);
      if (subData) {
        setSubscription(subData as Subscription);
        setPlanName(subData.plan_name);
        setEmployeeLimit(subData.employee_limit);
        setStorageLimitMb(subData.storage_limit_mb);
        setEndDate(subData.end_date);
      }
    })();

    return () => {
      active = false;
    };
  }, [company]);

  if (!company) return null;

  const admins = members.filter((m) => m.role === 'company_admin');
  const employees = members.filter((m) => m.role === 'employee');

  const handleSaveSubscription = async () => {
    setSavingSub(true);
    try {
      await supabase.functions.invoke('admin-actions', {
        body: {
          action: 'update_company_subscription',
          companyId: company.id,
          planName,
          status: 'active',
          employeeLimit,
          storageLimitMb,
          endDate: endDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        },
      });
      onRefresh();
    } finally {
      setSavingSub(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#102B50]">{company.company_name}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                  Code: {company.company_code ?? 'Pending'}
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold uppercase text-[#2563EB]">
                  {company.status}
                </span>
                <span>Registered {new Date(company.created_at).toLocaleDateString()}</span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl bg-[#F5F7FB] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Users className="h-4 w-4 text-[#2563EB]" /> Total Employees
            </div>
            <p className="mt-2 text-2xl font-bold text-[#102B50]">{employees.length}</p>
          </div>
          <div className="rounded-2xl bg-[#F5F7FB] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <FileText className="h-4 w-4 text-emerald-600" /> Submitted Reports
            </div>
            <p className="mt-2 text-2xl font-bold text-[#102B50]">{reportCount}</p>
          </div>
          <div className="rounded-2xl bg-[#F5F7FB] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <CreditCard className="h-4 w-4 text-amber-600" /> Plan
            </div>
            <p className="mt-2 text-lg font-bold text-[#102B50]">
              {subscription?.plan_name ?? 'FREE_TRIAL'}
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 rounded-2xl border border-slate-100 p-4 sm:grid-cols-2">
          <div className="space-y-2 text-sm text-slate-700">
            <p className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-slate-400" /> {company.company_email}
            </p>
            <p className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-slate-400" /> {company.company_phone}
            </p>
            {company.website && (
              <p className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-slate-400" /> {company.website}
              </p>
            )}
          </div>
          <div className="space-y-2 text-sm text-slate-700">
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span>
                {company.address}, {company.city}, {company.state}, {company.country}
              </span>
            </p>
            <p className="text-xs text-slate-500">
              Company Admins: {admins.map((a) => `${a.full_name} (${a.email})`).join(', ') || 'None'}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-slate-100 p-4">
          <h3 className="text-sm font-bold text-[#102B50]">Subscription & Limits</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div>
              <label className="text-xs font-medium text-slate-500">Plan</label>
              <select
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="FREE_TRIAL">FREE_TRIAL</option>
                <option value="BASIC">BASIC</option>
                <option value="BUSINESS">BUSINESS</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">Employee Limit</label>
              <input
                type="number"
                value={employeeLimit}
                onChange={(e) => setEmployeeLimit(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">Storage (MB)</label>
              <input
                type="number"
                value={storageLimitMb}
                onChange={(e) => setStorageLimitMb(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500">Expiry Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={savingSub}
            onClick={handleSaveSubscription}
            className="mt-3 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            {savingSub ? 'Saving...' : 'Update Subscription'}
          </button>
        </div>

        <div className="mt-5">
          <h3 className="text-sm font-bold text-[#102B50]">Company Employees & Admins ({members.length})</h3>
          <div className="mt-2 max-h-48 overflow-y-auto rounded-2xl border border-slate-100">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">ID</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2 font-medium text-slate-800">{m.full_name}</td>
                    <td className="px-3 py-2 text-slate-500">{m.employee_id ?? '—'}</td>
                    <td className="px-3 py-2 uppercase text-slate-600">{m.role}</td>
                    <td className="px-3 py-2 font-semibold text-slate-700">{m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
          {company.status === 'pending' && (
            <>
              <button
                onClick={() => onAction('approve_company', company)}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Approve & Generate Code
              </button>
              <button
                onClick={() => onAction('reject_company', company)}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Reject Company
              </button>
            </>
          )}
          {company.status === 'active' && (
            <button
              onClick={() => onAction('suspend_company', company)}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Suspend Company
            </button>
          )}
          {(company.status === 'suspended' || company.status === 'deactivated') && (
            <button
              onClick={() => onAction('reactivate_company', company)}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Reactivate Company
            </button>
          )}
          {company.status !== 'deactivated' && (
            <button
              onClick={() => onAction('deactivate_company', company)}
              className="rounded-xl border border-red-200 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              Deactivate
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
