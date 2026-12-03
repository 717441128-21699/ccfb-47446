import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { repo } from '@/db/repo';
import { Badge, Card, EmptyState, SectionTitle } from '@/components/ui';
import { theme } from '@/components/theme';
import { Lamb, LambingRecord } from '@/domain/types';
import { validateLitterCount } from '@/domain/engine';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 }}>
      <Text style={{ color: theme.color.textSub, fontSize: theme.font.small }}>{label}</Text>
      <Text style={{ fontWeight: '700', color: theme.color.text }}>{value}</Text>
    </View>
  );
}

export default function LambingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [record, setRecord] = useState<LambingRecord | null>(null);
  const [lambs, setLambs] = useState<Lamb[]>([]);

  const load = useCallback(async () => {
    if (!id) return;
    const r = await repo.getLambing(id);
    setRecord(r);
    if (r) setLambs(await repo.listLambsByLambing(r.id));
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!record) {
    return (
      <View style={{ padding: 16 }}>
        <Text>加载中…</Text>
      </View>
    );
  }

  const mismatch = validateLitterCount(record.litterSize, lambs.length);

  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 48 }}>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={{ fontSize: 20, fontWeight: '900' }}>母羊 {record.eweTag}</Text>
          {record.syncState === 'dirty' ? <Badge label="待同步" tone="orange" /> : <Badge label="已同步" tone="green" />}
        </View>
        <Row label="产羔时间" value={new Date(record.lambedAt).toLocaleString()} />
        <Row label="登记胎数" value={`${record.litterSize} 羔`} />
        <Row label="实际羔羊数" value={`${lambs.length} 只`} />
        <Row label="接羔员" value={record.attendant} />
        {record.note ? <Row label="备注" value={record.note} /> : null}
        <View style={{ marginTop: 8 }}>
          {mismatch ? <Badge label={mismatch} tone="red" /> : <Badge label="胎数与羔羊数核对一致" tone="green" />}
        </View>
      </Card>

      <SectionTitle>同胎羔羊</SectionTitle>
      {lambs.length === 0 ? (
        <EmptyState title="没有羔羊记录" />
      ) : (
        lambs.map((lamb) => (
          <Pressable key={lamb.id} onPress={() => router.push(`/lamb/${lamb.id}`)}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ fontSize: theme.font.heading, fontWeight: '800' }}>{lamb.tag}</Text>
                <Badge label={lamb.sex === '公' ? '公羔' : '母羔'} tone={lamb.sex === '公' ? 'blue' : 'pink'} />
              </View>
              <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginBottom: 6 }}>
                {lamb.birthWeight.toFixed(1)} 斤 · {lamb.colostrumDone ? '初乳已吃' : '初乳未登记'}
                {lamb.fosterMotherTag ? ` · 寄养 ${lamb.fosterMotherTag}` : ''}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {lamb.feeding ? <Badge label="补饲名单" tone="orange" /> : null}
                {lamb.breedingMark ? <Badge label="留种" tone="purple" /> : null}
              </View>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}
