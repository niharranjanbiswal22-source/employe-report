import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, FileText } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';

export default function TermsScreen() {
  const router = useRouter();

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/login'))} style={styles.backRow}>
        <ArrowLeft size={16} color={BRAND.colors.navy} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      <View style={styles.card}>
        <View style={styles.headerRow}>
          <FileText size={24} color={BRAND.colors.navy} />
          <Text style={styles.title}>Terms & Conditions — EMPLOYE REPORT</Text>
        </View>
        <Text style={styles.updated}>Effective Date: December 24, 2026</Text>

        <Text style={styles.sectionTitle}>1. Authorized Multi-Company Use</Text>
        <Text style={styles.body}>
          EMPLOYE REPORT (&quot;Every Employee. Every Activity. One Report.&quot;) is a multi-company SaaS employee reporting platform. Companies must register and receive App Owner approval before activating their private workspace.
        </Text>

        <Text style={styles.sectionTitle}>2. Subscriptions & Payments</Text>
        <Text style={styles.body}>
          New companies start with a trial period configured by the Platform Owner. Paid plans (Basic, Business, Enterprise) may include an introductory first-month promotional rate where applicable, followed by regular monthly or yearly billing via Razorpay. Refunds are subject to Platform Owner review.
        </Text>

        <Text style={styles.sectionTitle}>3. Acceptable Use & Data Ownership</Text>
        <Text style={styles.body}>
          Each registered company retains ownership of its employee profiles, daily work reports, and uploaded attachments. Users must not attempt unauthorized cross-company access, credential sharing, or automated scraping.
        </Text>

        <Text style={styles.sectionTitle}>4. Platform Support</Text>
        <Text style={styles.body}>
          For technical, account deletion, or billing assistance, email us at niharbiswal955@gmail.com, reach support via WhatsApp at +91 9556637112, or submit an in-app support request.
        </Text>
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
});
