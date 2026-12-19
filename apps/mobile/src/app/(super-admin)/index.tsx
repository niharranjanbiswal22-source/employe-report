import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { showAlert } from '@/lib/alert';
import { Building2, Search } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { EmptyState, StatusBadge } from '@/components/UI';
import { supabase } from '@/lib/supabase';
import { Company, Profile } from '@/types/database';

export default function SuperAdminCompaniesScreen() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [adminMap, setAdminMap] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'pending' | 'active'>('pending');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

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

  const handleAction = async (action: 'approve_company' | 'reject_company', company: Company) => {
    const { data, error } = await supabase.functions.invoke('admin-actions', {
      body: {
        action,
        companyId: company.id,
        reason: action === 'reject_company' ? 'Rejected by App Owner' : undefined,
      },
    });
    if (error || data?.error) {
      showAlert('Error', data?.error ?? error?.message ?? 'Action failed.');
      return;
    }
    showAlert(
      'Done',
      data?.company_code
        ? `${company.company_name} approved! Code: ${data.company_code}`
        : `${company.company_name} updated.`
    );
    loadCompanies();
  };

  const pendingCount = companies.filter((c) => c.status === 'pending').length;
  const activeCount = companies.filter((c) => c.status === 'active').length;

  const filtered = companies.filter((c) => {
    if (c.status !== tab) return false;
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
        <Pressable
          onPress={() => setTab('pending')}
          style={[styles.tabPill, tab === 'pending' && styles.tabPillActive]}
        >
          <Text style={[styles.tabText, tab === 'pending' && styles.tabTextActive]}>
            Pending ({pendingCount})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('active')}
          style={[styles.tabPill, tab === 'active' && styles.tabPillActive]}
        >
          <Text style={[styles.tabText, tab === 'active' && styles.tabTextActive]}>
            Active ({activeCount})
          </Text>
        </Pressable>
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
              subtitle="Company registrations appear here for App Owner management."
            />
          )
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.compName}>{item.company_name}</Text>
                <View style={styles.codePill}>
                  <Text style={styles.codeText}>{item.company_code ?? 'PENDING CODE'}</Text>
                </View>
                <Text style={styles.adminText}>Admin: {adminMap[item.id] ?? item.company_email}</Text>
              </View>
              <StatusBadge status={item.status} />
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
          </View>
        )}
      />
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
  tabRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 4 },
  tabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  tabPillActive: { backgroundColor: '#1D6CE0', borderColor: '#1D6CE0' },
  tabText: { fontSize: 13, fontWeight: '700', color: '#334155' },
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
  adminText: { fontSize: 12, color: '#64748B', marginTop: 6 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  approveBtn: {
    flex: 1,
    backgroundColor: '#22C55E',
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
});
