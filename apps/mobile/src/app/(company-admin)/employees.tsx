import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { showAlert } from '@/lib/alert';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ChevronRight,
  FileText,
  KeyRound,
  Plus,
  Search,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, FieldInput, PrimaryButton, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { extractEdgeFunctionError, supabase } from '@/lib/supabase';
import { getSignedAvatarUrls } from '@/lib/storage';
import { getLocalDateStr } from '@/lib/validation';
import { Department, Profile, Report } from '@/types/database';

export default function CompanyEmployeesScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const [members, setMembers] = useState<Profile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [avatarMap, setAvatarMap] = useState<Record<string, string>>({});
  const [todayStatusByEmp, setTodayStatusByEmp] = useState<Record<string, Report>>({});
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  // Add Member Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmployeeId, setNewEmployeeId] = useState('');
  const [newDesignation, setNewDesignation] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDeptId, setNewDeptId] = useState<string>('');
  const [newRole, setNewRole] = useState<'employee' | 'company_admin'>('employee');
  const [savingNew, setSavingNew] = useState(false);

  // Selected Employee Details Modal (Daily Reports first, plus Profile & Controls tab)
  const [selectedEmp, setSelectedEmp] = useState<Profile | null>(null);
  const [empModalTab, setEmpModalTab] = useState<'reports' | 'controls'>('reports');
  const [editEmployeeId, setEditEmployeeId] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editDeptId, setEditDeptId] = useState('');
  const [empLogins, setEmpLogins] = useState<{ logged_in_at: string; platform: string | null }[]>([]);
  const [empReports, setEmpReports] = useState<Report[]>([]);

  const todayStr = getLocalDateStr();

  const loadMembers = useCallback(async () => {
    if (!profile?.company_id) return;
    setLoading(true);
    try {
      const [{ data: memData }, { data: deptData }, { data: todayRpts }] = await Promise.all([
        supabase
          .from('profiles')
          .select('*, departments(department_name)')
          .eq('company_id', profile.company_id)
          .order('role', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('departments')
          .select('*')
          .eq('company_id', profile.company_id)
          .order('department_name'),
        supabase
          .from('reports')
          .select('*')
          .eq('company_id', profile.company_id)
          .eq('report_date', todayStr)
          .neq('status', 'draft')
          .order('created_at', { ascending: false }),
      ]);

      const list = (memData ?? []) as Profile[];
      setMembers(list);

      const signed = await getSignedAvatarUrls(list.map((m) => m.avatar_url));
      setAvatarMap(signed);

      const todayMap: Record<string, Report> = {};
      ((todayRpts ?? []) as Report[]).forEach((r) => {
        if (!todayMap[r.employee_id]) todayMap[r.employee_id] = r;
      });
      setTodayStatusByEmp(todayMap);

      const depts = (deptData ?? []) as Department[];
      setDepartments(depts);
      if (depts.length > 0 && !newDeptId) setNewDeptId(depts[0].id);
    } finally {
      setLoading(false);
    }
  }, [profile?.company_id, newDeptId, todayStr]);

  useFocusEffect(
    useCallback(() => {
      loadMembers();
    }, [loadMembers])
  );

  const openMemberDetails = async (emp: Profile) => {
    setSelectedEmp(emp);
    setEmpModalTab('reports');
    setEditEmployeeId(emp.employee_id ?? '');
    setEditDesignation(emp.designation ?? '');
    setEditDeptId(emp.department_id ?? '');

    const [{ data: logins }, { data: rpts }] = await Promise.all([
      supabase
        .from('login_history')
        .select('logged_in_at, platform')
        .eq('user_id', emp.id)
        .order('logged_in_at', { ascending: false })
        .limit(8),
      supabase
        .from('reports')
        .select('*')
        .eq('employee_id', emp.id)
        .order('report_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(30),
    ]);
    setEmpLogins((logins ?? []) as { logged_in_at: string; platform: string | null }[]);
    setEmpReports((rpts ?? []) as Report[]);
  };

  const handleMemberAction = async (
    action:
      | 'approve_employee'
      | 'reject_employee'
      | 'block_employee'
      | 'unblock_employee'
      | 'deactivate_employee'
      | 'send_employee_password_reset',
    targetId: string
  ) => {
    const { data, error } = await supabase.functions.invoke('admin-actions', {
      body: { action, profileId: targetId },
    });
    if (error || data?.error) {
      const msg = await extractEdgeFunctionError(error, data, 'Action failed.');
      showAlert('Error', msg);
      return;
    }
    showAlert('Success', data?.message ?? 'Account updated.');
    setSelectedEmp(null);
    loadMembers();
  };

  const handleCreateMember = async () => {
    if (!newName.trim() || !newEmail.trim() || newPassword.length < 8) {
      showAlert('Invalid Input', 'Enter full name, email, and password (min 8 chars).');
      return;
    }
    setSavingNew(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: {
          action: 'create_company_member',
          fullName: newName.trim(),
          email: newEmail.trim().toLowerCase(),
          phone: newPhone.trim(),
          employeeId: newEmployeeId.trim().toUpperCase() || null,
          designation: newDesignation.trim(),
          departmentId: newDeptId || null,
          role: newRole,
          password: newPassword,
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Failed to add member.');
        showAlert('Error', msg);
        return;
      }
      setAddModalOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewEmployeeId('');
      setNewDesignation('');
      setNewPassword('');
      loadMembers();
      showAlert('Created', 'Team member account created.');
    } finally {
      setSavingNew(false);
    }
  };

  const handleSaveEmployeeEdit = async () => {
    if (!selectedEmp) return;
    const cleanedEmpId = editEmployeeId.trim().toUpperCase();
    if (!cleanedEmpId) {
      showAlert('Invalid Employee ID', 'Employee ID cannot be empty.');
      return;
    }
    const { data, error } = await supabase.functions.invoke('admin-actions', {
      body: {
        action: 'update_member_profile',
        profileId: selectedEmp.id,
        employeeId: cleanedEmpId,
        designation: editDesignation.trim(),
        departmentId: editDeptId || null,
      },
    });
    if (error || data?.error) {
      const msg = await extractEdgeFunctionError(error, data, 'Failed to update employee.');
      showAlert('Error', msg);
      return;
    }
    showAlert('Updated', `Employee details & ID (${cleanedEmpId}) saved.`);
    setSelectedEmp(null);
    loadMembers();
  };

  const filtered = members.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.full_name.toLowerCase().includes(q) ||
      (m.employee_id ?? '').toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q)
    );
  });

  const renderAvatar = (m: Profile, size = 48) => {
    const signedUrl = m.avatar_url ? avatarMap[m.avatar_url] : null;
    const initials = m.full_name
      .split(' ')
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');

    if (signedUrl) {
      return (
        <Image
          source={{ uri: signedUrl }}
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#E2E8F0' }}
        />
      );
    }
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: m.role === 'company_admin' ? '#0E2954' : '#2563EB',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: Math.round(size * 0.36) }}>
          {initials}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.searchBar}>
          <Search size={18} color={BRAND.colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, email, employee ID..."
            style={styles.searchInput}
          />
        </View>
        <PrimaryButton
          title="Add"
          variant="navy"
          icon={<Plus size={16} color="#FFF" />}
          onPress={() => setAddModalOpen(true)}
          style={{ paddingHorizontal: 14, paddingVertical: 10 }}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadMembers} />}
        renderItem={({ item }) => {
          const todayRpt = todayStatusByEmp[item.id];
          return (
            <Pressable onPress={() => openMemberDetails(item)} style={styles.card}>
              <View style={styles.cardMainRow}>
                {renderAvatar(item, 50)}
                <View style={{ flex: 1 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.empName} numberOfLines={1}>
                      {item.full_name}
                    </Text>
                    <StatusBadge status={item.status} />
                  </View>
                  <Text style={styles.empMeta}>
                    {item.employee_id ?? '—'} •{' '}
                    {item.role === 'company_admin' ? 'Company Admin' : 'Employee'} •{' '}
                    {item.departments?.department_name ?? 'General'}
                  </Text>
                  <Text style={styles.empEmail} numberOfLines={1}>
                    {item.email}
                  </Text>

                  {item.role === 'employee' && (
                    <View style={styles.todayPillRow}>
                      <View
                        style={[
                          styles.todayPill,
                          { backgroundColor: todayRpt ? '#DCFCE7' : '#FEF3C7' },
                        ]}
                      >
                        <FileText size={11} color={todayRpt ? '#16A34A' : '#B45309'} />
                        <Text
                          style={[
                            styles.todayPillText,
                            { color: todayRpt ? '#16A34A' : '#B45309' },
                          ]}
                        >
                          {todayRpt
                            ? `Today: ${todayRpt.status.replace('_', ' ').toUpperCase()}`
                            : 'Today: Not Submitted'}
                        </Text>
                      </View>
                      <Text style={styles.tapHint}>Tap to view reports</Text>
                    </View>
                  )}
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </View>

              {item.status === 'pending_approval' && (
                <View style={[styles.row2, { marginTop: 10 }]}>
                  <PrimaryButton
                    title="Approve"
                    variant="success"
                    onPress={() => handleMemberAction('approve_employee', item.id)}
                    style={{ flex: 1, paddingVertical: 8 }}
                  />
                  <PrimaryButton
                    title="Reject"
                    variant="danger"
                    onPress={() => handleMemberAction('reject_employee', item.id)}
                    style={{ flex: 1, paddingVertical: 8 }}
                  />
                </View>
              )}
            </Pressable>
          );
        }}
      />

      {/* Add Member Modal */}
      <Modal visible={addModalOpen} animationType="slide" presentationStyle="pageSheet">
        <ScrollView contentContainerStyle={styles.modalScroll}>
          <View style={styles.rowBetween}>
            <Text style={styles.modalTitle}>Add Team Member</Text>
            <Pressable onPress={() => setAddModalOpen(false)}>
              <X size={22} color={BRAND.colors.navy} />
            </Pressable>
          </View>

          <View style={[styles.row2, { marginVertical: 14 }]}>
            {(['employee', 'company_admin'] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setNewRole(r)}
                style={[styles.roleChip, newRole === r && styles.roleChipActive]}
              >
                <Text style={[styles.roleChipText, newRole === r && { color: '#FFF' }]}>
                  {r === 'company_admin' ? 'Company Admin' : 'Employee'}
                </Text>
              </Pressable>
            ))}
          </View>

          <FieldInput label="Full Name *" value={newName} onChangeText={setNewName} />
          <FieldInput
            label="Email *"
            value={newEmail}
            onChangeText={setNewEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <FieldInput label="Mobile Number" value={newPhone} onChangeText={setNewPhone} />
          <FieldInput
            label="Employee ID (Optional - auto-generated if blank)"
            value={newEmployeeId}
            onChangeText={(t) => setNewEmployeeId(t.toUpperCase())}
            autoCapitalize="characters"
            placeholder="Leave blank to auto-generate (e.g. EMP004)"
          />
          <FieldInput label="Designation" value={newDesignation} onChangeText={setNewDesignation} />

          <Text style={styles.deptLabel}>Assign Department</Text>
          <View style={styles.deptWrap}>
            {departments.map((d) => (
              <Pressable
                key={d.id}
                onPress={() => setNewDeptId(d.id)}
                style={[styles.deptChip, newDeptId === d.id && styles.deptChipActive]}
              >
                <Text style={[styles.deptText, newDeptId === d.id && { color: '#FFF' }]}>
                  {d.department_name}
                </Text>
              </Pressable>
            ))}
          </View>

          <FieldInput
            label="Temporary Password (Min 8 chars) *"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
          />

          <PrimaryButton
            title="Create Account"
            variant="navy"
            loading={savingNew}
            onPress={handleCreateMember}
          />
        </ScrollView>
      </Modal>

      {/* Member Daily Reports & Profile Modal */}
      <Modal visible={Boolean(selectedEmp)} animationType="slide" presentationStyle="pageSheet">
        {selectedEmp && (
          <ScrollView contentContainerStyle={styles.modalScroll}>
            <View style={styles.modalHero}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                  {renderAvatar(selectedEmp, 54)}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalHeroName}>{selectedEmp.full_name}</Text>
                    <Text style={styles.modalHeroSub}>
                      {selectedEmp.employee_id} • {selectedEmp.departments?.department_name ?? 'General'}
                    </Text>
                    <Text style={styles.modalHeroSub}>{selectedEmp.email}</Text>
                  </View>
                </View>
                <Pressable onPress={() => setSelectedEmp(null)} style={{ padding: 4 }}>
                  <X size={22} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>

            <View style={styles.tabSwitch}>
              <Pressable
                onPress={() => setEmpModalTab('reports')}
                style={[styles.tabBtn, empModalTab === 'reports' && styles.tabBtnActive]}
              >
                <Text
                  style={[styles.tabBtnText, empModalTab === 'reports' && { color: '#FFFFFF' }]}
                >
                  Daily Reports ({empReports.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setEmpModalTab('controls')}
                style={[styles.tabBtn, empModalTab === 'controls' && styles.tabBtnActive]}
              >
                <Text
                  style={[styles.tabBtnText, empModalTab === 'controls' && { color: '#FFFFFF' }]}
                >
                  Profile & Controls
                </Text>
              </Pressable>
            </View>

            {empModalTab === 'reports' ? (
              <View>
                {empReports.length === 0 ? (
                  <Card>
                    <Text style={styles.emptyReportText}>
                      No daily reports submitted by {selectedEmp.full_name} yet.
                    </Text>
                  </Card>
                ) : (
                  empReports.map((r) => (
                    <Pressable
                      key={r.id}
                      onPress={() => {
                        setSelectedEmp(null);
                        router.push(`/report/${r.id}`);
                      }}
                      style={styles.empReportCard}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={styles.empReportCode}>
                          {r.report_code ?? r.report_date} • {r.report_date}
                        </Text>
                        <StatusBadge status={r.status} />
                      </View>
                      <Text style={styles.empReportTitle}>{r.report_title}</Text>
                      {r.customer_name ? (
                        <Text style={styles.empReportCust}>Customer: {r.customer_name}</Text>
                      ) : null}
                      <Text style={styles.empReportSummary} numberOfLines={2}>
                        {r.work_summary}
                      </Text>
                      <View style={styles.viewReportFooter}>
                        <Text style={styles.viewReportLink}>View Daily Report →</Text>
                      </View>
                    </Pressable>
                  ))
                )}
              </View>
            ) : (
              <>
                <Card>
                  <FieldInput
                    label="Employee ID *"
                    value={editEmployeeId}
                    onChangeText={(t) => setEditEmployeeId(t.toUpperCase())}
                    autoCapitalize="characters"
                    placeholder="e.g. SMC-001"
                  />
                  <FieldInput
                    label="Designation"
                    value={editDesignation}
                    onChangeText={setEditDesignation}
                  />
                  <Text style={styles.deptLabel}>Department</Text>
                  <View style={styles.deptWrap}>
                    {departments.map((d) => (
                      <Pressable
                        key={d.id}
                        onPress={() => setEditDeptId(d.id)}
                        style={[styles.deptChip, editDeptId === d.id && styles.deptChipActive]}
                      >
                        <Text style={[styles.deptText, editDeptId === d.id && { color: '#FFF' }]}>
                          {d.department_name}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <PrimaryButton title="Save Changes" onPress={handleSaveEmployeeEdit} />
                </Card>

                {selectedEmp.id !== profile?.id && (
                  <Card style={{ marginTop: 12, gap: 8 }}>
                    <Text style={styles.sectionHeading}>Account Controls</Text>
                    {selectedEmp.status === 'active' && (
                      <PrimaryButton
                        title="Block Employee"
                        variant="danger"
                        icon={<ShieldBan size={16} color="#FFF" />}
                        onPress={() => handleMemberAction('block_employee', selectedEmp.id)}
                      />
                    )}
                    {selectedEmp.status === 'blocked' && (
                      <PrimaryButton
                        title="Unblock Employee"
                        variant="success"
                        icon={<ShieldCheck size={16} color="#FFF" />}
                        onPress={() => handleMemberAction('unblock_employee', selectedEmp.id)}
                      />
                    )}
                    {selectedEmp.status === 'pending_approval' && (
                      <PrimaryButton
                        title="Approve Employee"
                        variant="success"
                        icon={<UserCheck size={16} color="#FFF" />}
                        onPress={() => handleMemberAction('approve_employee', selectedEmp.id)}
                      />
                    )}
                    <PrimaryButton
                      title="Send Password Reset Email"
                      variant="outline"
                      icon={<KeyRound size={16} color={BRAND.colors.navy} />}
                      onPress={() =>
                        handleMemberAction('send_employee_password_reset', selectedEmp.id)
                      }
                    />
                    {selectedEmp.status !== 'deactivated' && (
                      <PrimaryButton
                        title="Deactivate Employee"
                        variant="outline"
                        onPress={() => handleMemberAction('deactivate_employee', selectedEmp.id)}
                      />
                    )}
                  </Card>
                )}

                <Card style={{ marginTop: 12 }}>
                  <Text style={styles.sectionHeading}>Recent Login History</Text>
                  {empLogins.length === 0 ? (
                    <Text style={styles.empMeta}>No logins recorded yet.</Text>
                  ) : (
                    empLogins.map((l, idx) => (
                      <Text key={idx} style={styles.historyLine}>
                        • {new Date(l.logged_in_at).toLocaleString()} ({l.platform ?? 'mobile'})
                      </Text>
                    ))
                  )}
                </Card>
              </>
            )}
          </ScrollView>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BRAND.colors.background },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 16, paddingBottom: 8 },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  searchInput: { flex: 1, paddingVertical: 10, paddingLeft: 8, fontSize: 14 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: BRAND.radii.lg,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    padding: 14,
    marginBottom: 10,
  },
  cardMainRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  row2: { flexDirection: 'row', gap: 10 },
  empName: { fontSize: 15, fontWeight: '800', color: BRAND.colors.navy, flex: 1 },
  empMeta: { fontSize: 12, color: BRAND.colors.blue, fontWeight: '600', marginTop: 3 },
  empEmail: { fontSize: 12, color: BRAND.colors.textMuted, marginTop: 2 },
  todayPillRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  todayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  todayPillText: { fontSize: 10, fontWeight: '800' },
  tapHint: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  modalScroll: { padding: 16, paddingBottom: 40, backgroundColor: BRAND.colors.background, flexGrow: 1 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: BRAND.colors.navy },
  modalHero: {
    backgroundColor: '#0E2954',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  modalHeroName: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  modalHeroSub: { fontSize: 12, color: '#BFDBFE', marginTop: 2 },
  tabSwitch: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    marginBottom: 14,
  },
  tabBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  tabBtnActive: { backgroundColor: '#1D6CE0' },
  tabBtnText: { fontSize: 13, fontWeight: '700', color: '#0E2954' },
  emptyReportText: { fontSize: 13, color: '#64748B', textAlign: 'center', paddingVertical: 12 },
  empReportCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    padding: 14,
    marginBottom: 10,
  },
  empReportCode: { fontSize: 11, fontWeight: '800', color: BRAND.colors.blue },
  empReportTitle: { fontSize: 15, fontWeight: '800', color: BRAND.colors.navy, marginTop: 6 },
  empReportCust: { fontSize: 12, fontWeight: '600', color: '#334155', marginTop: 2 },
  empReportSummary: { fontSize: 13, color: BRAND.colors.textMuted, marginTop: 4 },
  viewReportFooter: { marginTop: 10, alignItems: 'flex-end' },
  viewReportLink: { fontSize: 12, fontWeight: '800', color: '#1D6CE0' },
  roleChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    backgroundColor: '#FFF',
    alignItems: 'center',
  },
  roleChipActive: { backgroundColor: BRAND.colors.navy, borderColor: BRAND.colors.navy },
  roleChipText: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
  deptLabel: { fontSize: 13, fontWeight: '600', color: BRAND.colors.navy, marginBottom: 8 },
  deptWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  deptChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    backgroundColor: '#FFF',
  },
  deptChipActive: { backgroundColor: BRAND.colors.blue, borderColor: BRAND.colors.blue },
  deptText: { fontSize: 12, fontWeight: '600', color: BRAND.colors.navy },
  sectionHeading: { fontSize: 15, fontWeight: '800', color: BRAND.colors.navy, marginBottom: 8 },
  historyLine: { fontSize: 12, color: BRAND.colors.text, marginBottom: 4 },
});
