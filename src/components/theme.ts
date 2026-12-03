// 草原主题色板
export const theme = {
  color: {
    bg: '#F4F1E8', // 毡房米色背景
    surface: '#FFFFFF',
    surfaceAlt: '#FBF8F0',
    primary: '#2E7D4F', // 草原绿
    primaryDark: '#1B5E37',
    primarySoft: '#DCEFE3',
    accent: '#C8772E', // 陶土橙（强调/警告）
    danger: '#B33A3A',
    dangerSoft: '#F8DEDE',
    warning: '#B7791F',
    warningSoft: '#FBF0D9',
    info: '#2B6CB0',
    infoSoft: '#E0EEFB',
    text: '#232A25',
    textSub: '#66736B',
    border: '#DDD7C8',
    male: '#2B6CB0',
    female: '#B04A7A',
  },
  radius: { sm: 8, md: 12, lg: 16 },
  space: (n: number) => n * 4,
  font: {
    title: 20,
    heading: 17,
    body: 15,
    small: 13,
    tiny: 12,
  },
} as const;

export type Theme = typeof theme;
