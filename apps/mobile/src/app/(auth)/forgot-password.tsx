import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BRAND } from '@/constants/branding';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { getPasswordStrength, isValidSixDigitOtp } from '@/lib/validation';
import { extractEdgeFunctionError, getAuthRedirectUrl, supabase } from '@/lib/supabase';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [method, setMethod] = useState<'otp' | 'link'>('otp');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const strength = getPasswordStrength(newPassword);

  const handleSendOtp = async () => {
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('otp-auth', {
        body: { action: 'send_otp', purpose: 'forgot_password', email: trimmed },
      });
      if (fnErr || data?.error) {
        setError(await extractEdgeFunctionError(fnErr, data, 'Failed to send OTP.'));
        return;
      }
      setOtpSent(true);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpAndReset = async () => {
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!isValidSixDigitOtp(otp)) {
      setError('Enter the 6-digit OTP sent to your email.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('otp-auth', {
        body: {
          action: 'verify_otp_reset_password',
          email: trimmed,
          otp: otp.trim(),
          newPassword,
        },
      });
      if (fnErr || data?.error) {
        setError(await extractEdgeFunctionError(fnErr, data, 'Failed to reset password.'));
        return;
      }
      setDoneMessage(data?.message ?? 'Password reset successful! You can now sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendRecoveryLink = async () => {
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: getAuthRedirectUrl('/reset-password'),
      });
      setDoneMessage(
        'Recovery link instructions have been sent if that email address is registered.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Card>
        <Text style={styles.heading}>Reset Your Password</Text>
        <Text style={styles.sub}>
          Verify via 6-digit email OTP or receive a secure recovery link.
        </Text>

        <View style={styles.tabs}>
          <Pressable
            onPress={() => {
              setMethod('otp');
              setError(null);
            }}
            style={[styles.tab, method === 'otp' && styles.tabActive]}
          >
            <Text style={[styles.tabText, method === 'otp' && { color: '#FFF' }]}>
              6-Digit Email OTP
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMethod('link');
              setError(null);
            }}
            style={[styles.tab, method === 'link' && styles.tabActive]}
          >
            <Text style={[styles.tabText, method === 'link' && { color: '#FFF' }]}>
              Recovery Link
            </Text>
          </Pressable>
        </View>

        {error ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{error}</Text>
          </View>
        ) : null}

        {doneMessage ? (
          <View style={styles.okBox}>
            <Text style={styles.okText}>{doneMessage}</Text>
            <PrimaryButton
              title="Back to Login"
              variant="navy"
              onPress={() => router.replace('/(auth)/login')}
              style={{ marginTop: 14 }}
            />
          </View>
        ) : method === 'otp' ? (
          <>
            <FieldInput
              label="Registered Email Address"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="you@company.com"
            />
            {!otpSent ? (
              <PrimaryButton
                title="Send 6-Digit OTP"
                loading={loading}
                onPress={handleSendOtp}
              />
            ) : (
              <>
                <FieldInput
                  label="6-Digit OTP Code"
                  value={otp}
                  onChangeText={setOtp}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="123456"
                />
                <FieldInput
                  label="New Password (Min 8 chars)"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                />
                {newPassword.length > 0 ? (
                  <Text style={styles.strength}>Strength: {strength.label}</Text>
                ) : null}
                <FieldInput
                  label="Confirm New Password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                />
                <PrimaryButton
                  title="Verify OTP & Reset Password"
                  variant="navy"
                  loading={loading}
                  onPress={handleVerifyOtpAndReset}
                />
                <Pressable onPress={handleSendOtp} style={{ marginTop: 12, alignItems: 'center' }}>
                  <Text style={styles.resend}>Resend OTP</Text>
                </Pressable>
              </>
            )}
          </>
        ) : (
          <>
            <FieldInput
              label="Registered Email Address"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="you@company.com"
            />
            <PrimaryButton
              title="Send Recovery Link"
              loading={loading}
              onPress={handleSendRecoveryLink}
            />
          </>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  heading: { fontSize: 20, fontWeight: '800', color: BRAND.colors.navy },
  sub: { fontSize: 13, color: BRAND.colors.textMuted, marginTop: 6, marginBottom: 14, lineHeight: 19 },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: BRAND.colors.background,
    padding: 4,
    borderRadius: 12,
    marginBottom: 16,
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabActive: { backgroundColor: BRAND.colors.navy },
  tabText: { fontSize: 12, fontWeight: '700', color: BRAND.colors.navy },
  strength: { fontSize: 12, color: BRAND.colors.blue, fontWeight: '600', marginBottom: 10 },
  resend: { fontSize: 13, fontWeight: '700', color: BRAND.colors.blue },
  errBox: { backgroundColor: BRAND.colors.dangerLight, padding: 12, borderRadius: 10, marginBottom: 12 },
  errText: { color: BRAND.colors.danger, fontSize: 13, fontWeight: '600' },
  okBox: { backgroundColor: BRAND.colors.successLight, padding: 14, borderRadius: 12 },
  okText: { color: BRAND.colors.success, fontSize: 13, fontWeight: '600', lineHeight: 19 },
});
