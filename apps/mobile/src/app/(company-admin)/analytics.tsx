import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { FileSpreadsheet } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, PrimaryButton } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { exportReportsToExcel } from '@/lib/exports';
import { getLocalDateStr } from '@/lib/validation';
import { ComplianceRow, Report } from '@/types/database';

export default function CompanyAnalyticsScreen() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [compliance, setCompliance] = useState<ComplianceRow[]>([]);

  const loadAnalytics = useCallback(async () => {
    if (!profile?.company_id) return;
    setLoading(true);
    try {
      const todayStr = getLocalDateStr();
      const monthStartStr = `${todayStr.slice(0, 7)}-01`;

      const [{ data: rpts }, { data: compRows }] = await Promise.all([
        supabase
          .from('reports')
          .select('*, profiles(full_name, employee_id, departments(department_name))')
          .eq('company_id', profile.company_id)
          .neq('status', 'draft')
          .order('report_date', { ascending: false })
          .limit(300),
        supabase.rpc('calculate_company_compliance', {
          p_company_id: profile.company_id,
          p_start_date: monthStartStr,
          p_end_date: todayStr,
        }),
      ]);

      setReports((rpts ?? []) as Report[]);
      setCompliance((compRows ?? []) as ComplianceRow[]);
    } finally {
      setLoading(false);
    }
  }, [profile?.company_id]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  // Aggregate department activity
  const deptCounts = new Map<string, number>();
  reports.forEach((r) => {
    const dept = r.profiles?.departments?.department_name ?? 'General';
    deptCounts.set(dept, (deptCounts.get(dept) ?? 0) + 1);
  });
  const deptEntries = Array.from(deptCounts.entries()).slice(0, 6);
  const maxDept = Math.max(1, ...deptEntries.map(([, v]) => v));

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadAnalytics} />}
    >
      <Card style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.heading}>Department-Wise Activity</Text>
          <PrimaryButton
            title="Export Excel"
            variant="navy"
            icon={<FileSpreadsheet size={15} color="#FFF" />}
            onPress={() => exportReportsToExcel(reports, 'analytics-reports')}
            style={{ paddingHorizontal: 12, paddingVertical: 8 }}
          />
        </View>

        {deptEntries.length === 0 ? (
          <Text style={styles.emptyText}>No submitted reports yet.</Text>
        ) : (
          <Svg width="100%" height={deptEntries.length * 42 + 12}>
            {deptEntries.map(([name, val], i) => {
              const barWidth = Math.max(20, Math.round((val / maxDept) * 190));
              const y = i * 40 + 8;
              return (
                <React.Fragment key={name}>
                  <SvgText x={0} y={y + 16} fontSize={12} fill={BRAND.colors.navy} fontWeight="600">
                    {name.slice(0, 14)}
                  </SvgText>
                  <Rect x={115} y={y + 4} width={barWidth} height={18} rx={6} fill={BRAND.colors.blue} />
                  <SvgText x={115 + barWidth + 8} y={y + 17} fontSize={12} fill={BRAND.colors.navy} fontWeight="700">
                    {val}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        )}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.heading}>Employee Reporting Compliance (This Month)</Text>
        <Text style={styles.sub}>
          Excludes weekly holidays, company holidays, and approved employee leave.
        </Text>
        {compliance.map((c) => (
          <View key={c.employee_profile_id} style={styles.compRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.empName}>
                {c.employee_name} ({c.employee_code ?? '—'})
              </Text>
              <Text style={styles.empSub}>
                {c.department_name} • Submitted {c.submitted_days}/{c.required_days} days • Leave:{' '}
                {c.leave_days}d
              </Text>
            </View>
            <Text style={styles.pct}>{c.compliance_percent}%</Text>
          </View>
        ))}
        {compliance.length === 0 && <Text style={styles.emptyText}>No active employees yet.</Text>}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 32 },
  card: { marginBottom: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  heading: { fontSize: 16, fontWeight: '800', color: BRAND.colors.navy },
  sub: { fontSize: 12, color: BRAND.colors.textMuted, marginTop: 4, marginBottom: 10 },
  emptyText: { fontSize: 13, color: BRAND.colors.textMuted, marginTop: 8 },
  compRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: BRAND.colors.border,
  },
  empName: { fontSize: 14, fontWeight: '700', color: BRAND.colors.navy },
  empSub: { fontSize: 12, color: BRAND.colors.textMuted, marginTop: 2 },
  pct: { fontSize: 16, fontWeight: '800', color: BRAND.colors.blue },
});
