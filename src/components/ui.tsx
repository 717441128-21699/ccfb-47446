// 通用 UI 组件（React Native 跨端，Web 同样可用）
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { theme } from './theme';

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, extra }: { children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {extra}
    </View>
  );
}

type BadgeTone = 'green' | 'orange' | 'red' | 'blue' | 'pink' | 'gray' | 'purple';

const toneStyles: Record<BadgeTone, { bg: string; fg: string }> = {
  green: { bg: theme.color.primarySoft, fg: theme.color.primaryDark },
  orange: { bg: theme.color.warningSoft, fg: theme.color.warning },
  red: { bg: theme.color.dangerSoft, fg: theme.color.danger },
  blue: { bg: theme.color.infoSoft, fg: theme.color.info },
  pink: { bg: '#F7E3EE', fg: theme.color.female },
  gray: { bg: '#ECEAE2', fg: theme.color.textSub },
  purple: { bg: '#ECE4F7', fg: '#6B46C1' },
};

export function Badge({ label, tone = 'gray' }: { label: string; tone?: BadgeTone }) {
  const t = toneStyles[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text style={[styles.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  small,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const bg =
    variant === 'primary'
      ? theme.color.primary
      : variant === 'danger'
        ? theme.color.danger
        : variant === 'secondary'
          ? theme.color.surface
          : 'transparent';
  const fg = variant === 'secondary' ? theme.color.primary : variant === 'ghost' ? theme.color.textSub : '#fff';
  const borderColor = variant === 'secondary' ? theme.color.primary : 'transparent';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, borderColor, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
    </View>
  );
}

export function StatPill({ label, value, tone }: { label: string; value: string | number; tone?: BadgeTone }) {
  const t = toneStyles[tone ?? 'gray'];
  return (
    <View style={[styles.statPill, { backgroundColor: t.bg }]}>
      <Text style={[styles.statValue, { color: t.fg }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorBanner}>
      <Text style={styles.errorBannerText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.color.border,
    padding: 14,
    marginBottom: 10,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: theme.font.heading, fontWeight: '700', color: theme.color.text },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  badgeText: { fontSize: theme.font.tiny, fontWeight: '700' },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  buttonSmall: { paddingVertical: 8, paddingHorizontal: 12 },
  buttonText: { fontSize: theme.font.body, fontWeight: '700' },
  buttonTextSmall: { fontSize: theme.font.small },
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: theme.font.heading, fontWeight: '700', color: theme.color.textSub, marginBottom: 6 },
  emptyHint: { fontSize: theme.font.small, color: theme.color.textSub, textAlign: 'center' },
  statPill: { flex: 1, borderRadius: theme.radius.md, paddingVertical: 10, alignItems: 'center', marginHorizontal: 4 },
  statValue: { fontSize: 22, fontWeight: '800' },
  statLabel: { fontSize: theme.font.tiny, marginTop: 2, fontWeight: '600' },
  field: { marginBottom: 14 },
  fieldLabel: { fontSize: theme.font.small, fontWeight: '700', color: theme.color.textSub, marginBottom: 6 },
  fieldHint: { fontSize: theme.font.tiny, color: theme.color.textSub, marginTop: 4 },
  errorBanner: {
    backgroundColor: theme.color.dangerSoft,
    borderColor: theme.color.danger,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 10,
    marginBottom: 10,
  },
  errorBannerText: { color: theme.color.danger, fontSize: theme.font.small, fontWeight: '600' },
});
