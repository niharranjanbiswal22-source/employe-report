import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Clock, MailCheck, MessageCircle, ShieldAlert } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, PrimaryButton } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_SUPPORT_WHATSAPP, openWhatsAppSupport } from '@/lib/support';

export default function PendingOrRestrictedScreen() {
  const { gateStatus, gateMessage, user, profile, refreshProfile, resendVerificationEmail, signOut } =
    useAuth();
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isSuperAdminOnMobile = profile?.role === 'super_admin';

  const handleResend = async () => {
    if (!user?.email) return;
    setBusy(true);
    const res = await resendVerificationEmail(user.email);
    setBusy(false);
    setStatusNotice(res.error ?? 'Verification email resent. Check your inbox and spam folder.');
  };

  const handleCheckAgain = async () => {
    setBusy(true);
    await refreshProfile();
    setBusy(false);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Card>
        <View style={styles.iconBox}>
          {gateStatus === 'unverified_email' ? (
            <MailCheck size={34} color={BRAND.colors.blue} />
          ) : gateStatus === 'blocked' ? (
            <ShieldAlert size={34} color={BRAND.colors.danger} />
          ) : (
            <Clock size={34} color={BRAND.colors.warning} />
          )}
        </View>

        <Text style={styles.title}>
          {isSuperAdminOnMobile
            ? 'App Owner Web Portal'
            : gateStatus === 'unverified_email'
            ? 'Verify Your Email'
            : gateStatus === 'blocked'
            ? 'Access Restricted'
            : 'Approval Pending'}
        </Text>

        <Text style={styles.message}>
          {isSuperAdminOnMobile
            ? 'Your account has App Owner (Super Admin) privileges. Please use the responsive Super Admin Web Dashboard from your desktop or mobile browser to manage companies, approvals, subscriptions, and audit logs.'
            : gateMessage ?? 'Your account is currently awaiting review.'}
        </Text>

        {statusNotice ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{statusNotice}</Text>
          </View>
        ) : null}

        {gateStatus === 'unverified_email' && (
          <PrimaryButton
            title="Resend Verification Email"
            loading={busy}
            onPress={handleResend}
            style={{ marginTop: 14 }}
          />
        )}

        {!isSuperAdminOnMobile && gateStatus !== 'blocked' && (
          <PrimaryButton
            title="Refresh Account Status"
            variant="navy"
            loading={busy}
            onPress={handleCheckAgain}
            style={{ marginTop: 12 }}
          />
        )}

        {!isSuperAdminOnMobile && (
          <PrimaryButton
            title={`WhatsApp Support (${DEFAULT_SUPPORT_WHATSAPP})`}
            variant="success"
            icon={<MessageCircle size={16} color="#FFFFFF" />}
            onPress={() =>
              openWhatsAppSupport({
                phone: DEFAULT_SUPPORT_WHATSAPP,
                name: profile?.full_name,
                email: profile?.email ?? user?.email,
                role: profile?.role ?? 'User',
                companyName: profile?.companies?.company_name,
                companyCode: profile?.companies?.company_code,
                subject: 'Account approval / support request',
              })
            }
            style={{ marginTop: 12 }}
          />
        )}

        <PrimaryButton
          title="Sign Out"
          variant="outline"
          onPress={signOut}
          style={{ marginTop: 12 }}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  iconBox: { alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 21, fontWeight: '800', color: BRAND.colors.navy, textAlign: 'center' },
  message: {
    marginTop: 10,
    fontSize: 14,
    color: BRAND.colors.textMuted,
    textAlign: 'center',
    lineHeight: 21,
  },
  notice: {
    marginTop: 14,
    backgroundColor: BRAND.colors.blueLight,
    padding: 12,
    borderRadius: 10,
  },
  noticeText: { color: BRAND.colors.navy, fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
