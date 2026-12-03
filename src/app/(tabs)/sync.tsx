import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { repo } from '@/db/repo';
import { syncService } from '@/server/syncService';
import { mockServer } from '@/server/mockServer';
import { useData } from '@/state/DataContext';
import { Badge, Button, Card, ErrorBanner, SectionTitle, StatPill } from '@/components/ui';
import { theme } from '@/components/theme';
import { CollectionName, SyncIssue, SyncLog } from '@/domain/types';

const COLLECTION_LABEL: Record<CollectionName, string> = {
  ewes: '母羊',
  lambing_records: '产羔记录',
  lambs: '羔羊',
  foster_records: '寄养记录',
};

export default function SyncScreen() {
  const { online, setOnline, stats, refresh, reseed } = useData();
  const [dirty, setDirty] = useState<Record<CollectionName, number>>({
    ewes: 0, lambing_records: 0, lambs: 0, foster_records: 0,
  });
  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [issues, setIssues] = useState<SyncIssue[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [serverStats, setServerStats] = useState(mockServer.stats());

  const load = useCallback(async () => {
    const [d, l, i] = await Promise.all([
      syncService.dirtyCounts(),
      repo.listSyncLogs(20),
      repo.listSyncIssues(),
    ]);
    setDirty(d);
    setLogs(l);
    setIssues(i);
    setServerStats(mockServer.stats());
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const dirtyTotal = dirty.ewes + dirty.lambing_records + dirty.lambs + dirty.foster_records;

  const runSync = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await syncService.syncAll();
      setMessage(result.message);
      if (!result.ok && result.issues.length === 0) setError(result.message);
      await load();
      refresh();
    } catch (e) {
      setError(`同步异常：${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const toggleOnline = async () => {
    await setOnline(!online);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 48 }}>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={{ fontSize: theme.font.heading, fontWeight: '800' }}>
              {online ? '有信号（合作社网络）' : '无信号（棚圈离线模式）'}
            </Text>
            <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginTop: 4 }}>
              {online ? '可以向合作社后台推送和拉取数据' : '登记照常进行，全部保存在本机，恢复信号后同步'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="切换信号状态"
            onPress={toggleOnline}
            style={{
              width: 64,
              height: 34,
              borderRadius: 999,
              backgroundColor: online ? theme.color.primary : theme.color.textSub,
              padding: 3,
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 999,
                backgroundColor: '#fff',
                alignSelf: online ? 'flex-end' : 'flex-start',
              }}
            />
          </Pressable>
        </View>
      </Card>

      <ErrorBanner message={error} />
      {message ? (
        <Card style={{ backgroundColor: theme.color.primarySoft, borderColor: theme.color.primary }}>
          <Text style={{ color: theme.color.primaryDark, fontWeight: '700' }}>{message}</Text>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', marginBottom: 8 }}>
        <StatPill label="本机待推送" value={dirtyTotal} tone={dirtyTotal > 0 ? 'orange' : 'green'} />
        <StatPill label="本机羔羊" value={stats.lambs} tone="blue" />
        <StatPill label="服务端羔羊" value={serverStats.lambs} tone="gray" />
      </View>

      <Card>
        <SectionTitle>待同步明细</SectionTitle>
        {(Object.keys(dirty) as CollectionName[]).map((k) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: theme.color.text }}>{COLLECTION_LABEL[k]}</Text>
            <Badge label={`${dirty[k]} 条`} tone={dirty[k] > 0 ? 'orange' : 'green'} />
          </View>
        ))}
        <Button
          title={busy ? '同步中…' : online ? '立即同步到合作社' : '当前无信号，无法同步'}
          onPress={runSync}
          loading={busy}
          disabled={busy || !online}
          style={{ marginTop: 12 }}
        />
      </Card>

      {issues.length > 0 ? (
        <Card style={{ borderColor: theme.color.danger }}>
          <SectionTitle extra={<Badge label={`${issues.length} 个`} tone="red" />}>耳标冲突待处理</SectionTitle>
          {issues.map((iss) => (
            <View key={iss.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: theme.color.border }}>
              <Text style={{ fontWeight: '700', color: theme.color.danger }}>
                {COLLECTION_LABEL[iss.collection]} · {iss.tag ?? iss.recordId}
              </Text>
              <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginTop: 2 }}>{iss.reason}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Card>
        <SectionTitle>模拟合作社后台</SectionTitle>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Text>母羊档案</Text>
          <Text style={{ fontWeight: '700' }}>{serverStats.ewes}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Text>产羔记录</Text>
          <Text style={{ fontWeight: '700' }}>{serverStats.lambing}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Text>羔羊记录</Text>
          <Text style={{ fontWeight: '700' }}>{serverStats.lambs}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Text>寄养流转</Text>
          <Text style={{ fontWeight: '700' }}>{serverStats.fosters}</Text>
        </View>
      </Card>

      <Card>
        <SectionTitle>同步日志</SectionTitle>
        {logs.length === 0 ? (
          <Text style={{ color: theme.color.textSub, fontSize: theme.font.small }}>还没有同步记录</Text>
        ) : (
          logs.map((log) => (
            <View key={log.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: theme.color.border }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Badge label={log.kind === 'push' ? '推送' : '拉取'} tone={log.ok ? 'green' : 'red'} />
                <Text style={{ color: theme.color.textSub, fontSize: theme.font.tiny }}>
                  {new Date(log.createdAt).toLocaleString()}
                </Text>
              </View>
              <Text style={{ fontSize: theme.font.small, marginTop: 4, color: theme.color.text }}>{log.message}</Text>
            </View>
          ))
        )}
      </Card>

      <Card>
        <SectionTitle>演示数据</SectionTitle>
        <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, marginBottom: 10 }}>
          当前种子包含 {stats.ewes} 只母羊、{stats.lambings} 条产羔记录、{stats.lambs} 只羔羊、{stats.fosters} 条寄养流转。
          重置会同时清空本机 SQLite 与模拟后台并重新生成。
        </Text>
        <Button title="重新生成演示数据" variant="secondary" onPress={reseed} />
      </Card>
    </ScrollView>
  );
}
