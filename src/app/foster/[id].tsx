import React, { useCallback, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { repo } from '@/db/repo';
import { appService, ValidationError } from '@/state/appService';
import { useData } from '@/state/DataContext';
import { Badge, Button, Card, ErrorBanner, Field, SectionTitle } from '@/components/ui';
import { theme } from '@/components/theme';
import { FosterRecord, Lamb, LambingRecord } from '@/domain/types';
import { isWithinFosterDateWindow } from '@/domain/engine';
import { RULES } from '@/domain/rules';

export default function FosterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refresh } = useData();
  const [lamb, setLamb] = useState<Lamb | null>(null);
  const [targetTag, setTargetTag] = useState('');
  const [targetLambing, setTargetLambing] = useState<LambingRecord | null>(null);
  const [nursingCount, setNursingCount] = useState<number | null>(null);
  const [check, setCheck] = useState<{ eligible: boolean; reason: string | null } | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLamb(await repo.getLamb(id));
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const runCheck = async () => {
    if (!lamb) return;
    setError(null);
    const tag = targetTag.trim();
    if (!tag) return;
    try {
      const result = await appService.evaluateFoster(lamb.id, tag);
      setCheck(result);
      const target = await repo.getLambingByEwe(tag);
      setTargetLambing(target);
      const nursing = await repo.listLambsNursedBy(tag);
      setNursingCount(nursing.length);
    } catch (e) {
      setCheck({ eligible: false, reason: e instanceof Error ? e.message : String(e) });
      setTargetLambing(null);
      setNursingCount(null);
    }
  };

  const submit = async () => {
    if (!lamb) return;
    setBusy(true);
    setError(null);
    try {
      const record: FosterRecord = await appService.fosterLamb({
        lambId: lamb.id,
        targetEweTag: targetTag,
        reason: reason || null,
      });
      refresh();
      router.replace(`/lamb/${lamb.id}`);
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

  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 48 }}>
      <ErrorBanner message={error} />

      <Card>
        <SectionTitle extra={<Badge label={lamb.tag} tone="blue" />}>被寄养羔羊</SectionTitle>
        <Text style={{ color: theme.color.textSub, fontSize: theme.font.small }}>
          出生 {new Date(lamb.bornAt).toLocaleString()} · 生母 {lamb.motherTag}
          {lamb.fosterMotherTag ? ` · 现寄养在 ${lamb.fosterMotherTag}` : ''}
        </Text>
      </Card>

      <Card>
        <Field label="寄养目标母羊耳标号" hint={`必须在羔羊出生前后 ${RULES.fosterDateWindowDays} 天内下羔，且哺乳不超过 ${RULES.fosterCapacity} 只`}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={{
                flex: 1,
                borderWidth: 1,
                borderColor: theme.color.border,
                borderRadius: theme.radius.sm,
                paddingHorizontal: 12,
                paddingVertical: 10,
                backgroundColor: theme.color.surface,
              }}
              value={targetTag}
              onChangeText={(t) => {
                setTargetTag(t);
                setCheck(null);
              }}
              onBlur={runCheck}
              placeholder="例如 M00256"
              autoCapitalize="characters"
            />
            <Button title="校验资格" variant="secondary" onPress={runCheck} />
          </View>
        </Field>

        {check ? (
          <View
            style={{
              padding: 12,
              borderRadius: theme.radius.sm,
              backgroundColor: check.eligible ? theme.color.primarySoft : theme.color.dangerSoft,
              marginBottom: 10,
            }}
          >
            <Text style={{ fontWeight: '800', color: check.eligible ? theme.color.primaryDark : theme.color.danger }}>
              {check.eligible ? '✓ 符合寄养条件' : '✗ 不能寄养给这只母羊'}
            </Text>
            {check.reason ? (
              <Text style={{ color: check.eligible ? theme.color.primaryDark : theme.color.danger, marginTop: 4, fontSize: theme.font.small }}>
                {check.reason}
              </Text>
            ) : null}
          </View>
        ) : null}

        {targetLambing ? (
          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: theme.font.small, color: theme.color.textSub }}>
              目标母羊产羔时间：{new Date(targetLambing.lambedAt).toLocaleString()}
            </Text>
            <Text style={{ fontSize: theme.font.small, color: theme.color.textSub, marginTop: 4 }}>
              日期窗口：{isWithinFosterDateWindow(lamb.bornAt, targetLambing.lambedAt) ? '符合' : '不符合'}（±{RULES.fosterDateWindowDays} 天）
            </Text>
            <Text style={{ fontSize: theme.font.small, color: theme.color.textSub, marginTop: 4 }}>
              当前哺乳羔羊数：{nursingCount ?? '-'} / {RULES.fosterCapacity}
            </Text>
          </View>
        ) : null}

        <Field label="寄养原因（可选）">
          <TextInput
            style={{
              borderWidth: 1,
              borderColor: theme.color.border,
              borderRadius: theme.radius.sm,
              paddingHorizontal: 12,
              paddingVertical: 10,
              backgroundColor: theme.color.surface,
              height: 64,
            }}
            value={reason}
            onChangeText={setReason}
            multiline
            placeholder="如：生母拒哺、奶水不足、三羔寄养"
          />
        </Field>

        <Button
          title="确认寄养并记录流转"
          onPress={submit}
          loading={busy}
          disabled={busy || !check?.eligible}
        />
      </Card>
    </ScrollView>
  );
}
