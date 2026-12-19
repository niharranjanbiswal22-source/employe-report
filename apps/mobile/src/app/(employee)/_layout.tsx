import React from 'react';
import { Pressable } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { ArrowLeft, Bell, FileText, Home, User } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { useAuth } from '@/context/AuthContext';

export default function EmployeeTabsLayout() {
  const router = useRouter();
  const { unreadNotifications } = useAuth();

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
        name="index"
        options={{
          title: 'Home',
          headerShown: false,
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Reports',
          headerTitle: 'My Reports',
          headerLeft: () => (
            <Pressable onPress={() => router.back()} style={{ marginLeft: 14 }}>
              <ArrowLeft size={20} color="#FFFFFF" />
            </Pressable>
          ),
          tabBarIcon: ({ color, size }) => <FileText size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="new-report"
        options={{
          href: null,
          title: 'New Report',
          headerTitle: 'New Daily Report',
          headerLeft: () => (
            <Pressable onPress={() => router.back()} style={{ marginLeft: 14 }}>
              <ArrowLeft size={20} color="#FFFFFF" />
            </Pressable>
          ),
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Notifications',
          headerTitle: 'Notifications',
          tabBarBadge: unreadNotifications > 0 ? unreadNotifications : undefined,
          tabBarIcon: ({ color, size }) => <Bell size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          headerShown: false,
          tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
