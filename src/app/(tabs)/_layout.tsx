import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/components/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.color.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '800' },
        tabBarActiveTintColor: theme.color.primary,
        tabBarInactiveTintColor: theme.color.textSub,
        tabBarStyle: { backgroundColor: theme.color.surface },
        sceneStyle: { backgroundColor: theme.color.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '今日提醒',
          tabBarLabel: '提醒',
          tabBarIcon: ({ color, size }) => (
          <Ionicons name="notifications" color={color as string} size={size} />
        ),
        }}
      />
      <Tabs.Screen
        name="register"
        options={{
          title: '产羔登记',
          tabBarLabel: '登记',
          tabBarIcon: ({ color, size }) => (
          <Ionicons name="create" color={color as string} size={size} />
        ),
        }}
      />
      <Tabs.Screen
        name="lambs"
        options={{
          title: '羔羊名册',
          tabBarLabel: '羔羊',
          tabBarIcon: ({ color, size }) => (
          <Ionicons name="paw" color={color as string} size={size} />
        ),
        }}
      />
      <Tabs.Screen
        name="sync"
        options={{
          title: '数据同步',
          tabBarLabel: '同步',
          tabBarIcon: ({ color, size }) => (
          <Ionicons name="cloud-upload" color={color as string} size={size} />
        ),
        }}
      />
    </Tabs>
  );
}
