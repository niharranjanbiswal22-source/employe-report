import React from 'react';
import { Pressable } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { BarChart3, Building2, CreditCard, LayoutDashboard, Settings, ArrowLeft } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';

export default function SuperAdminMobileLayout() {
  const router = useRouter();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: BRAND.colors.blue,
        tabBarInactiveTintColor: BRAND.colors.textMuted,
        tabBarStyle: {
          backgroundColor: BRAND.colors.white,
          borderTopColor: BRAND.colors.border,
          minHeight: 66,
          paddingBottom: 10,
          paddingTop: 6,
        },
        headerStyle: { backgroundColor: '#0E2954' },
        headerTintColor: '#FFFFFF',
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Dashboard',
          headerTitle: 'Platform Overview',
          tabBarIcon: ({ color, size }) => <LayoutDashboard size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: 'Companies',
          headerTitle: 'Companies',
          headerLeft: () => (
            <Pressable onPress={() => router.push('/(super-admin)/dashboard')} style={{ marginLeft: 14 }}>
              <ArrowLeft size={20} color="#FFFFFF" />
            </Pressable>
          ),
          tabBarIcon: ({ color, size }) => <Building2 size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="payments"
        options={{
          title: 'Payments',
          headerTitle: 'Recharges & Subscriptions',
          tabBarIcon: ({ color, size }) => <CreditCard size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          headerTitle: 'Platform Analytics',
          tabBarIcon: ({ color, size }) => <BarChart3 size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          headerTitle: 'Platform Settings',
          tabBarIcon: ({ color, size }) => <Settings size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
