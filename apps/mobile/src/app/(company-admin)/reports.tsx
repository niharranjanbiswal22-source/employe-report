import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { FileSpreadsheet, FileText, Search } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { EmptyState, PrimaryButton, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { exportReportsToExcel } from '@/lib/exports';
import { getLocalDateStr } from '@/lib/validation';
import { Department, Report } from '@/types/database';

type DatePreset = 'all' | 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month';

function getPresetBounds(preset: DatePreset): { start?: string; end?: string } {
  const now = new Date();
  const fmt = (d: Date) => getLocalDateStr(d);
  if (preset === 'today') {
    const s = fmt(now);
    return { start: s, end: s };
  }
  if (preset === 'yesterday') {
    const y = new Date(now.getTime() - 86400000);
    const s = fmt(y);
    return { start: s, end: s };
  }
  if (preset === 'this_week') {
    const day = now.getDay() === 0 ? 7 : now.getDay();
    const mon = new Date(now.getTime() - (day - 1) * 86400000);
    return { start: fmt(mon), end: fmt(now) };
  }
  if (preset === 'last_week') {
    const day = now.getDay() === 0 ? 7 : now.getDay();
    const thisMon = new Date(now.getTime() - (day - 1) * 86400000);
    const lastMon = new Date(thisMon.getTime() - 7 * 86400000);
    const lastSun = new Date(thisMon.getTime() - 86400000);
    return { start: fmt(lastMon), end: fmt(lastSun) };
  }
  if (preset === 'this_month') {
    return { start: `${fmt(now).slice(0, 7)}-01`, end: fmt(now) };
  }
  if (preset === 'last_month') {
    const firstThis = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastPrev = new Date(firstThis.getTime() - 86400000);
    const firstPrev = new Date(lastPrev.getFullYear(), lastPrev.getMonth(), 1);
    return { start: fmt(firstPrev), end: fmt(lastPrev) };
  }
  return {};
}

export default function CompanyAdminReportsScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('all');

  const loadData = useCallback(async () => {
    if (!profile?.company_id) return;
    setLoading(true);
    try {
      const [{ data: rpts }, { data: depts }] = await Promise.all([
        supabase
          .from('reports')
          .select(
            '*, profiles(full_name, employee_id, designation, department_id, departments(department_name)), report_images(id)'
          )
          .eq('company_id', profile.company_id)
          .neq('status', 'draft')
          .order('report_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300),
        supabase
          .from('departments')
          .select('*')
          .eq('company_id', profile.company_id)
          .order('department_name'),
      ]);

      setReports((rpts ?? []) as Report[]);
      setDepartments((depts ?? []) as Department[]);
    } finally {
      setLoading(false);
    }
  }, [profile?.company_id]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    const bounds = getPresetBounds(datePreset);

    return reports.filter((r) => {
      if (selectedStatus !== 'all' && r.status !== selectedStatus) return false;
      if (selectedDeptId !== 'all' && r.profiles?.department_id !== selectedDeptId) return false;
      if (bounds.start && r.report_date < bounds.start) return false;
      if (bounds.end && r.report_date > bounds.end) return false;
      if (!q) return true;
      return (
        (r.profiles?.full_name ?? '').toLowerCase().includes(q) ||
        (r.profiles?.employee_id ?? '').toLowerCase().includes(q) ||
        (r.customer_name ?? '').toLowerCase().includes(q) ||
        (r.report_code ?? '').toLowerCase().includes(q) ||
        r.report_title.toLowerCase().includes(q)
      );
    });
  }, [reports, search, datePreset, selectedStatus, selectedDeptId]);

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <View style={styles.searchBar}>
          <Search size={18} color={BRAND.colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search employee name, ID, customer..."
            style={styles.searchInput}
          />
        </View>
        <PrimaryButton
          title="Excel"
          variant="navy"
          icon={<FileSpreadsheet size={16} color="#FFF" />}
          onPress={() => exportReportsToExcel(filteredReports, 'company-reports')}
          style={{ paddingHorizontal: 12, paddingVertical: 10 }}
        />
      </View>

      {/* Date Presets */}
      <View style={{ flexShrink: 0, marginBottom: 6 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {(
            [
              ['all', 'All Dates'],
              ['today', 'Today'],
              ['yesterday', 'Yesterday'],
              ['this_week', 'This Week'],
              ['last_week', 'Last Week'],
              ['this_month', 'This Month'],
              ['last_month', 'Last Month'],
            ] as [DatePreset, string][]
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setDatePreset(key)}
              style={[styles.chip, datePreset === key && styles.chipActive]}
            >
              <Text style={[styles.chipText, datePreset === key && styles.chipTextActive]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Status + Department Filter */}
      <View style={{ flexShrink: 0, marginBottom: 6 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {['all', 'submitted', 'under_review', 'reviewed', 'correction_requested', 'resubmitted'].map(
            (st) => (
              <Pressable
                key={st}
                onPress={() => setSelectedStatus(st)}
                style={[styles.chip, selectedStatus === st && styles.chipBlue]}
              >
                <Text style={[styles.chipText, selectedStatus === st && styles.chipTextActive]}>
                  {st === 'all' ? 'All Status' : st.replace('_', ' ')}
                </Text>
              </Pressable>
            )
          )}
          <Pressable
            onPress={() => setSelectedDeptId('all')}
            style={[styles.chip, selectedDeptId === 'all' && styles.chipActive]}
          >
            <Text style={[styles.chipText, selectedDeptId === 'all' && styles.chipTextActive]}>
              All Depts
            </Text>
          </Pressable>
          {departments.map((d) => (
            <Pressable
              key={d.id}
              onPress={() => setSelectedDeptId(d.id)}
              style={[styles.chip, selectedDeptId === d.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, selectedDeptId === d.id && styles.chipTextActive]}>
                {d.department_name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filteredReports}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} />}
        ListEmptyComponent={
          loading ? undefined : (
            <EmptyState
              icon={<FileText size={32} color={BRAND.colors.textMuted} />}
              title="No Matching Reports"
              subtitle="Adjust your search or date filters."
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/report/${item.id}`)} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.code}>
                {item.report_code} • {item.profiles?.employee_id ?? '—'}
              </Text>
              <StatusBadge status={item.status} />
            </View>
            <Text style={styles.empName}>
              {item.profiles?.full_name} ({item.profiles?.departments?.department_name ?? 'General'})
            </Text>
            <Text style={styles.title}>{item.report_title}</Text>
            {item.customer_name ? (
              <Text style={styles.customer}>Customer: {item.customer_name}</Text>
            ) : null}
            <Text style={styles.summary} numberOfLines={2}>
              {item.work_summary}
            </Text>
            <View style={[styles.rowBetween, { marginTop: 10 }]}>
              <Text style={styles.meta}>
                {item.report_date} •{' '}
                {item.submitted_at ? new Date(item.submitted_at).toLocaleTimeString() : '—'}
              </Text>
              <Text style={styles.meta}>Photos: {item.report_images?.length ?? 0}</Text>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BRAND.colors.background },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 16, paddingBottom: 8 },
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
  chipScroll: { flexGrow: 0, flexShrink: 0, marginBottom: 6 },
  chipRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingVertical: 2, alignItems: 'center' },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  chipActive: { backgroundColor: BRAND.colors.navy, borderColor: BRAND.colors.navy },
  chipBlue: { backgroundColor: BRAND.colors.blue, borderColor: BRAND.colors.blue },
  chipText: { fontSize: 11, fontWeight: '600', color: BRAND.colors.text, textTransform: 'capitalize' },
  chipTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: BRAND.radii.lg,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    padding: 14,
    marginBottom: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 11, fontWeight: '700', color: BRAND.colors.blue },
  empName: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy, marginTop: 4 },
  title: { fontSize: 15, fontWeight: '800', color: BRAND.colors.navy, marginTop: 4 },
  customer: { fontSize: 12, fontWeight: '600', color: BRAND.colors.blue, marginTop: 2 },
  summary: { fontSize: 13, color: BRAND.colors.textMuted, marginTop: 4 },
  meta: { fontSize: 11, color: BRAND.colors.textMuted, fontWeight: '600' },
});
