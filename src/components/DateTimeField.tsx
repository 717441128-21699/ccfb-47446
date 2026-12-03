// 跨端日期时间输入：Web 用原生 datetime-local，原生端用受控文本输入
import React from 'react';
import { Platform, TextInput, TextInputProps } from 'react-native';
import { theme } from './theme';

const webInputStyle = {
  borderWidth: 1,
  borderColor: theme.color.border,
  borderRadius: theme.radius.sm,
  paddingHorizontal: 12,
  paddingVertical: 10,
  fontSize: theme.font.body,
  backgroundColor: theme.color.surface,
  color: theme.color.text,
  width: '100%',
} as const;

const NATIVE_HINT = '格式 YYYY-MM-DD HH:mm';

export function DateTimeField({
  value,
  onChange,
  textValue,
  onTextChange,
}: {
  /** Web：YYYY-MM-DDTHH:mm */
  value: string;
  onChange: (v: string) => void;
  /** 原生：YYYY-MM-DD HH:mm 文本 */
  textValue: string;
  onTextChange: (v: string) => void;
}) {
  if (Platform.OS === 'web') {
    return (
      <input
        type="datetime-local"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={webInputStyle as React.CSSProperties}
      />
    );
  }
  const nativeProps: TextInputProps = {
    style: webInputStyle,
    value: textValue,
    onChangeText: onTextChange,
    placeholder: NATIVE_HINT,
  };
  return <TextInput {...nativeProps} />;
}
