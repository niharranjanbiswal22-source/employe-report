import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BRAND } from '@/constants/branding';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { getPasswordStrength } from '@/lib/validation';
import { supabase } from '@/lib/supabase';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const strength = getPasswordStrength(password);

  const handleUpdate = async () => {
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({ password });
      if (updErr) {
        setError(updErr.message);
        return;
      }
      setDone(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Card>
        <Text style={styles.heading}>Set a New Password</Text>
        <Text style={styles.sub}>Minimum 8 characters. Mix uppercase, numbers, and symbols.</Text>

        {error ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{error}</Text>
          </View>
        ) : null}

        {done ? (
          <View style={styles.okBox}>
            <Text style={styles.okText}>
              Password updated securely. You can now sign in with your new password.
            </Text>
            <PrimaryButton
              title="Go to Login"
              variant="navy"
              onPress={async () => {
                await supabase.auth.signOut();
                router.replace('/(auth)/login');
              }}
              style={{ marginTop: 14 }}
            />
          </View>
        ) : (
          <>
            <FieldInput
              label="New Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="At least 8 characters"
            />
            {password.length > 0 ? (
              <Text style={styles.strength}>Password strength: {strength.label}</Text>
            ) : null}
            <FieldInput
              label="Confirm New Password"
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry
              placeholder="Repeat new password"
            />
            <PrimaryButton title="Update Password" loading={loading} onPress={handleUpdate} />
          </>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  heading: { fontSize: 20, fontWeight: '800', color: BRAND.colors.navy },
  sub: { fontSize: 13, color: BRAND.colors.textMuted, marginTop: 4, marginBottom: 16 },
  strength: { fontSize: 12, color: BRAND.colors.blue, fontWeight: '600', marginBottom: 12 },
  errBox: { backgroundColor: BRAND.colors.dangerLight, padding: 12, borderRadius: 10, marginBottom: 12 },
  errText: { color: BRAND.colors.danger, fontSize: 13, fontWeight: '600' },
  okBox: { backgroundColor: BRAND.colors.successLight, padding: 14, borderRadius: 12 },
  okText: { color: BRAND.colors.success, fontSize: 13, fontWeight: '600' },
});
