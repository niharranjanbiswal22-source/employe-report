import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Href, useRouter } from 'expo-router';
import {
  BarChart3,
  Building2,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  LogOut,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';

export default function SuperAdminDashboardMobile() {
  const router = useRouter();
  const { profile, signOut } = useAuth();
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
        <View style={styles.badge}>
          <ShieldCheck size={14} color="#FDE047" />
          <Text style={styles.heroSub}>Full Super Admin Access</Text>
        </View>
        <Text style={styles.heroTitle}>{profile?.full_name ?? 'Platform Owner'}</Text>
        <Text style={styles.heroEmail}>{profile?.email}</Text>
      </View>

      <View style={styles.grid2}>
        <View style={styles.gridRow}>
          <Pressable
            onPress={() => router.push('/(super-admin)')}
            style={[styles.kpiCard, { backgroundColor: '#EBF3FF' }]}
          >
            <Building2 size={20} color="#2563EB" />
            <Text style={styles.kpiLabel}>Total Companies</Text>
            <Text style={styles.kpiVal}>{stats.companies}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(super-admin)')}
            style={[styles.kpiCard, { backgroundColor: '#FEF6E4' }]}
          >
            <Clock size={20} color="#D97706" />
            <Text style={styles.kpiLabel}>Pending Approvals</Text>
            <Text style={styles.kpiVal}>{stats.pending}</Text>
          </Pressable>
        </View>
        <View style={styles.gridRow}>
          <Pressable
            onPress={() => router.push('/(super-admin)')}
            style={[styles.kpiCard, { backgroundColor: '#E8F8EE' }]}
          >
            <Users size={20} color="#16A34A" />
            <Text style={styles.kpiLabel}>Total Employees</Text>
            <Text style={styles.kpiVal}>{stats.employees}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(super-admin)')}
            style={[styles.kpiCard, { backgroundColor: '#F1EEFF' }]}
          >
            <FileText size={20} color="#7C3AED" />
            <Text style={styles.kpiLabel}>Submitted Reports</Text>
            <Text style={styles.kpiVal}>{stats.reports}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.menuCard}>
        <Text style={styles.menuHeading}>Quick Platform Controls</Text>
        <Pressable onPress={() => router.push('/(super-admin)')} style={styles.menuRow}>
          <Building2 size={18} color="#2563EB" />
          <Text style={styles.menuText}>Manage Companies, Users, Reports &amp; Plans</Text>
          <ChevronRight size={17} color="#94A3B8" />
        </Pressable>
        <Pressable onPress={() => router.push('/(super-admin)/payments' as Href)} style={styles.menuRow}>
          <CreditCard size={18} color="#7C3AED" />
          <Text style={styles.menuText}>Recharges, Who Paid &amp; Subscription Plans</Text>
          <ChevronRight size={17} color="#94A3B8" />
        </Pressable>
        <Pressable onPress={() => router.push('/(super-admin)/analytics')} style={styles.menuRow}>
          <BarChart3 size={18} color="#16A34A" />
          <Text style={styles.menuText}>Platform Analytics</Text>
          <ChevronRight size={17} color="#94A3B8" />
        </Pressable>
        <Pressable onPress={() => router.push('/(super-admin)/settings')} style={styles.menuRow}>
          <Settings size={18} color="#0E2954" />
          <Text style={styles.menuText}>Razorpay, Email OTP &amp; WhatsApp Settings</Text>
          <ChevronRight size={17} color="#94A3B8" />
        </Pressable>
        <Pressable onPress={signOut} style={[styles.menuRow, { borderBottomWidth: 0 }]}>
          <LogOut size={18} color="#DC2626" />
          <Text style={[styles.menuText, { color: '#DC2626' }]}>Logout</Text>
          <ChevronRight size={17} color="#FCA5A5" />
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  scroll: { padding: 16, paddingBottom: 32 },
  hero: {
    backgroundColor: '#0E2954',
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 6,
  },
  heroSub: { color: '#FDE047', fontSize: 11, fontWeight: '800' },
  heroTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 2 },
  heroEmail: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  grid2: { gap: 10, marginBottom: 16 },
  gridRow: { flexDirection: 'row', gap: 10 },
  kpiCard: { flex: 1, minWidth: 0, borderRadius: 16, padding: 16 },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: BRAND.colors.text, marginTop: 10 },
  kpiVal: { fontSize: 24, fontWeight: '800', color: '#0F172A', marginTop: 4 },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  menuHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0E2954',
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  menuText: { flex: 1, fontSize: 13.5, fontWeight: '700', color: '#0F172A' },
});
