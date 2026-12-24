import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, ShieldCheck } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { DEFAULT_SUPPORT_WHATSAPP, openWhatsAppSupport } from '@/lib/support';

export default function PrivacyPolicyScreen() {
  const router = useRouter();

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/login'))} style={styles.backRow}>
        <ArrowLeft size={16} color={BRAND.colors.navy} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      <View style={styles.card}>
        <View style={styles.headerRow}>
          <ShieldCheck size={24} color={BRAND.colors.blue} />
          <Text style={styles.title}>Privacy Policy — EMPLOYE REPORT</Text>
        </View>
        <Text style={styles.updated}>Effective Date: December 24, 2026</Text>

        <Text style={styles.sectionTitle}>1. Information We Collect</Text>
        <Text style={styles.body}>
          EMPLOYE REPORT collects only information required to provide multi-company daily work reporting:
          account profile details (name, email, phone, designation, employee ID, company association),
          daily work reports, optional customer visit details, optional uploaded photos, optional GPS
          visit coordinates when explicitly attached to a report, and company-managed content such as
          notice board messages, optional 16:9 advertisement banners (image/video), and official social links.
        </Text>

        <Text style={styles.sectionTitle}>2. Camera, Photos & Location Permissions</Text>
        <Text style={styles.body}>
          • Camera & Photo Library: Used only when you choose to attach or capture photos for a daily report, profile avatar, or company logo.{'\n'}
          • Location (When In Use): Captured only when you tap &quot;Capture Visit GPS Location&quot; on a report. We never track employees continuously in the background.
        </Text>

        <Text style={styles.sectionTitle}>3. Data Security & Company Isolation</Text>
        <Text style={styles.body}>
          All data is encrypted in transit (HTTPS/TLS) and isolated per company workspace using PostgreSQL Row Level Security (RLS). Uploaded photos are stored in private buckets and accessed solely via time-limited signed URLs. Passwords are never stored in plaintext or visible to administrators.
        </Text>

        <Text style={styles.sectionTitle}>4. Payments & Subscriptions</Text>
        <Text style={styles.body}>
          Company subscription payments are processed securely via Razorpay. EMPLOYE REPORT does not store full credit/debit card numbers, CVVs, or UPI PINs on our servers.
        </Text>

        <Text style={styles.sectionTitle}>5. Account Deletion &amp; Support Contact</Text>
        <Text style={styles.body}>
          Users can submit an in-app Account Deletion Request anytime from Profile → Settings → &quot;Request Account Deletion&quot;.
          Requests are processed promptly by your Company Admin / Platform Owner. You may also contact Platform Support directly:
        </Text>
        <Pressable
          onPress={() => Linking.openURL('mailto:niharbiswal955@gmail.com?subject=EMPLOYE%20REPORT%20Account%20Deletion%20%2F%20Privacy%20Inquiry')}
          style={[styles.contactBtn, { backgroundColor: BRAND.colors.blue }]}
        >
          <Text style={styles.contactBtnText}>Support Email: niharbiswal955@gmail.com</Text>
        </Pressable>
        <Pressable
          onPress={() => openWhatsAppSupport({ phone: DEFAULT_SUPPORT_WHATSAPP, subject: 'Privacy / Account Deletion Inquiry' })}
          style={styles.contactBtn}
        >
          <Text style={styles.contactBtnText}>WhatsApp Support: +91 {DEFAULT_SUPPORT_WHATSAPP}</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL('https://niharbiswal.vercel.app/')}>
          <Text style={styles.devLink}>Developer: Nihar Ranjan Biswal</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  scroll: { padding: 16, paddingBottom: 40 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12, alignSelf: 'flex-start' },
  backText: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 18, fontWeight: '800', color: BRAND.colors.navy, flex: 1 },
  updated: { fontSize: 11, color: BRAND.colors.textMuted, marginTop: 4, marginBottom: 12 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: BRAND.colors.navy, marginTop: 12, marginBottom: 4 },
  body: { fontSize: 13, lineHeight: 20, color: BRAND.colors.text },
  contactBtn: {
    marginTop: 10,
    backgroundColor: '#16A34A',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  contactBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  devLink: {
    marginTop: 14,
    textAlign: 'center',
    fontSize: 12,
    color: BRAND.colors.blue,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
