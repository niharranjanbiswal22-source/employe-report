import React, { useCallback, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Menu,
  Plus,
  Star,
  Trophy,
  UserCheck,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { CompanyNoticeAndBanner } from '@/components/CompanyNoticeAndBanner';
import { CompanySocialLinksCard } from '@/components/CompanySocialLinksCard';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { getSignedAvatarUrls, getSignedCompanyBannerUrl, getSignedCompanyLogoUrl } from '@/lib/storage';
import { getLocalDateStr } from '@/lib/validation';
import { Report } from '@/types/database';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function EmployeeHomeScreen() {
  const router = useRouter();
  const { profile, unreadNotifications, refreshUnreadCount } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [todayReport, setTodayReport] = useState<Report | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [weeklyBars, setWeeklyBars] = useState<number[]>([0, 0, 0, 0, 0, 0, 0]);
  const [stats, setStats] = useState({
    total: 0,
    thisMonth: 0,
    compliance: 100,
    pending: 0,
  });

  const todayStr = getLocalDateStr();

  const loadDashboard = useCallback(async () => {
    if (!profile) return;
    setRefreshing(true);
    try {
      const monthStart = `${todayStr.slice(0, 7)}-01`;
      const [{ data: rpts }, avatarMap, compLogo, compBanner] = await Promise.all([
        supabase
          .from('reports')
          .select('*')
          .eq('employee_id', profile.id)
          .order('report_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(100),
        profile.avatar_url
          ? getSignedAvatarUrls([profile.avatar_url])
          : Promise.resolve({} as Record<string, string>),
        profile.companies?.logo_url
          ? getSignedCompanyLogoUrl(profile.companies.logo_url)
          : Promise.resolve(null),
        profile.companies?.banner_media_path
          ? getSignedCompanyBannerUrl(profile.companies.banner_media_path)
          : Promise.resolve(null),
      ]);
      setCompanyLogoUrl(compLogo);
      setBannerUrl(compBanner);

      if (profile.avatar_url && avatarMap[profile.avatar_url]) {
        setAvatarUrl(avatarMap[profile.avatar_url]);
      } else {
        setAvatarUrl(null);
      }

      const list = (rpts ?? []) as Report[];
      const todayCandidates = list.filter((r) => r.report_date === todayStr);
      const today =
        todayCandidates.find((r) => r.status !== 'draft') ?? todayCandidates[0] ?? null;
      const monthCount = list.filter(
        (r) => r.report_date >= monthStart && r.status !== 'draft'
      ).length;
      const pendingCount = list.filter(
        (r) => r.status === 'draft' || r.status === 'correction_requested'
      ).length;

      // Build Mon..Sun weekly activity counts
      const bars = [0, 0, 0, 0, 0, 0, 0];
      const now = new Date();
      const isoToday = now.getDay() === 0 ? 7 : now.getDay();
      const monday = getLocalDateStr(new Date(now.getTime() - (isoToday - 1) * 86400000));
      list.forEach((r) => {
        if (r.report_date >= monday && r.status !== 'draft') {
          const d = new Date(`${r.report_date}T00:00:00`);
          const idx = d.getDay() === 0 ? 6 : d.getDay() - 1;
          bars[idx] += 1;
        }
      });

      const elapsedDays = Math.max(1, Math.min(26, new Date().getDate()));
      const compliancePct = Math.min(100, Math.round((monthCount / elapsedDays) * 100));

      setTodayReport(today);
      setWeeklyBars(bars);
      setStats({
        total: list.length,
        thisMonth: monthCount,
        compliance: list.length === 0 ? 100 : compliancePct,
        pending: pendingCount,
      });
      await refreshUnreadCount();
    } finally {
      setRefreshing(false);
    }
  }, [profile, todayStr, refreshUnreadCount]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard])
  );

  const initials = (profile?.full_name ?? 'ER')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const maxBar = Math.max(1, ...weeklyBars);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadDashboard} />}
    >
      {/* Navy Curved Top Header */}
      <View style={styles.navyHeader}>
        <View style={styles.topActions}>
          <Pressable onPress={() => router.push('/(employee)/profile')} style={styles.iconBtn}>
            <Menu size={22} color="#FFFFFF" />
          </Pressable>
          {profile?.companies?.company_name ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'center', paddingHorizontal: 8 }}>
              {companyLogoUrl ? (
                <Image
                  source={{ uri: companyLogoUrl }}
                  style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.18)' }}
                  resizeMode="cover"
                />
              ) : null}
              <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                {profile.companies.company_name}
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={() => router.push('/(employee)/notifications')}
            style={styles.iconBtn}
          >
            <Bell size={22} color="#FFFFFF" />
            {unreadNotifications > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{unreadNotifications}</Text>
              </View>
            )}
          </Pressable>
        </View>

        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={{ width: 52, height: 52, borderRadius: 26 }} />
            ) : (
              <Text style={styles.avatarText}>{initials}</Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.helloText}>Hello,</Text>
            <Text style={styles.nameText}>{profile?.full_name}</Text>
            <Text style={styles.empIdText}>
              Employee ID: {profile?.employee_id ?? 'EMP001'}
            </Text>
          </View>
        </View>
      </View>

      {/* Overlapping Today's Report Card */}
      <View style={styles.contentWrap}>
        <View style={styles.todayCard}>
          <View
            style={[
              styles.todayCheck,
              {
                backgroundColor:
                  todayReport && todayReport.status !== 'draft' ? '#DCFCE7' : '#FEF3C7',
              },
            ]}
          >
            {todayReport && todayReport.status !== 'draft' ? (
              <CheckCircle2 size={24} color="#16A34A" />
            ) : (
              <Clock size={24} color="#D97706" />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.todayTitleRow}>
              <Text style={styles.todayTitle}>Today&apos;s Report</Text>
              <Text
                style={[
                  styles.todayStatus,
                  {
                    color:
                      todayReport && todayReport.status !== 'draft' ? '#16A34A' : '#D97706',
                  },
                ]}
              >
                {todayReport ? todayReport.status.replace('_', ' ') : 'Pending'}
              </Text>
            </View>
            <Text style={styles.todaySub}>
              {todayReport?.submitted_at
                ? new Date(todayReport.submitted_at).toLocaleString()
                : `${todayStr} • Ready to submit`}
            </Text>
          </View>
          <Pressable
            onPress={() =>
              todayReport
                ? router.push(`/report/${todayReport.id}`)
                : router.push('/(employee)/new-report')
            }
            style={styles.viewBtn}
          >
            <Text style={styles.viewBtnText}>{todayReport ? 'View' : 'Start'}</Text>
          </Pressable>
        </View>

        <View style={{ marginBottom: 14 }}>
          <CompanyNoticeAndBanner
            noticeTitle={profile?.companies?.notice_title}
            noticeMessage={profile?.companies?.notice_message}
            noticeUpdatedAt={profile?.companies?.notice_updated_at}
            bannerUrl={bannerUrl}
            bannerType={profile?.companies?.banner_media_type}
          />
        </View>

        {/* Primary CTA Button */}
        <Pressable
          onPress={() => router.push('/(employee)/new-report')}
          style={({ pressed }) => [
            styles.submitCta,
            { marginBottom: 14 },
            pressed && { opacity: 0.9 },
          ]}
        >
          <Plus size={18} color="#FFFFFF" />
          <Text style={styles.submitCtaText}>Submit Daily Report</Text>
        </Pressable>

        {/* 2x2 Pastel KPI Grid */}
        <View style={styles.grid2}>
          <View style={styles.gridRow}>
            <View style={[styles.kpiCard, { backgroundColor: '#EBF3FF' }]}>
              <View style={[styles.kpiIcon, { backgroundColor: '#DBEAFE' }]}>
                <UserCheck size={18} color="#2563EB" />
              </View>
              <Text style={styles.kpiLabel}>Total Reports</Text>
              <Text style={styles.kpiVal}>{stats.total}</Text>
            </View>

            <View style={[styles.kpiCard, { backgroundColor: '#E8F8EE' }]}>
              <View style={[styles.kpiIcon, { backgroundColor: '#D1FAE5' }]}>
                <Calendar size={18} color="#16A34A" />
              </View>
              <Text style={styles.kpiLabel}>This Month</Text>
              <Text style={styles.kpiVal}>{stats.thisMonth}</Text>
            </View>
          </View>

          <View style={styles.gridRow}>
            <View style={[styles.kpiCard, { backgroundColor: '#FEF6E4' }]}>
              <View style={[styles.kpiIcon, { backgroundColor: '#FEF3C7' }]}>
                <Trophy size={18} color="#D97706" />
              </View>
              <Text style={styles.kpiLabel}>Compliance</Text>
              <Text style={styles.kpiVal}>{stats.compliance}%</Text>
            </View>

            <View style={[styles.kpiCard, { backgroundColor: '#F1EEFF' }]}>
              <View style={[styles.kpiIcon, { backgroundColor: '#E9D5FF' }]}>
                <Star size={18} color="#7C3AED" />
              </View>
              <Text style={styles.kpiLabel}>Pending</Text>
              <Text style={styles.kpiVal}>{stats.pending}</Text>
            </View>
          </View>
        </View>

        {/* Performance Overview Chart */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Performance Overview</Text>
            <Pressable onPress={() => router.push('/(employee)/reports')}>
              <Text style={styles.chartLink}>View Analytics →</Text>
            </Pressable>
          </View>

          <Svg width="100%" height={118} viewBox="0 0 320 118">
            {weeklyBars.map((val, idx) => {
              const barH = Math.max(10, Math.round((val / maxBar) * 74));
              const x = 14 + idx * 44;
              const y = 86 - barH;
              return (
                <React.Fragment key={DAYS[idx]}>
                  <Rect x={x} y={y} width={22} height={barH} rx={5} fill="#2563EB" />
                  <SvgText
                    x={x + 11}
                    y={108}
                    fontSize={11}
                    fill="#64748B"
                    textAnchor="middle"
                    fontWeight="600"
                  >
                    {DAYS[idx]}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        </View>

        <View style={{ marginTop: 14 }}>
          <CompanySocialLinksCard company={profile?.companies} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  scroll: { paddingBottom: 24 },
  navyHeader: {
    backgroundColor: '#0E2954',
    paddingTop: 46,
    paddingHorizontal: 18,
    paddingBottom: 56,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
  },
  topActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconBtn: { padding: 4, position: 'relative' },
  bellBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#EF4444',
    borderRadius: 999,
    minWidth: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  bellBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#2563EB',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  helloText: { color: '#CBD5E1', fontSize: 13, fontWeight: '500' },
  nameText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 1 },
  empIdText: { color: '#93C5FD', fontSize: 12, fontWeight: '600', marginTop: 2 },
  contentWrap: { paddingHorizontal: 16, marginTop: -34 },
  todayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
    marginBottom: 14,
  },
  todayCheck: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  todayTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  todayStatus: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  todaySub: { fontSize: 11, color: '#64748B', marginTop: 3 },
  viewBtn: {
    backgroundColor: '#1D6CE0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  viewBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  grid2: { gap: 10, marginBottom: 14 },
  gridRow: { flexDirection: 'row', gap: 10 },
  kpiCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 16,
    padding: 14,
  },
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
  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    marginBottom: 14,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  chartTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  chartLink: { fontSize: 12, fontWeight: '700', color: '#2563EB' },
  submitCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1D6CE0',
    borderRadius: 14,
    height: 50,
    shadowColor: '#1D6CE0',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  submitCtaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
