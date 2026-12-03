import React, { useCallback, useState } from 'react';
import { ScrollView, Text, View, Pressable } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { repo } from '@/db/repo';
import { appService, ValidationError } from '@/state/appService';
import { useData } from '@/state/DataContext';
import { Badge, Button, Card, ErrorBanner, SectionTitle } from '@/components/ui';
import { theme } from '@/components/theme';
import { FosterRecord, Lamb } from '@/domain/types';
import { ageDays, hoursBetween } from '@/domain/engine';
import { RULES } from '@/domain/rules';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 }}>
      <Text style={{ color: theme.color.textSub, fontSize: theme.font.small }}>{label}</Text>
      <Text style={{ fontWeight: '700', color: theme.color.text, flexShrink: 1, textAlign: 'right', marginLeft: 12 }}>
        {value}
      </Text>
    </View>
  );
}

export default function LambDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refresh } = useData();
  const [lamb, setLamb] = useState<Lamb | null>(null);
  const [fosters, setFosters] = useState<FosterRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const l = await repo.getLamb(id);
    setLamb(l);
    if (l) setFosters(await repo.listFosterByLamb(l.tag));
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const guard = async (fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
      refresh();
      await load();
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!lamb) {
    return (
      <View style={{ padding: 16 }}>
        <Text>加载中…</Text>
      </View>
    );
  }

  const now = new Date().toISOString();
  const ageH = hoursBetween(lamb.bornAt, now);
  const colostrumOverdue = !lamb.colostrumDone && ageH > RULES.colostrumHours;

  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 48 }}>
      <ErrorBanner message={error} />

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text style={{ fontSize: 22, fontWeight: '900' }}>{lamb.tag}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Badge label={lamb.sex === '公' ? '公羔' : '母羔'} tone={lamb.sex === '公' ? 'blue' : 'pink'} />
            {lamb.syncState === 'dirty' ? <Badge label="待同步" tone="orange" /> : <Badge label="已同步" tone="green" />}
          </View>
        </View>
        <Row label="出生时间" value={new Date(lamb.bornAt).toLocaleString()} />
        <Row label="日龄 / 小时龄" value={`${Math.floor(ageDays(lamb.bornAt, now))} 天 / ${Math.floor(ageH)} 小时`} />
        <Row label="出生体重" value={`${lamb.birthWeight.toFixed(1)} 斤${lamb.birthWeight < RULES.lowBirthWeight ? `（低于 ${RULES.lowBirthWeight} 斤）` : ''}`} />
        <Row label="生母耳标" value={lamb.motherTag} />
        <Row label="当前哺乳母羊" value={lamb.fosterMotherTag ?? `${lamb.motherTag}（亲生）`} />
        {lamb.note ? <Row label="备注" value={lamb.note} /> : null}
      </Card>

      <Card style={{ borderColor: colostrumOverdue ? theme.color.danger : theme.color.border }}>
        <SectionTitle
          extra={
            lamb.colostrumDone ? (
              <Badge label={`已吃初乳 ${lamb.colostrumAt ? new Date(lamb.colostrumAt).toLocaleString() : ''}`} tone="green" />
            ) : colostrumOverdue ? (
              <Badge label="已超时" tone="red" />
            ) : (
              <Badge label={`${RULES.colostrumHours} 小时内`} tone="orange" />
            )
          }
        >
          初乳管理
        </SectionTitle>
        <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginBottom: 10 }}>
          规定出生 {RULES.colostrumHours} 小时内吃上初乳，超时未登记将出现在提醒首页
        </Text>
        <Button
          title={lamb.colostrumDone ? '已登记初乳（可重复登记刷新时间）' : '登记已吃上初乳'}
          variant={lamb.colostrumDone ? 'secondary' : 'primary'}
          disabled={busy}
          onPress={() => guard(() => appService.markColostrum(lamb.id))}
        />
      </Card>

      <Card>
        <SectionTitle extra={lamb.feeding ? <Badge label="补饲中" tone="orange" /> : <Badge label="未补饲" tone="gray" />}>
          补饲名单
        </SectionTitle>
        {lamb.feedingReason ? (
          <Text style={{ color: theme.color.warning, fontSize: theme.font.small, marginBottom: 10 }}>入单原因：{lamb.feedingReason}</Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            title="人工加入补饲"
            variant="secondary"
            disabled={busy || lamb.feeding}
            style={{ flex: 1 }}
            onPress={() => guard(() => appService.setFeeding(lamb.id, true))}
          />
          <Button
            title="状况稳定移出"
            variant="ghost"
            disabled={busy || !lamb.feeding}
            style={{ flex: 1 }}
            onPress={() =>
              guard(async () => {
                await appService.setFeeding(lamb.id, false);
              })
            }
          />
        </View>
      </Card>

      <Card>
        <SectionTitle extra={lamb.breedingMark ? <Badge label="留种" tone="purple" /> : null}>留种标记（仅母羔）</SectionTitle>
        <Button
          title={lamb.breedingMark ? '取消留种标记' : '打留种标记'}
          variant={lamb.breedingMark ? 'secondary' : 'primary'}
          disabled={busy || lamb.sex !== '母'}
          onPress={() => guard(() => appService.toggleBreedingMark(lamb.id))}
        />
        {lamb.sex === '公' ? (
          <Text style={{ color: theme.color.textSub, fontSize: theme.font.tiny, marginTop: 8 }}>
            公羔不能打留种标记，按钮已禁用
          </Text>
        ) : null}
      </Card>

      {lamb.sex === '公' ? (
        <Card>
          <SectionTitle>断尾与去势</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginBottom: 6 }}>
                {RULES.dockingAgeDays} 日龄断尾
              </Text>
              <Button
                title={lamb.dockingDone ? '✓ 已断尾' : '登记断尾完成'}
                variant={lamb.dockingDone ? 'secondary' : 'primary'}
                small
                disabled={busy}
                onPress={() => guard(() => appService.setDockingDone(lamb.id, !lamb.dockingDone))}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginBottom: 6 }}>
                {RULES.castrationAgeDays} 日龄去势
              </Text>
              <Button
                title={lamb.castrationDone ? '✓ 已去势' : '登记去势完成'}
                variant={lamb.castrationDone ? 'secondary' : 'primary'}
                small
                disabled={busy}
                onPress={() => guard(() => appService.setCastrationDone(lamb.id, !lamb.castrationDone))}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <Card>
        <SectionTitle
          extra={<Badge label={lamb.fosterMotherTag ? '寄养中' : '生母哺乳'} tone={lamb.fosterMotherTag ? 'pink' : 'green'} />}
        >
          寄养管理
        </SectionTitle>
        <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginBottom: 10 }}>
          寄养母羊必须在羔羊出生前后 {RULES.fosterDateWindowDays} 天内下羔，且哺乳数不超过 {RULES.fosterCapacity} 只
        </Text>
        <Button title="登记 / 变更寄养母羊" onPress={() => router.push(`/foster/${lamb.id}`)} />
        {fosters.length > 0 ? (
          <View style={{ marginTop: 12 }}>
            {fosters.map((f, idx) => (
              <View
                key={f.id}
                style={{
                  padding: 10,
                  borderRadius: theme.radius.sm,
                  backgroundColor: theme.color.surfaceAlt,
                  marginBottom: 8,
                  borderWidth: 1,
                  borderColor: theme.color.border,
                }}
              >
                <Text style={{ fontWeight: '700', marginBottom: 4 }}>
                  第 {idx + 1} 次：{f.fromMotherTag} → {f.toMotherTag}
                </Text>
                <Text style={{ fontSize: theme.font.small, color: theme.color.textSub }}>
                  {new Date(f.createdAt).toLocaleString()}
                  {f.reason ? ` · ${f.reason}` : ''}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginTop: 8 }}>暂无寄养记录</Text>
        )}
      </Card>

      <Pressable onPress={() => router.back()} style={{ marginTop: 8 }}>
        <Text style={{ color: theme.color.primary, textAlign: 'center', fontWeight: '700' }}>返回</Text>
      </Pressable>
    </ScrollView>
  );
}
