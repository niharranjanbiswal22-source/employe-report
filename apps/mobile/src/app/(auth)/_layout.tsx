import { Stack } from 'expo-router';
import { BRAND } from '@/constants/branding';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: BRAND.colors.white },
        headerTintColor: BRAND.colors.navy,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: BRAND.colors.background },
      }}
    >
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="forgot-password" options={{ title: 'Forgot Password' }} />
      <Stack.Screen name="reset-password" options={{ title: 'Set New Password' }} />
      <Stack.Screen name="register-company" options={{ title: 'Company Registration' }} />
      <Stack.Screen name="register-employee" options={{ title: 'Employee Registration' }} />
      <Stack.Screen name="pending" options={{ headerShown: false }} />
    </Stack>
  );
}
