import React from 'react';
import { Tabs } from 'expo-router';
import { BarChart3, FileText, LayoutDashboard, Settings, Users } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';

export default function CompanyAdminTabsLayout() {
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
        headerStyle: { backgroundColor: BRAND.colors.navy },
        headerTintColor: '#FFFFFF',
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          headerShown: false,
          tabBarIcon: ({ color, size }) => <LayoutDashboard size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Reports',
          headerTitle: 'Employee Reports',
          tabBarIcon: ({ color, size }) => <FileText size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="employees"
        options={{
          title: 'Employees',
          headerTitle: 'Team Management',
          tabBarIcon: ({ color, size }) => <Users size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          headerTitle: 'Reports & Analytics',
          tabBarIcon: ({ color, size }) => <BarChart3 size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          headerTitle: 'Company & Profile',
          tabBarIcon: ({ color, size }) => <Settings size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="subscription"
        options={{
          href: null,
          title: 'Subscription',
          headerTitle: 'Subscription & Billing',
        }}
      />
    </Tabs>
  );
}
