import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { DataProvider, useData } from '@/state/DataContext';
import { theme } from '@/components/theme';

function Gate({ children }: { children: React.ReactNode }) {
  const { ready } = useData();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.bg }}>
        <ActivityIndicator size="large" color={theme.color.primary} />
      </View>
    );
  }
  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <DataProvider>
      <Gate>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.color.primary },
            headerTintColor: '#fff',
            headerTitleStyle: { fontWeight: '800' },
            contentStyle: { backgroundColor: theme.color.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="lamb/[id]" options={{ title: '羔羊档案' }} />
          <Stack.Screen name="lambing/[id]" options={{ title: '产羔记录' }} />
          <Stack.Screen name="foster/[id]" options={{ title: '寄养登记' }} />
        </Stack>
      </Gate>
    </DataProvider>
  );
}
