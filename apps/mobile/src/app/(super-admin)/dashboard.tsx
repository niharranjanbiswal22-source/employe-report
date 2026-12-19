import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Building2, Clock, FileText, Users } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';

export default function SuperAdminDashboardMobile() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState({
    companies: 0,
    pending: 0,
    employees: 0,
    reports: 0,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: comps }, { count: empCount }, { count: rptCount }] = await Promise.all([
        supabase.from('companies').select('id, status'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'employee'),
        supabase.from('reports').select('id', { count: 'exact', head: true }).neq('status', 'draft'),
      ]);
      const cList = comps ?? [];
      setStats({
        companies: cList.length,
        pending: cList.filter((c) => c.status === 'pending').length,
        employees: empCount ?? 0,
        reports: rptCount ?? 0,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
    >
      <View style={styles.hero}>
        <Text style={styles.heroSub}>App Owner / Super Admin</Text>
        <Text style={styles.heroTitle}>{profile?.full_name ?? 'Platform Owner'}</Text>
        <Text style={styles.heroEmail}>{profile?.email}</Text>
      </View>

      <View style={styles.grid2}>
        <View style={[styles.kpiCard, { backgroundColor: '#EBF3FF' }]}>
          <Building2 size={20} color="#2563EB" />
          <Text style={styles.kpiLabel}>Total Companies</Text>
          <Text style={styles.kpiVal}>{stats.companies}</Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: '#FEF6E4' }]}>
          <Clock size={20} color="#D97706" />
          <Text style={styles.kpiLabel}>Pending Approvals</Text>
          <Text style={styles.kpiVal}>{stats.pending}</Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: '#E8F8EE' }]}>
          <Users size={20} color="#16A34A" />
          <Text style={styles.kpiLabel}>Total Employees</Text>
          <Text style={styles.kpiVal}>{stats.employees}</Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: '#F1EEFF' }]}>
          <FileText size={20} color="#7C3AED" />
          <Text style={styles.kpiLabel}>Submitted Reports</Text>
          <Text style={styles.kpiVal}>{stats.reports}</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  scroll: { padding: 16 },
  hero: {
    backgroundColor: '#0E2954',
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
  },
  heroSub: { color: '#93C5FD', fontSize: 12, fontWeight: '700' },
  heroTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 4 },
  heroEmail: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { width: '48.4%', borderRadius: 16, padding: 16 },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: BRAND.colors.text, marginTop: 10 },
  kpiVal: { fontSize: 24, fontWeight: '800', color: '#0F172A', marginTop: 4 },
});
