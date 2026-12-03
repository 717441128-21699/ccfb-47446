import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { repo, LambFilter } from '@/db/repo';
import { Lamb } from '@/domain/types';
import { Badge, Card, EmptyState } from '@/components/ui';
import { theme } from '@/components/theme';
import { useData } from '@/state/DataContext';
import { ageDays, hoursBetween } from '@/domain/engine';
import { RULES } from '@/domain/rules';

type QuickFilter = 'all' | 'feeding' | 'fostered' | 'breeding' | 'male' | 'female';

const FILTERS: Array<{ key: QuickFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'feeding', label: '补饲' },
  { key: 'fostered', label: '寄养' },
  { key: 'breeding', label: '留种' },
  { key: 'male', label: '公羔' },
  { key: 'female', label: '母羔' },
];

function buildFilter(q: QuickFilter, search: string): LambFilter {
  const f: LambFilter = { search: search.trim() || undefined };
  if (q === 'feeding') f.feeding = true;
  if (q === 'fostered') f.fostered = true;
  if (q === 'breeding') f.breeding = true;
  if (q === 'male') f.sex = '公';
  if (q === 'female') f.sex = '母';
  return f;
}

export default function LambsScreen() {
  const { refreshTick } = useData();
  const [quick, setQuick] = useState<QuickFilter>('all');
  const [search, setSearch] = useState('');
  const [lambs, setLambs] = useState<Lamb[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const rows = await repo.listLambs(buildFilter(quick, search), 200, 0);
    setLambs(rows);
    setLoading(false);
  }, [quick, search]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refreshTick]),
  );

  const now = useMemo(() => new Date().toISOString(), [refreshTick]);

  return (
    <View style={{ flex: 1, padding: 12 }}>
      <TextInput
        style={{
          borderWidth: 1,
          borderColor: theme.color.border,
          borderRadius: theme.radius.md,
          paddingHorizontal: 12,
          paddingVertical: 10,
          backgroundColor: theme.color.surface,
          marginBottom: 10,
          fontSize: theme.font.body,
        }}
        placeholder="搜羔羊耳标 / 母羊耳标 / 寄养母羊"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="characters"
      />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        {FILTERS.map((f) => (
          <Pressable
            key={f.key}
            onPress={() => setQuick(f.key)}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 7,
              borderRadius: 999,
              backgroundColor: quick === f.key ? theme.color.primary : theme.color.surface,
              borderWidth: 1,
              borderColor: quick === f.key ? theme.color.primary : theme.color.border,
            }}
          >
            <Text style={{ fontSize: theme.font.small, fontWeight: '700', color: quick === f.key ? '#fff' : theme.color.textSub }}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={lambs}
        keyExtractor={(l) => l.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListEmptyComponent={<EmptyState title="没有符合条件的羔羊" hint="换个筛选条件或耳标号试试" />}
        renderItem={({ item }) => {
          const ageH = hoursBetween(item.bornAt, now);
          const overdue = !item.colostrumDone && ageH > RULES.colostrumHours;
          return (
            <Pressable onPress={() => router.push(`/lamb/${item.id}`)}>
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontSize: theme.font.heading, fontWeight: '800' }}>{item.tag}</Text>
                  <Badge label={item.sex === '公' ? '公羔' : '母羔'} tone={item.sex === '公' ? 'blue' : 'pink'} />
                </View>
                <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginBottom: 6 }}>
                  {item.birthWeight.toFixed(1)} 斤 · {Math.floor(ageDays(item.bornAt, now))} 日龄 · 生母 {item.motherTag}
                  {item.fosterMotherTag ? ` · 现哺乳 ${item.fosterMotherTag}` : ''}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {overdue ? <Badge label="初乳超时" tone="red" /> : null}
                  {item.feeding ? <Badge label={`补饲：${item.feedingReason ?? ''}`} tone="orange" /> : null}
                  {item.fosterMotherTag ? <Badge label="寄养中" tone="pink" /> : null}
                  {item.breedingMark ? <Badge label="留种母羔" tone="purple" /> : null}
                  {item.sex === '公' && !item.dockingDone ? <Badge label="未断尾" tone="blue" /> : null}
                  {item.sex === '公' && !item.castrationDone ? <Badge label="未去势" tone="gray" /> : null}
                  {item.syncState === 'dirty' ? <Badge label="待同步" tone="orange" /> : <Badge label="已同步" tone="green" />}
                </View>
              </Card>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
