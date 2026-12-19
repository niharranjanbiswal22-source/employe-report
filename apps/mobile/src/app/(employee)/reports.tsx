import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight, FileText, Search } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { EmptyState, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { getSignedReportImageUrls } from '@/lib/storage';
import { Report } from '@/types/database';

const PAGE_SIZE = 20;

export default function MyReportsScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const loadReports = useCallback(
    async (reset = false) => {
      if (!profile) return;
      const targetPage = reset ? 0 : page;
      setLoading(true);
      try {
        let query = supabase
          .from('reports')
          .select('*, report_images(id, image_path)')
          .eq('employee_id', profile.id)
          .order('report_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(targetPage * PAGE_SIZE, targetPage * PAGE_SIZE + PAGE_SIZE - 1);

        if (statusFilter !== 'all') {
          query = query.eq('status', statusFilter);
        }
        if (search.trim()) {
          query = query.or(
            `report_title.ilike.%${search.trim()}%,customer_name.ilike.%${search.trim()}%,report_code.ilike.%${search.trim()}%`
          );
        }

        const { data } = await query;
        const rows = (data ?? []) as Report[];
        const paths = rows
          .flatMap((r) => (r.report_images ?? []).slice(0, 3).map((i) => i.image_path))
          .filter(Boolean);
        if (paths.length > 0) {
          const urls = await getSignedReportImageUrls(paths);
          setThumbMap((prev) => ({ ...prev, ...urls }));
        }

        if (reset) {
          setReports(rows);
          setPage(1);
        } else {
          setReports((prev) => [...prev, ...rows]);
          setPage(targetPage + 1);
        }
        setHasMore(rows.length === PAGE_SIZE);
      } finally {
        setLoading(false);
      }
    },
    [profile, page, statusFilter, search]
  );

  useFocusEffect(
    useCallback(() => {
      loadReports(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter, profile?.id])
  );

  return (
    <View style={styles.container}>
      <View style={styles.searchBar}>
        <Search size={18} color="#94A3B8" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => loadReports(true)}
          placeholder="Search reports..."
          placeholderTextColor="#94A3B8"
          style={styles.searchInput}
          returnKeyType="search"
        />
      </View>

      <View style={styles.filterRow}>
        {[
          ['all', 'All'],
          ['submitted', 'Submitted'],
          ['reviewed', 'Reviewed'],
          ['correction_requested', 'Correction'],
        ].map(([st, label]) => (
          <Pressable
            key={st}
            onPress={() => setStatusFilter(st)}
            style={[styles.chip, statusFilter === st && styles.chipActive]}
          >
            <Text style={[styles.chipText, statusFilter === st && styles.chipTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={reports}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => loadReports(true)} />}
        onEndReached={() => {
          if (hasMore && !loading) loadReports(false);
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading ? undefined : (
            <EmptyState
              icon={<FileText size={32} color={BRAND.colors.textMuted} />}
              title="No Reports Found"
              subtitle="Submit your daily work report or adjust your filters."
            />
          )
        }
        renderItem={({ item }) => {
          const imgs = (item.report_images ?? []).slice(0, 3);
          return (
            <Pressable onPress={() => router.push(`/report/${item.id}`)} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{item.report_code ?? item.report_date}</Text>
                <StatusBadge status={item.status} />
              </View>
              <Text style={styles.dateSub}>{item.report_date}</Text>
              <Text style={styles.customer}>
                Customer: {item.customer_name || item.report_title}
              </Text>

              <View style={[styles.rowBetween, { marginTop: 10 }]}>
                <View style={styles.thumbRow}>
                  {imgs.map((im) =>
                    thumbMap[im.image_path] ? (
                      <Image
                        key={im.id}
                        source={{ uri: thumbMap[im.image_path] }}
                        style={styles.thumb}
                      />
                    ) : (
                      <View key={im.id} style={[styles.thumb, styles.thumbPlaceholder]} />
                    )
                  )}
                </View>
                <ChevronRight size={20} color="#64748B" />
              </View>
            </Pressable>
          );
        }}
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
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 4 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#0E2954', borderColor: '#0E2954' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  chipTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  dateSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  customer: { fontSize: 13, fontWeight: '600', color: '#1E293B', marginTop: 4 },
  thumbRow: { flexDirection: 'row', gap: 6 },
  thumb: { width: 42, height: 32, borderRadius: 6 },
  thumbPlaceholder: { backgroundColor: '#E2E8F0' },
});
