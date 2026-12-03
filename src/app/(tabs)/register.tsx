import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { appService, ValidationError } from '@/state/appService';
import { useData, toLocalInputValue, fromLocalInputValue, appNow } from '@/state/DataContext';
import { Badge, Button, Card, ErrorBanner, Field } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { theme } from '@/components/theme';
import { LITTER_SIZES, RULES } from '@/domain/rules';
import { LambSex } from '@/domain/types';

/** 原生端日期文本转 ISO；无法解析时抛错 */
function nativeTextToIso(text: string): string {
  const m = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/);
  if (!m) throw new ValidationError('产羔时间格式应为 YYYY-MM-DD HH:mm');
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new ValidationError('产羔时间不是有效日期');
  return d.toISOString();
}

function isoToNativeText(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface LambForm {
  tag: string;
  sex: LambSex;
  weight: string;
  tagError: string | null;
  tagOk: boolean;
}

function blankLamb(): LambForm {
  return { tag: '', sex: '公', weight: '', tagError: null, tagOk: false };
}

const inputStyle = {
  borderWidth: 1,
  borderColor: theme.color.border,
  borderRadius: theme.radius.sm,
  paddingHorizontal: 12,
  paddingVertical: 10,
  fontSize: theme.font.body,
  backgroundColor: theme.color.surface,
  color: theme.color.text,
};

export default function RegisterScreen() {
  const { refresh } = useData();
  const [eweTag, setEweTag] = useState('');
  const [eweError, setEweError] = useState<string | null>(null);
  const [eweOk, setEweOk] = useState(false);
  const [litterSize, setLitterSize] = useState<number>(1);
  const [lambedAt, setLambedAt] = useState(toLocalInputValue(appNow()));
  const [lambedAtText, setLambedAtText] = useState(isoToNativeText(appNow()));
  const [attendant, setAttendant] = useState('');
  const [note, setNote] = useState('');
  const [lambs, setLambs] = useState<LambForm[]>([blankLamb()]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const updateLamb = (idx: number, patch: Partial<LambForm>) => {
    setLambs((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const changeLitterSize = (size: number) => {
    setLitterSize(size);
    setLambs((prev) => {
      const next = [...prev];
      while (next.length < size) next.push(blankLamb());
      next.length = size;
      return next;
    });
  };

  const verifyEwe = async () => {
    const tag = eweTag.trim();
    if (!tag) return;
    const ewe = await appService.findEwe(tag);
    if (!ewe) {
      setEweError(`查不到母羊 ${tag}`);
      setEweOk(false);
    } else {
      setEweError(null);
      setEweOk(true);
    }
  };

  const verifyLambTag = async (idx: number) => {
    const tag = lambs[idx].tag.trim();
    if (!tag) return;
    const check = await appService.checkTagAvailable(tag);
    updateLamb(idx, { tagError: check.ok ? null : check.reason ?? '耳标不可用', tagOk: check.ok });
  };

  const autoFeedingPreview = useMemo(() => {
    const flags: boolean[] = lambs.map((l) => {
      const w = parseFloat(l.weight);
      if (!Number.isNaN(w) && w < RULES.lowBirthWeight) return true;
      return false;
    });
    if (litterSize === 3) {
      const weights = lambs.map((l) => parseFloat(l.weight));
      if (weights.every((w) => !Number.isNaN(w))) {
        const min = Math.min(...weights);
        const idx = weights.findIndex((w) => w === min);
        flags[idx] = true;
      }
    }
    return flags;
  }, [lambs, litterSize]);

  const resetForm = () => {
    setEweTag('');
    setEweOk(false);
    setEweError(null);
    setLitterSize(1);
    setLambs([blankLamb()]);
    setLambedAt(toLocalInputValue(appNow()));
    setLambedAtText(isoToNativeText(appNow()));
    setAttendant('');
    setNote('');
    setError(null);
    setSuccess(null);
  };

  const submit = async () => {
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const lambedIso =
        Platform.OS === 'web' ? fromLocalInputValue(lambedAt) : nativeTextToIso(lambedAtText);
      const baseTime = new Date(lambedIso).getTime();
      const record = await appService.registerLambing({
        eweTag,
        litterSize,
        lambedAt: lambedIso,
        attendant,
        note: note || null,
        lambs: lambs.map((l, i) => ({
          tag: l.tag,
          sex: l.sex,
          birthWeight: parseFloat(l.weight),
          bornAt: new Date(baseTime + i * 3 * 60 * 1000).toISOString(),
          note: null,
        })),
      });
      refresh();
      setSuccess(`登记成功：母羊 ${eweTag.trim()} 产 ${litterSize} 羔，已存本机待同步`);
      setTimeout(() => {
        resetForm();
        router.push(`/lambing/${record.id}`);
      }, 600);
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : `登记失败：${String(e)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 48 }}>
        <ErrorBanner message={error} />
        {success ? (
          <Card style={{ backgroundColor: theme.color.primarySoft, borderColor: theme.color.primary }}>
            <Text style={{ color: theme.color.primaryDark, fontWeight: '700' }}>{success}</Text>
          </Card>
        ) : null}

        <Card>
          <Field label="母羊耳标号" hint="输入后点右侧按钮核对母羊档案">
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[inputStyle, { flex: 1 }]}
                value={eweTag}
                onChangeText={(t) => {
                  setEweTag(t);
                  setEweOk(false);
                  setEweError(null);
                }}
                onBlur={verifyEwe}
                placeholder="例如 M00128"
                autoCapitalize="characters"
              />
              <Button title="核对" variant="secondary" small onPress={verifyEwe} />
            </View>
            {eweError ? <Text style={{ color: theme.color.danger, fontSize: theme.font.tiny, marginTop: 4 }}>{eweError}</Text> : null}
            {eweOk ? <Text style={{ color: theme.color.primary, fontSize: theme.font.tiny, marginTop: 4 }}>✓ 母羊档案核对通过</Text> : null}
          </Field>

          <Field label="产羔时间">
            <DateTimeField
              value={lambedAt}
              onChange={setLambedAt}
              textValue={lambedAtText}
              onTextChange={setLambedAtText}
            />
          </Field>

          <Field label="接羔员">
            <TextInput style={inputStyle} value={attendant} onChangeText={setAttendant} placeholder="姓名" />
          </Field>

          <Field label="胎数（必须与实际登记羔羊数一致）">
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {LITTER_SIZES.map((n) => (
                <Pressable
                  key={n}
                  onPress={() => changeLitterSize(n)}
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    borderRadius: theme.radius.sm,
                    alignItems: 'center',
                    backgroundColor: litterSize === n ? theme.color.primary : theme.color.surface,
                    borderWidth: 1.5,
                    borderColor: litterSize === n ? theme.color.primary : theme.color.border,
                  }}
                >
                  <Text style={{ fontWeight: '800', color: litterSize === n ? '#fff' : theme.color.textSub }}>
                    {n} 羔
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>
        </Card>

        {lambs.map((lamb, idx) => (
          <Card key={idx}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontWeight: '800', fontSize: theme.font.heading }}>第 {idx + 1} 只羔羊</Text>
              {autoFeedingPreview[idx] ? <Badge label="将自动进补饲名单" tone="orange" /> : null}
            </View>

            <Field label="羔羊耳标号（全社唯一）">
              <TextInput
                style={inputStyle}
                value={lamb.tag}
                onChangeText={(t) => updateLamb(idx, { tag: t, tagError: null, tagOk: false })}
                onBlur={() => verifyLambTag(idx)}
                placeholder="例如 G04321"
                autoCapitalize="characters"
              />
              {lamb.tagError ? (
                <Text style={{ color: theme.color.danger, fontSize: theme.font.tiny, marginTop: 4 }}>{lamb.tagError}</Text>
              ) : null}
              {lamb.tagOk ? (
                <Text style={{ color: theme.color.primary, fontSize: theme.font.tiny, marginTop: 4 }}>✓ 耳标号可用</Text>
              ) : null}
            </Field>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Field label="性别">
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {(['公', '母'] as LambSex[]).map((s) => (
                      <Pressable
                        key={s}
                        onPress={() => updateLamb(idx, { sex: s })}
                        style={{
                          flex: 1,
                          paddingVertical: 10,
                          borderRadius: theme.radius.sm,
                          alignItems: 'center',
                          backgroundColor: lamb.sex === s ? (s === '公' ? theme.color.info : theme.color.female) : theme.color.surface,
                          borderWidth: 1.5,
                          borderColor: theme.color.border,
                        }}
                      >
                        <Text style={{ fontWeight: '700', color: lamb.sex === s ? '#fff' : theme.color.textSub }}>{s}羔</Text>
                      </Pressable>
                    ))}
                  </View>
                </Field>
              </View>
              <View style={{ flex: 1 }}>
                <Field label={`出生体重（斤，低于 ${RULES.lowBirthWeight} 进补饲）`}>
                  <TextInput
                    style={inputStyle}
                    value={lamb.weight}
                    onChangeText={(t) => updateLamb(idx, { weight: t.replace(/[^0-9.]/g, '') })}
                    placeholder="如 5.6"
                    keyboardType="decimal-pad"
                  />
                </Field>
              </View>
            </View>
          </Card>
        ))}

        <Card>
          <Field label="备注（可选）">
            <TextInput style={[inputStyle, { height: 72 }]} value={note} onChangeText={setNote} multiline placeholder="难产、助产、保温等情况" />
          </Field>
        </Card>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <Button title="清空重填" variant="ghost" onPress={resetForm} style={{ flex: 1 }} />
          <Button
            title={submitting ? '提交中…' : '保存产羔登记'}
            onPress={submit}
            loading={submitting}
            disabled={submitting || !eweOk || lambs.some((l) => !l.tagOk) || lambs.some((l) => !parseFloat(l.weight))}
            style={{ flex: 2 }}
          />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 }}>
          <Ionicons name="cloud-offline-outline" size={16} color={theme.color.textSub} />
          <Text style={{ color: theme.color.textSub, fontSize: theme.font.small, flex: 1 }}>
            无信号也可登记，数据先存本机 SQLite，耳标即时查重用的是本机全社耳标库
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
