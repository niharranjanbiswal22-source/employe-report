import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Building2,
  ChevronRight,
  FileText,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import { showAlert } from '@/lib/alert';
import { BRAND } from '@/constants/branding';
import { Card, EmptyState, FieldInput, PrimaryButton, StatusBadge } from '@/components/UI';
import { supabase } from '@/lib/supabase';
import { Company, Profile, Report } from '@/types/database';

type FilterTab = 'pending' | 'active' | 'suspended' | 'all';
type ModalTab = 'controls' | 'members' | 'reports';

export default function SuperAdminCompaniesScreen() {
  const router = useRouter();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [adminMap, setAdminMap] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<FilterTab>('active');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Full-control Company Modal state
  const [selected, setSelected] = useState<Company | null>(null);
  const [modalTab, setModalTab] = useState<ModalTab>('controls');
  const [members, setMembers] = useState<Profile[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [busy, setBusy] = useState(false);

  // Editable Company Fields
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editInstagram, setEditInstagram] = useState('');
  const [editFacebook, setEditFacebook] = useState('');
  const [editLinkedin, setEditLinkedin] = useState('');
  const [editYoutube, setEditYoutube] = useState('');
  const [editNoticeTitle, setEditNoticeTitle] = useState('');
  const [editNoticeMsg, setEditNoticeMsg] = useState('');

  // Editable Subscription Fields
  const [subId, setSubId] = useState<string | null>(null);
  const [planName, setPlanName] = useState<'FREE_TRIAL' | 'BASIC' | 'BUSINESS' | 'ENTERPRISE'>('BUSINESS');
  const [empLimit, setEmpLimit] = useState('100');
  const [storageLimit, setStorageLimit] = useState('10240');
  const [endDate, setEndDate] = useState('');

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: compData }, { data: adminData }] = await Promise.all([
        supabase.from('companies').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('company_id, full_name').eq('role', 'company_admin'),
      ]);

      setCompanies((compData ?? []) as Company[]);
      const map: Record<string, string> = {};
      (adminData as Profile[] | null)?.forEach((a) => {
        if (a.company_id && !map[a.company_id]) map[a.company_id] = a.full_name;
      });
      setAdminMap(map);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const openCompanyModal = async (company: Company) => {
    setSelected(company);
    setModalTab('controls');
    setEditName(company.company_name ?? '');
    setEditPhone(company.company_phone ?? '');
    setEditWebsite(company.website ?? '');
    setEditInstagram(company.instagram_url ?? '');
    setEditFacebook(company.facebook_url ?? '');
    setEditLinkedin(company.linkedin_url ?? '');
    setEditYoutube(company.youtube_url ?? '');
    setEditNoticeTitle(company.notice_title ?? '');
    setEditNoticeMsg(company.notice_message ?? '');
    setBusy(true);
    try {
      const [{ data: memData }, { data: rptData }, { data: subData }] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('company_id', company.id)
          .order('role', { ascending: true }),
        supabase
          .from('reports')
          .select('*')
          .eq('company_id', company.id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('subscriptions')
          .select('*')
          .eq('company_id', company.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      setMembers((memData ?? []) as Profile[]);
      setReports((rptData ?? []) as Report[]);
      if (subData) {
        setSubId(subData.id);
        setPlanName(subData.plan_name);
        setEmpLimit(String(subData.employee_limit ?? 100));
        setStorageLimit(String(subData.storage_limit_mb ?? 1024));
        setEndDate(subData.end_date ?? '');
      } else {
        setSubId(null);
        setPlanName('FREE_TRIAL');
        setEmpLimit('10');
        setStorageLimit('1024');
        setEndDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (
    action:
      | 'approve_company'
      | 'reject_company'
      | 'suspend_company'
      | 'reactivate_company'
      | 'deactivate_company',
    company: Company
  ) => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: {
          action,
          companyId: company.id,
          reason: action === 'reject_company' ? 'Rejected by App Owner' : undefined,
        },
      });
      if (error || data?.error) {
        // Fallback direct update via Super Admin RLS if edge function is unavailable
        const statusMap: Record<string, Company['status']> = {
          approve_company: 'active',
          reject_company: 'rejected',
          suspend_company: 'suspended',
          reactivate_company: 'active',
          deactivate_company: 'deactivated',
        };
        const nextStatus = statusMap[action];
        const { error: dbErr } = await supabase
          .from('companies')
          .update({ status: nextStatus })
          .eq('id', company.id);
        if (dbErr) {
          showAlert('Error', dbErr.message);
          return;
        }
        setSelected((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      } else {
        showAlert(
          'Done',
          data?.company_code
            ? `${company.company_name} approved! Code: ${data.company_code}`
            : `${company.company_name} updated.`
        );
        if (data?.status) {
          setSelected((prev) => (prev ? { ...prev, status: data.status } : prev));
        }
      }
      await loadCompanies();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCompanyDetails = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const noticeClean = editNoticeMsg.trim() || null;
      const updates = {
        company_name: editName.trim() || selected.company_name,
        company_phone: editPhone.trim(),
        website: editWebsite.trim() || null,
        instagram_url: editInstagram.trim() || null,
        facebook_url: editFacebook.trim() || null,
        linkedin_url: editLinkedin.trim() || null,
        youtube_url: editYoutube.trim() || null,
        notice_title: editNoticeTitle.trim() || null,
        notice_message: noticeClean,
        notice_updated_at: noticeClean ? new Date().toISOString() : null,
      };
      const { error } = await supabase.from('companies').update(updates).eq('id', selected.id);
      if (error) {
        showAlert('Error', error.message);
        return;
      }
      setSelected({ ...selected, ...updates });
      await loadCompanies();
      showAlert('Saved', 'Company profile, social links & notice board updated.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveBanner = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('companies')
        .update({ banner_media_path: null, banner_media_type: null })
        .eq('id', selected.id);
      if (error) {
        showAlert('Error', error.message);
        return;
      }
      setSelected({ ...selected, banner_media_path: null, banner_media_type: null });
      await loadCompanies();
      showAlert('Removed', 'Company ad banner removed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSubscription = async (overrideEndDate?: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      const finalEnd =
        overrideEndDate || endDate.trim() || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const payload = {
        company_id: selected.id,
        plan_name: planName,
        status: 'active' as const,
        start_date: new Date().toISOString().slice(0, 10),
        end_date: finalEnd,
        employee_limit: Number(empLimit) || 100,
        storage_limit_mb: Number(storageLimit) || 10240,
      };
      const { error } = subId
        ? await supabase.from('subscriptions').update(payload).eq('id', subId)
        : await supabase.from('subscriptions').insert(payload);
      if (error) {
        showAlert('Error', error.message);
        return;
      }
      setEndDate(finalEnd);
      showAlert('Subscription Saved', `${planName} active until ${finalEnd}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleMemberStatus = async (member: Profile, nextStatus: 'active' | 'blocked') => {
    setBusy(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ status: nextStatus })
        .eq('id', member.id);
      if (error) {
        showAlert('Error', error.message);
        return;
      }
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, status: nextStatus } : m))
      );
      showAlert('Updated', `${member.full_name} is now ${nextStatus}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setBusy(true);
    try {
      const { error } = await supabase.from('reports').delete().eq('id', reportId);
      if (error) {
        showAlert('Error', error.message);
        return;
      }
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      showAlert('Deleted', 'Report removed.');
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = companies.filter((c) => c.status === 'pending').length;
  const activeCount = companies.filter((c) => c.status === 'active').length;
  const suspendedCount = companies.filter(
    (c) => c.status === 'suspended' || c.status === 'deactivated' || c.status === 'rejected'
  ).length;

  const filtered = companies.filter((c) => {
    if (tab === 'pending' && c.status !== 'pending') return false;
    if (tab === 'active' && c.status !== 'active') return false;
    if (
      tab === 'suspended' &&
      !['suspended', 'deactivated', 'rejected'].includes(c.status)
    )
      return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.company_name.toLowerCase().includes(q) ||
      (c.company_code ?? '').toLowerCase().includes(q) ||
      (adminMap[c.id] ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <View style={styles.container}>
      <View style={styles.searchBar}>
        <Search size={18} color="#94A3B8" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search companies..."
          placeholderTextColor="#94A3B8"
          style={styles.searchInput}
        />
      </View>

      <View style={styles.tabRow}>
        {(
          [
            { key: 'pending', label: `Pending (${pendingCount})` },
            { key: 'active', label: `Active (${activeCount})` },
            { key: 'suspended', label: `Paused (${suspendedCount})` },
            { key: 'all', label: `All (${companies.length})` },
          ] as Array<{ key: FilterTab; label: string }>
        ).map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setTab(t.key)}
            style={[styles.tabPill, tab === t.key && styles.tabPillActive]}
          >
            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]} numberOfLines={1}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadCompanies} />}
        ListEmptyComponent={
          loading ? undefined : (
            <EmptyState
              icon={<Building2 size={32} color={BRAND.colors.textMuted} />}
              title={`No ${tab} companies`}
              subtitle="Tap any company to manage everything as Super Admin."
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => openCompanyModal(item)} style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.compName}>{item.company_name}</Text>
                <View style={styles.codePill}>
                  <Text style={styles.codeText}>{item.company_code ?? 'PENDING CODE'}</Text>
                </View>
                <Text style={styles.adminText}>
                  Admin: {adminMap[item.id] ?? item.company_email}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <StatusBadge status={item.status} />
                <Text style={{ fontSize: 11, color: '#2563EB', fontWeight: '700' }}>
                  Manage ›
                </Text>
              </View>
            </View>

            {item.status === 'pending' ? (
              <View style={styles.actionRow}>
                <Pressable
                  onPress={() => handleAction('approve_company', item)}
                  style={styles.approveBtn}
                >
                  <Text style={styles.approveText}>Approve</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleAction('reject_company', item)}
                  style={styles.rejectBtn}
                >
                  <Text style={styles.rejectText}>Reject</Text>
                </Pressable>
              </View>
            ) : null}
          </Pressable>
        )}
      />

      {/* FULL SUPER ADMIN COMPANY CONTROL MODAL */}
      <Modal visible={selected !== null} animationType="slide" presentationStyle="pageSheet">
        {selected ? (
          <View style={{ flex: 1, backgroundColor: '#F5F7FB' }}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {selected.company_name}
                </Text>
                <Text style={styles.modalSub}>
                  {selected.company_code ?? 'PENDING'} • {selected.status.toUpperCase()}
                </Text>
              </View>
              <Pressable onPress={() => setSelected(null)} hitSlop={10}>
                <X size={24} color="#FFFFFF" />
              </Pressable>
            </View>

            <View style={styles.modalTabs}>
              {(
                [
                  { key: 'controls', label: 'Controls' },
                  { key: 'members', label: `Users (${members.length})` },
                  { key: 'reports', label: `Reports (${reports.length})` },
                ] as Array<{ key: ModalTab; label: string }>
              ).map((mt) => (
                <Pressable
                  key={mt.key}
                  onPress={() => setModalTab(mt.key)}
                  style={[styles.modalTabBtn, modalTab === mt.key && styles.modalTabBtnActive]}
                >
                  <Text
                    style={[
                      styles.modalTabText,
                      modalTab === mt.key && styles.modalTabTextActive,
                    ]}
                  >
                    {mt.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}>
              {modalTab === 'controls' && (
                <>
                  <Card>
                    <Text style={styles.cardHeading}>Company Status Actions</Text>
                    <View style={styles.btnWrap}>
                      {selected.status === 'pending' && (
                        <>
                          <PrimaryButton
                            title="Approve Company"
                            loading={busy}
                            onPress={() => handleAction('approve_company', selected)}
                            style={{ flex: 1 }}
                          />
                          <PrimaryButton
                            title="Reject"
                            variant="danger"
                            loading={busy}
                            onPress={() => handleAction('reject_company', selected)}
                            style={{ flex: 1 }}
                          />
                        </>
                      )}
                      {selected.status === 'active' && (
                        <PrimaryButton
                          title="Suspend Company"
                          variant="outline"
                          loading={busy}
                          onPress={() => handleAction('suspend_company', selected)}
                          style={{ flex: 1 }}
                        />
                      )}
                      {['suspended', 'deactivated', 'rejected'].includes(selected.status) && (
                        <PrimaryButton
                          title="Reactivate Company"
                          loading={busy}
                          onPress={() => handleAction('reactivate_company', selected)}
                          style={{ flex: 1 }}
                        />
                      )}
                      {selected.status !== 'deactivated' && (
                        <PrimaryButton
                          title="Deactivate"
                          variant="danger"
                          loading={busy}
                          onPress={() => handleAction('deactivate_company', selected)}
                          style={{ flex: 1 }}
                        />
                      )}
                    </View>
                  </Card>

                  <Card>
                    <Text style={styles.cardHeading}>Subscription &amp; Free Access</Text>
                    <View style={styles.planRow}>
                      {(['FREE_TRIAL', 'BASIC', 'BUSINESS', 'ENTERPRISE'] as const).map((p) => (
                        <Pressable
                          key={p}
                          onPress={() => setPlanName(p)}
                          style={[styles.planChip, planName === p && styles.planChipActive]}
                        >
                          <Text
                            style={[
                              styles.planChipText,
                              planName === p && { color: '#FFFFFF' },
                            ]}
                          >
                            {p.replace('_', ' ')}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <FieldInput
                      label="Employee Limit"
                      value={empLimit}
                      onChangeText={setEmpLimit}
                      keyboardType="number-pad"
                    />
                    <FieldInput
                      label="Storage Limit (MB)"
                      value={storageLimit}
                      onChangeText={setStorageLimit}
                      keyboardType="number-pad"
                    />
                    <FieldInput
                      label="Expiry Date (YYYY-MM-DD)"
                      value={endDate}
                      onChangeText={setEndDate}
                    />
                    <View style={styles.btnWrap}>
                      <PrimaryButton
                        title="Save Plan"
                        loading={busy}
                        onPress={() => handleSaveSubscription()}
                        style={{ flex: 1 }}
                      />
                      <PrimaryButton
                        title="+1 Year Free"
                        variant="navy"
                        loading={busy}
                        onPress={() => {
                          const d = new Date();
                          d.setFullYear(d.getFullYear() + 1);
                          handleSaveSubscription(d.toISOString().slice(0, 10));
                        }}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </Card>

                  <Card>
                    <Text style={styles.cardHeading}>
                      Edit Profile, Social Links &amp; Notice Board
                    </Text>
                    <FieldInput label="Company Name" value={editName} onChangeText={setEditName} />
                    <FieldInput label="Phone" value={editPhone} onChangeText={setEditPhone} />
                    <FieldInput label="Website" value={editWebsite} onChangeText={setEditWebsite} autoCapitalize="none" />
                    <FieldInput label="Instagram URL" value={editInstagram} onChangeText={setEditInstagram} autoCapitalize="none" />
                    <FieldInput label="Facebook URL" value={editFacebook} onChangeText={setEditFacebook} autoCapitalize="none" />
                    <FieldInput label="LinkedIn URL" value={editLinkedin} onChangeText={setEditLinkedin} autoCapitalize="none" />
                    <FieldInput label="YouTube URL" value={editYoutube} onChangeText={setEditYoutube} autoCapitalize="none" />
                    <FieldInput label="Notice Title" value={editNoticeTitle} onChangeText={setEditNoticeTitle} />
                    <FieldInput label="Notice Message" value={editNoticeMsg} onChangeText={setEditNoticeMsg} multiline />
                    <PrimaryButton
                      title="Save Company Details"
                      loading={busy}
                      onPress={handleSaveCompanyDetails}
                      style={{ marginBottom: 8 }}
                    />
                    {selected.banner_media_path ? (
                      <PrimaryButton
                        title="Remove Ad Banner"
                        variant="danger"
                        loading={busy}
                        onPress={handleRemoveBanner}
                      />
                    ) : null}
                  </Card>
                </>
              )}

              {modalTab === 'members' && (
                <>
                  {members.length === 0 ? (
                    <EmptyState
                      icon={<Users size={28} color="#94A3B8" />}
                      title="No members yet"
                      subtitle="Approved admins & employees will appear here."
                    />
                  ) : (
                    members.map((m) => (
                      <Card key={m.id}>
                        <View style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.compName}>{m.full_name}</Text>
                            <Text style={styles.adminText}>
                              {m.employee_id ?? '—'} • {m.role.toUpperCase()}
                            </Text>
                            <Text style={styles.adminText}>{m.email}</Text>
                          </View>
                          <StatusBadge status={m.status} />
                        </View>
                        <View style={[styles.actionRow, { marginTop: 10 }]}>
                          {m.status === 'active' ? (
                            <Pressable
                              onPress={() => handleMemberStatus(m, 'blocked')}
                              style={styles.rejectBtn}
                            >
                              <Text style={styles.rejectText}>Block User</Text>
                            </Pressable>
                          ) : (
                            <Pressable
                              onPress={() => handleMemberStatus(m, 'active')}
                              style={styles.approveBtn}
                            >
                              <Text style={styles.approveText}>Activate User</Text>
                            </Pressable>
                          )}
                        </View>
                      </Card>
                    ))
                  )}
                </>
              )}

              {modalTab === 'reports' && (
                <>
                  {reports.length === 0 ? (
                    <EmptyState
                      icon={<FileText size={28} color="#94A3B8" />}
                      title="No reports yet"
                      subtitle="Daily reports submitted by this company appear here."
                    />
                  ) : (
                    reports.map((r) => (
                      <Card key={r.id}>
                        <Pressable
                          onPress={() => {
                            setSelected(null);
                            router.push(`/report/${r.id}`);
                          }}
                          style={styles.rowBetween}
                        >
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={styles.compName}>
                              {r.report_code} • {r.report_date}
                            </Text>
                            <Text style={styles.adminText} numberOfLines={2}>
                              {r.work_summary || r.customer_name || 'Daily Report'}
                            </Text>
                          </View>
                          <ChevronRight size={18} color="#2563EB" />
                        </Pressable>
                        <View style={[styles.rowBetween, { marginTop: 8 }]}>
                          <StatusBadge status={r.status} />
                          <Pressable
                            onPress={() => handleDeleteReport(r.id)}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                          >
                            <Trash2 size={14} color="#DC2626" />
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#DC2626' }}>
                              Delete
                            </Text>
                          </Pressable>
                        </View>
                      </Card>
                    ))
                  )}
                </>
              )}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F7FB' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    margin: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: { flex: 1, paddingVertical: 11, paddingLeft: 8, fontSize: 14, color: '#0F172A' },
  tabRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, marginBottom: 4 },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  tabPillActive: { backgroundColor: '#1D6CE0', borderColor: '#1D6CE0' },
  tabText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  tabTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  compName: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  codePill: {
    alignSelf: 'flex-start',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  codeText: { fontSize: 11, fontWeight: '800', color: '#2563EB' },
  adminText: { fontSize: 12, color: '#64748B', marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  approveBtn: {
    flex: 1,
    backgroundColor: '#16A34A',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  approveText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  rejectBtn: {
    flex: 1,
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  rejectText: { color: '#DC2626', fontSize: 13, fontWeight: '800' },
  modalHeader: {
    backgroundColor: '#0E2954',
    paddingTop: 18,
    paddingBottom: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  modalSub: { fontSize: 11, fontWeight: '600', color: '#93C5FD', marginTop: 2 },
  modalTabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalTabBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  modalTabBtnActive: { borderBottomColor: '#2563EB' },
  modalTabText: { fontSize: 13, fontWeight: '700', color: '#64748B' },
  modalTabTextActive: { color: '#2563EB' },
  cardHeading: { fontSize: 14, fontWeight: '800', color: '#0E2954', marginBottom: 10 },
  btnWrap: { flexDirection: 'row', gap: 10 },
  planRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  planChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  planChipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  planChipText: { fontSize: 11, fontWeight: '700', color: '#334155' },
});
