import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { Card } from '@/components/UI';
import { supabase } from '@/lib/supabase';

export default function SuperAdminAnalyticsMobile() {
  const [loading, setLoading] = useState(false);
  const [counts, setCounts] = useState({ active: 0, pending: 0, suspended: 0, rejected: 0 });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase.from('companies').select('status');
      const rows = data ?? [];
      setCounts({
        active: rows.filter((r) => r.status === 'active').length,
        pending: rows.filter((r) => r.status === 'pending').length,
        suspended: rows.filter((r) => r.status === 'suspended').length,
        rejected: rows.filter((r) => r.status === 'rejected').length,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const bars = [
    { label: 'Active', val: counts.active, color: '#16A34A' },
    { label: 'Pending', val: counts.pending, color: '#F59E0B' },
    { label: 'Susp.', val: counts.suspended, color: '#EA580C' },
    { label: 'Rej.', val: counts.rejected, color: '#DC2626' },
  ];
  const maxVal = Math.max(1, ...bars.map((b) => b.val));

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={{ padding: 16 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
    >
      <Card>
        <Text style={styles.title}>Company Status Distribution</Text>
        <Svg width="100%" height={140} viewBox="0 0 300 140">
          {bars.map((b, i) => {
            const h = Math.max(12, Math.round((b.val / maxVal) * 85));
            const x = 24 + i * 68;
            const y = 104 - h;
            return (
              <React.Fragment key={b.label}>
                <Rect x={x} y={y} width={34} height={h} rx={6} fill={b.color} />
                <SvgText x={x + 17} y={124} fontSize={11} fill="#334155" textAnchor="middle" fontWeight="700">
                  {b.label} ({b.val})
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  title: { fontSize: 16, fontWeight: '800', color: '#0E2954', marginBottom: 12 },
});
