import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { repo } from '@/db/repo';
import { buildAllReminders } from '@/domain/engine';
import { REMINDER_LABELS } from '@/domain/rules';
import { Lamb, Reminder } from '@/domain/types';
import { Badge, Card, EmptyState, StatPill } from '@/components/ui';
import { theme } from '@/components/theme';
import { useData } from '@/state/DataContext';

const toneFor: Record<Reminder['kind'], 'red' | 'orange' | 'blue' | 'purple'> = {
  colostrum_overdue: 'red',
  feeding_due: 'orange',
  docking_due: 'blue',
  castration_due: 'purple',
};

export default function RemindersScreen() {
  const { refreshTick, online, stats } = useData();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [lambs, setLambs] = useState<Lamb[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const all = await repo.listAllLambs();
    setLambs(all);
    setReminders(buildAllReminders(all, new Date().toISOString()));
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refreshTick]),
  );

  const counts = useMemo(() => {
    const c = { colostrum_overdue: 0, feeding_due: 0, docking_due: 0, castration_due: 0 };
    for (const r of reminders) c[r.kind]++;
    return c;
  }, [reminders]);

  const lambById = useMemo(() => new Map(lambs.map((l) => [l.id, l])), [lambs]);

  return (
    <View style={{ flex: 1, padding: 12 }}>
      <View style={{ flexDirection: 'row', marginBottom: 8 }}>
        <StatPill label="初乳超时" value={counts.colostrum_overdue} tone="red" />
        <StatPill label="补饲跟进" value={counts.feeding_due} tone="orange" />
        <StatPill label="待断尾" value={counts.docking_due} tone="blue" />
        <StatPill label="待去势" value={counts.castration_due} tone="purple" />
      </View>

      <Card style={{ backgroundColor: online ? theme.color.primarySoft : theme.color.warningSoft }}>
        <Text style={{ color: online ? theme.color.primaryDark : theme.color.warning, fontWeight: '700' }}>
          {online
            ? `当前有信号：本机 ${stats.lambs} 只羔、服务端 ${stats.serverLambs} 只`
            : '棚圈无信号模式：所有登记保存在本机 SQLite，回有信号处再同步'}
        </Text>
      </Card>

      <FlatList
        data={reminders}
        keyExtractor={(item) => `${item.kind}-${item.lambId}`}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListEmptyComponent={
          <EmptyState title="暂无待办提醒" hint="初乳超时、补饲、断尾去势等待办会在这里按紧急程度排好" />
        }
        renderItem={({ item }) => {
          const lamb = lambById.get(item.lambId);
          return (
            <Pressable onPress={() => router.push(`/lamb/${item.lambId}`)}>
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontSize: theme.font.heading, fontWeight: '800', color: theme.color.text }}>
                    {item.lambTag}
                  </Text>
                  <Badge label={REMINDER_LABELS[item.kind]} tone={toneFor[item.kind]} />
                </View>
                <Text style={{ color: theme.color.text, fontSize: theme.font.body, marginBottom: 6 }}>
                  {item.detail}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  <Badge label={`哺乳母羊 ${item.motherTag}`} tone="gray" />
                  {lamb?.fosterMotherTag ? <Badge label="寄养羔" tone="pink" /> : null}
                  {lamb?.feeding ? <Badge label="补饲名单" tone="orange" /> : null}
                </View>
              </Card>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
