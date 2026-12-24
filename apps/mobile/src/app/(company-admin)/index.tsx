import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { getLocalDateStr } from '@/lib/validation';
import Svg, { Circle, Defs, LinearGradient, Path, Polyline, Stop, Text as SvgText } from 'react-native-svg';
import { Building2, Calendar, ChevronDown, Clock, CreditCard, Star, Trophy, Users } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { useAuth } from '@/context/AuthContext';
import { getSignedCompanyLogoUrl } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { ComplianceRow, Report } from '@/types/database';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DONUT_COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#7C3AED'];

export default function CompanyAdminDashboardScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const company = profile?.companies;

  const [refreshing, setRefreshing] = useState(false);
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);
  const [weeklySeries, setWeeklySeries] = useState<number[]>([0, 0, 0, 0, 0, 0, 0]);
  const [deptSlices, setDeptSlices] = useState<{ name: string; count: number; pct: number }[]>([]);
  const [subPlan, setSubPlan] = useState<{ plan_name: string; end_date: string; status: string } | null>(null);
  const [stats, setStats] = useState({
    totalEmployees: 0,
    todayReports: 0,
    pendingReports: 0,
    complianceAvg: 100,
  });

  useEffect(() => {
    if (!company?.logo_url) {
      setCompanyLogoUrl(null);
      return;
    }
    getSignedCompanyLogoUrl(company.logo_url).then(setCompanyLogoUrl);
  }, [company?.logo_url]);

  const loadDashboard = useCallback(async () => {
    if (!profile?.company_id) return;
    setRefreshing(true);
    try {
      const now = new Date();
      const todayStr = getLocalDateStr(now);
      const monthStartStr = `${todayStr.slice(0, 7)}-01`;
      const isoToday = now.getDay() === 0 ? 7 : now.getDay();
      const monday = getLocalDateStr(new Date(now.getTime() - (isoToday - 1) * 86400000));

      const [{ data: members }, { data: rpts }, { data: compRows }, { data: subRow }] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, status')
          .eq('company_id', profile.company_id)
          .eq('role', 'employee'),
        supabase
          .from('reports')
          .select('*, profiles(department_id, departments(department_name))')
          .eq('company_id', profile.company_id)
          .neq('status', 'draft')
          .order('report_date', { ascending: false })
          .limit(300),
        supabase.rpc('calculate_company_compliance', {
          p_company_id: profile.company_id,
          p_start_date: monthStartStr,
          p_end_date: todayStr,
        }),
        supabase
          .from('subscriptions')
          .select('plan_name, end_date, status')
          .eq('company_id', profile.company_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (subRow) setSubPlan(subRow as { plan_name: string; end_date: string; status: string });

      const empList = members ?? [];
      const rptList = (rpts ?? []) as Report[];
      const compliance = (compRows ?? []) as ComplianceRow[];
      const avgCompliance =
        compliance.length > 0
          ? Math.round(
              compliance.reduce((acc, c) => acc + Number(c.compliance_percent), 0) / compliance.length
            )
          : 100;

      // Weekly trend points Mon..Sun
      const pts = [0, 0, 0, 0, 0, 0, 0];
      const deptMap = new Map<string, number>();
      rptList.forEach((r) => {
        if (r.report_date >= monday) {
          const d = new Date(`${r.report_date}T00:00:00`);
          const idx = d.getDay() === 0 ? 6 : d.getDay() - 1;
          pts[idx] += 1;
        }
        const dept = r.profiles?.departments?.department_name ?? 'Others';
        deptMap.set(dept, (deptMap.get(dept) ?? 0) + 1);
      });

      const totalDept = Math.max(1, rptList.length);
      const slices = Array.from(deptMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([name, count]) => ({
          name,
          count,
          pct: Math.round((count / totalDept) * 100),
        }));

      setWeeklySeries(pts);
      setDeptSlices(slices);
      setStats({
        totalEmployees: empList.length,
        todayReports: rptList.filter((r) => r.report_date === todayStr).length,
        pendingReports: rptList.filter(
          (r) => r.status === 'submitted' || r.status === 'resubmitted'
        ).length,
        complianceAvg: avgCompliance,
      });
    } finally {
      setRefreshing(false);
    }
  }, [profile?.company_id]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard])
  );

  // Line chart coordinates
  const maxVal = Math.max(1, ...weeklySeries);
  const coords = weeklySeries.map((val, i) => {
    const x = 18 + i * 47;
    const y = 78 - Math.round((val / maxVal) * 58);
    return { x, y };
  });
  const linePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPath = `M${coords[0].x},85 L${coords
    .map((c) => `${c.x},${c.y}`)
    .join(' L')} L${coords[coords.length - 1].x},85 Z`;

  // Donut segments
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  let offsetAccum = 0;

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadDashboard} />}
    >
      {/* Navy Company Header */}
      <View style={styles.header}>
        <View style={styles.companyRow}>
          <View style={styles.logoIconBox}>
            {companyLogoUrl ? (
              <Image
                source={{ uri: companyLogoUrl }}
                style={{ width: 42, height: 42, borderRadius: 12 }}
                resizeMode="cover"
              />
            ) : (
              <Building2 size={22} color="#FFFFFF" />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.companyName}>{company?.company_name}</Text>
            <Text style={styles.companySub}>Code: {company?.company_code ?? '—'}</Text>
          </View>
          <ChevronDown size={20} color="#CBD5E1" />
        </View>
      </View>

      <View style={styles.body}>
        {/* 2x2 Pastel KPI Grid */}
        <View style={styles.grid2}>
          <View style={styles.gridRow}>
            <Pressable
              onPress={() => router.push('/(company-admin)/employees')}
              style={[styles.kpiCard, { backgroundColor: '#EBF3FF' }]}
            >
              <View style={[styles.kpiIcon, { backgroundColor: '#DBEAFE' }]}>
                <Users size={18} color="#2563EB" />
              </View>
              <Text style={styles.kpiLabel}>Total Employees</Text>
              <Text style={styles.kpiVal}>{stats.totalEmployees}</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push('/(company-admin)/reports')}
              style={[styles.kpiCard, { backgroundColor: '#E8F8EE' }]}
            >
              <View style={[styles.kpiIcon, { backgroundColor: '#D1FAE5' }]}>
                <Calendar size={18} color="#16A34A" />
              </View>
              <Text style={styles.kpiLabel}>Today&apos;s Reports</Text>
              <Text style={styles.kpiVal}>{stats.todayReports}</Text>
            </Pressable>
          </View>

          <View style={styles.gridRow}>
            <Pressable
              onPress={() => router.push('/(company-admin)/reports')}
              style={[styles.kpiCard, { backgroundColor: '#FEF6E4' }]}
            >
              <View style={[styles.kpiIcon, { backgroundColor: '#FEF3C7' }]}>
                <Trophy size={18} color="#D97706" />
              </View>
              <Text style={styles.kpiLabel}>Pending Reports</Text>
              <Text style={styles.kpiVal}>{stats.pendingReports}</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push('/(company-admin)/analytics')}
              style={[styles.kpiCard, { backgroundColor: '#F1EEFF' }]}
            >
              <View style={[styles.kpiIcon, { backgroundColor: '#E9D5FF' }]}>
                <Star size={18} color="#7C3AED" />
              </View>
              <Text style={styles.kpiLabel}>Compliance</Text>
              <Text style={styles.kpiVal}>{stats.complianceAvg}%</Text>
            </Pressable>
          </View>
        </View>

        {/* Report Analytics Line Chart */}
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={styles.cardTitle}>Report Analytics</Text>
            <Pressable
              onPress={() => router.push('/(company-admin)/analytics')}
              style={styles.weekPill}
            >
              <Text style={styles.weekPillText}>This Week</Text>
              <ChevronDown size={14} color="#334155" />
            </Pressable>
          </View>

          <Svg width="100%" height={112} viewBox="0 0 320 112">
            <Defs>
              <LinearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                <Stop offset="100%" stopColor="#2563EB" stopOpacity="0.0" />
              </LinearGradient>
            </Defs>
            <Path d={areaPath} fill="url(#areaFill)" />
            <Polyline fill="none" stroke="#1D6CE0" strokeWidth="2.8" points={linePoints} />
            {coords.map((c, idx) => (
              <React.Fragment key={DAYS[idx]}>
                <Circle cx={c.x} cy={c.y} r={4} fill="#FFFFFF" stroke="#1D6CE0" strokeWidth={2.4} />
                <SvgText
                  x={c.x}
                  y={104}
                  fontSize={11}
                  fill="#64748B"
                  textAnchor="middle"
                  fontWeight="600"
                >
                  {DAYS[idx]}
                </SvgText>
              </React.Fragment>
            ))}
          </Svg>
        </View>

        {/* Department Wise Donut Chart */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Department Wise</Text>
          <View style={styles.donutRow}>
            <Svg width={104} height={104} viewBox="0 0 100 100">
              {deptSlices.length === 0 ? (
                <Circle cx={50} cy={50} r={radius} stroke="#E2E8F0" strokeWidth={16} fill="none" />
              ) : (
                deptSlices.map((s, idx) => {
                  const dashLen = (s.pct / 100) * circumference;
                  const dashOffset = -offsetAccum;
                  offsetAccum += dashLen;
                  return (
                    <Circle
                      key={s.name}
                      cx={50}
                      cy={50}
                      r={radius}
                      fill="none"
                      stroke={DONUT_COLORS[idx % DONUT_COLORS.length]}
                      strokeWidth={16}
                      strokeDasharray={`${dashLen} ${circumference}`}
                      strokeDashoffset={dashOffset}
                      transform="rotate(-90 50 50)"
                    />
                  );
                })
              )}
            </Svg>

            <View style={{ flex: 1, gap: 8 }}>
              {deptSlices.length === 0 ? (
                <Text style={styles.emptyTxt}>No submitted reports yet.</Text>
              ) : (
                deptSlices.map((s, idx) => (
                  <View key={s.name} style={styles.legendRow}>
                    <View
                      style={[
                        styles.legendDot,
                        { backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] },
                      ]}
                    />
                    <Text style={styles.legendName} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={styles.legendPct}>{s.pct}%</Text>
                  </View>
                ))
              )}
            </View>
          </View>
        </View>

        {/* Subscription & Razorpay Billing Banner */}
        <Pressable
          onPress={() => router.push('/(company-admin)/subscription')}
          style={styles.subBanner}
        >
          <View style={styles.subIconBox}>
            <CreditCard size={18} color="#2563EB" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.subTitle}>
              Plan: {subPlan?.plan_name ?? 'FREE_TRIAL'} ({(subPlan?.status ?? 'trial').toUpperCase()})
            </Text>
            <Text style={styles.subMeta}>
              Valid until {subPlan?.end_date ?? '—'} • Tap to upgrade via Razorpay
            </Text>
          </View>
          <Text style={styles.subCta}>Upgrade</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  scroll: { paddingBottom: 28 },
  header: {
    backgroundColor: '#0E2954',
    paddingTop: 46,
    paddingBottom: 24,
    paddingHorizontal: 18,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  companyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyName: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  companySub: { color: '#93C5FD', fontSize: 12, fontWeight: '600', marginTop: 2 },
  body: { padding: 16 },
  grid2: { gap: 10, marginBottom: 14 },
  gridRow: { flexDirection: 'row', gap: 10 },
  kpiCard: { flex: 1, minWidth: 0, borderRadius: 16, padding: 14 },
  kpiIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: '#334155' },
  kpiVal: { fontSize: 22, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    padding: 16,
    marginBottom: 14,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  weekPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  weekPillText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  donutRow: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 12 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendName: { flex: 1, fontSize: 13, fontWeight: '600', color: '#334155' },
  legendPct: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  emptyTxt: { fontSize: 12, color: '#64748B' },
  subBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    padding: 14,
  },
  subIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTitle: { fontSize: 13, fontWeight: '800', color: '#0E2954' },
  subMeta: { fontSize: 11, color: '#64748B', marginTop: 2 },
  subCta: {
    backgroundColor: '#2563EB',
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    overflow: 'hidden',
  },
});
