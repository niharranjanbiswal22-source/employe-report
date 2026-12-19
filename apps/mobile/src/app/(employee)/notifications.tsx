import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Bell, CheckCheck } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { EmptyState } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { NotificationItem } from '@/types/database';

export default function NotificationsScreen() {
  const { profile, refreshUnreadCount } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(80);
      setItems((data ?? []) as NotificationItem[]);
      await refreshUnreadCount();
    } finally {
      setLoading(false);
    }
  }, [profile, refreshUnreadCount]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const markAsRead = async (id: string) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await refreshUnreadCount();
  };

  const markAllRead = async () => {
    if (!profile) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', profile.id)
      .eq('is_read', false);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await refreshUnreadCount();
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.countText}>
          Unread: {items.filter((i) => !i.is_read).length}
        </Text>
        <Pressable onPress={markAllRead} style={styles.markAllBtn}>
          <CheckCheck size={16} color={BRAND.colors.blue} />
          <Text style={styles.markAllText}>Mark all read</Text>
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadNotifications} />}
        ListEmptyComponent={
          loading ? undefined : (
            <EmptyState
              icon={<Bell size={32} color={BRAND.colors.textMuted} />}
              title="No Notifications"
              subtitle="You're all caught up."
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => !item.is_read && markAsRead(item.id)}
            style={[styles.card, !item.is_read && styles.unreadCard]}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.title}>{item.title}</Text>
              {!item.is_read ? <View style={styles.dot} /> : null}
            </View>
            <Text style={styles.msg}>{item.message}</Text>
            <Text style={styles.time}>{new Date(item.created_at).toLocaleString()}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BRAND.colors.background },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  countText: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
  markAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  markAllText: { fontSize: 13, fontWeight: '700', color: BRAND.colors.blue },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: BRAND.radii.md,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    padding: 14,
    marginBottom: 10,
  },
  unreadCard: { borderColor: BRAND.colors.blue, backgroundColor: '#F8FAFF' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 14, fontWeight: '800', color: BRAND.colors.navy, flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: BRAND.colors.blue },
  msg: { fontSize: 13, color: BRAND.colors.text, marginTop: 4, lineHeight: 19 },
  time: { fontSize: 11, color: BRAND.colors.textMuted, marginTop: 6 },
});
