import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { BRAND } from '@/constants/branding';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { gateStatus, profile } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const styleId = 'employe-report-web-reset';
      if (!document.getElementById(styleId)) {
        const styleEl = document.createElement('style');
        styleEl.id = styleId;
        styleEl.textContent =
          'input:focus, textarea:focus, select:focus { outline: none !important; box-shadow: none !important; }';
        document.head.appendChild(styleEl);
      }
    }
  }, []);

  useEffect(() => {
    if (gateStatus === 'loading') return;
    SplashScreen.hideAsync().catch(() => {});

    const segs = segments as string[];
    const inAuth = segs[0] === '(auth)';
    const inEmployee = segs[0] === '(employee)';
    const inCompanyAdmin = segs[0] === '(company-admin)';
    const inSuperAdmin = segs[0] === '(super-admin)';
    const inReport = segs[0] === 'report';
    const inPublicDoc = segs[0] === 'privacy' || segs[0] === 'terms';

    if (inPublicDoc) {
      return;
    }

    if (gateStatus === 'recovery') {
      router.replace('/(auth)/reset-password');
      return;
    }

    if (
      gateStatus === 'unauthenticated' ||
      gateStatus === 'unverified_email' ||
      gateStatus === 'pending_approval' ||
      gateStatus === 'blocked'
    ) {
      if (gateStatus === 'pending_approval' || gateStatus === 'unverified_email' || gateStatus === 'blocked') {
        if (segs[1] !== 'pending') {
          router.replace('/(auth)/pending');
        }
        return;
      }
      if (!inAuth) {
        router.replace('/(auth)/login');
      }
      return;
    }

    if (gateStatus === 'authenticated' && profile) {
      if (inReport) {
        return;
      }
      if (profile.role === 'super_admin' && !inSuperAdmin) {
        router.replace('/(super-admin)');
        return;
      }
      if (profile.role === 'company_admin' && !inCompanyAdmin) {
        router.replace('/(company-admin)');
        return;
      }
      if (profile.role === 'employee' && !inEmployee) {
        router.replace('/(employee)');
      }
    }
  }, [gateStatus, profile, segments, router]);

  return (
    <View style={styles.outerShell}>
      <View style={styles.mobileFrame}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: BRAND.colors.background } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(super-admin)" />
          <Stack.Screen name="(employee)" />
          <Stack.Screen name="(company-admin)" />
          <Stack.Screen
            name="report/[id]"
            options={{
              headerShown: true,
              title: 'Report Details',
              headerStyle: { backgroundColor: '#0E2954' },
              headerTintColor: '#FFFFFF',
              headerTitleStyle: { fontWeight: '700' },
            }}
          />
          <Stack.Screen
            name="privacy"
            options={{
              headerShown: true,
              title: 'Privacy Policy',
              headerStyle: { backgroundColor: '#0E2954' },
              headerTintColor: '#FFFFFF',
              headerTitleStyle: { fontWeight: '700' },
            }}
          />
          <Stack.Screen
            name="terms"
            options={{
              headerShown: true,
              title: 'Terms & Conditions',
              headerStyle: { backgroundColor: '#0E2954' },
              headerTintColor: '#FFFFFF',
              headerTitleStyle: { fontWeight: '700' },
            }}
          />
        </Stack>
      </View>
    </View>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  outerShell: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? '#E8EEF7' : BRAND.colors.background,
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
  },
  mobileFrame: {
    flex: 1,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 430 : undefined,
    backgroundColor: BRAND.colors.background,
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? {
          shadowColor: '#0F172A',
          shadowOpacity: 0.14,
          shadowRadius: 24,
        }
      : {}),
  },
});
