/**
 * SpeakSharp Global Design System
 * Single source of truth for design tokens, story screen palettes,
 * accessible status indicators, typography scale, spacing (8px grid), and component classes.
 */

export const DS_COLORS = {
  bg: '#0A0A0F',
  ink: '#F4F4F8',
  inkMuted: '#A1A1B5',
  surface: '#15151C',
  surfaceSubtle: '#1E1E28',
  border: 'rgba(255, 255, 255, 0.08)',
  borderSubtle: 'rgba(255, 255, 255, 0.06)',
  indigo: '#6366F1',
  violet: '#A855F7',
  cyan: '#22D3EE',
  good: '#34D399',
  goodBg: 'rgba(52, 211, 153, 0.12)',
  goodText: '#34D399',
  warning: '#FBBF24',
  warningBg: 'rgba(251, 191, 36, 0.12)',
  warningText: '#FBBF24',
  bad: '#FB7185',
  badBg: 'rgba(251, 113, 133, 0.12)',
  badText: '#FB7185',
  grey: '#64748B',
  track: '#1E1E28',
  selectedBorder: '#6366F1',
  selectedBg: 'rgba(99, 102, 241, 0.15)',
} as const;

export const DS_FONTS = {
  display: "'Bricolage Grotesque', 'Space Grotesk', system-ui, sans-serif",
  body: "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "'JetBrains Mono', monospace",
} as const;

export const DS_TYPE_SCALE = {
  sm: 'text-[14px] leading-[1.45]',
  base: 'text-[16px] leading-[1.55]',
  lg: 'text-[20px] leading-[1.35]',
  xl: 'text-[32px] leading-[1.15]',
  hero: 'text-[44px] sm:text-[60px] leading-[1.03]',
} as const;

export const DS_CLASSES = {
  card: 'ds-card',
  subcard: 'ds-subcard',
  input: 'ds-input',
  btnPrimary: 'ds-btn-primary',
  btnSecondary: 'ds-btn-secondary',
  focusRing: 'ds-focus-ring',
} as const;

export type SemanticStatus = 'green' | 'amber' | 'red';

export const STATUS_TOKENS: Record<
  SemanticStatus,
  {
    color: string;
    label: string;
    badgeClass: string;
    cardBorderClass: string;
    panelClass: string;
    iconBgClass: string;
    dotColor: string;
  }
> = {
  green: {
    color: DS_COLORS.good,
    label: 'On target',
    badgeClass: 'bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/30',
    cardBorderClass: 'border-[#34D399]/30',
    panelClass: 'bg-[#34D399]/10 text-[#F4F4F8] border border-[#34D399]/30',
    iconBgClass: 'bg-[#34D399]/20 text-[#34D399] border border-[#34D399]/40',
    dotColor: DS_COLORS.good,
  },
  amber: {
    color: DS_COLORS.warning,
    label: 'Needs adjustment',
    badgeClass: 'bg-[#FBBF24]/15 text-[#FBBF24] border border-[#FBBF24]/30',
    cardBorderClass: 'border-[#FBBF24]/30',
    panelClass: 'bg-[#FBBF24]/10 text-[#F4F4F8] border border-[#FBBF24]/30',
    iconBgClass: 'bg-[#FBBF24]/20 text-[#FBBF24] border border-[#FBBF24]/40',
    dotColor: DS_COLORS.warning,
  },
  red: {
    color: DS_COLORS.bad,
    label: 'Needs attention',
    badgeClass: 'bg-[#FB7185]/15 text-[#FB7185] border border-[#FB7185]/30',
    cardBorderClass: 'border-[#FB7185]/30',
    panelClass: 'bg-[#FB7185]/10 text-[#F4F4F8] border border-[#FB7185]/30',
    iconBgClass: 'bg-[#FB7185]/20 text-[#FB7185] border border-[#FB7185]/40',
    dotColor: DS_COLORS.bad,
  },
};

export interface StoryScreenTheme {
  bg: string;
  text: string;
  muted: string;
  kicker: string;
  borderSubtle: string;
  card: string;
  subCard: string;
  primaryBtn: string;
  secondaryBtn: string;
  dotActive: string;
  dotPast: string;
  dotFuture: string;
  inputClass: string;
}

export const STORY_SCREEN_THEMES: Record<number, StoryScreenTheme> = {
  // 0: Screen 0 (Guess) - Dark Near-Black with Violet/Indigo Accent
  0: {
    bg: 'bg-[#0A0A0F]',
    text: 'text-[#F4F4F8]',
    muted: 'text-[#A1A1B5]',
    kicker: 'text-[#A855F7]',
    borderSubtle: 'border-white/[0.08]',
    card: 'ds-card',
    subCard: 'ds-subcard',
    primaryBtn: 'ds-btn-primary',
    secondaryBtn: 'ds-btn-secondary',
    dotActive: 'bg-[#A855F7]',
    dotPast: 'bg-[#6366F1]/70',
    dotFuture: 'bg-white/20',
    inputClass: 'ds-input',
  },
  // 1: Screen 1 (Replay) - Deep Slate Ink with Cyan Accent
  1: {
    bg: 'bg-[#0D0E15]',
    text: 'text-[#F4F4F8]',
    muted: 'text-[#A1A1B5]',
    kicker: 'text-[#22D3EE]',
    borderSubtle: 'border-white/[0.08]',
    card: 'ds-card',
    subCard: 'ds-subcard',
    primaryBtn: 'ds-btn-primary',
    secondaryBtn: 'ds-btn-secondary',
    dotActive: 'bg-[#22D3EE]',
    dotPast: 'bg-[#22D3EE]/70',
    dotFuture: 'bg-white/20',
    inputClass: 'ds-input',
  },
  // 2: Screen 2 (Say it cleaner) - Deep Midnight Forest with Emerald/Good Accent
  2: {
    bg: 'bg-[#091210]',
    text: 'text-[#F4F4F8]',
    muted: 'text-[#A1A1B5]',
    kicker: 'text-[#34D399]',
    borderSubtle: 'border-white/[0.08]',
    card: 'ds-card',
    subCard: 'ds-subcard',
    primaryBtn: 'ds-btn-primary',
    secondaryBtn: 'ds-btn-secondary',
    dotActive: 'bg-[#34D399]',
    dotPast: 'bg-[#34D399]/70',
    dotFuture: 'bg-white/20',
    inputClass: 'ds-input',
  },
  // 3: Screen 3 (Your mission) - Deep Amethyst with Amber Accent
  3: {
    bg: 'bg-[#120E1A]',
    text: 'text-[#F4F4F8]',
    muted: 'text-[#A1A1B5]',
    kicker: 'text-[#FBBF24]',
    borderSubtle: 'border-white/[0.08]',
    card: 'ds-card',
    subCard: 'ds-subcard',
    primaryBtn: 'ds-btn-primary',
    secondaryBtn: 'ds-btn-secondary',
    dotActive: 'bg-[#FBBF24]',
    dotPast: 'bg-[#FBBF24]/70',
    dotFuture: 'bg-white/20',
    inputClass: 'ds-input',
  },
  // 4: Screen 4 (Progress) - Dark Near-Black with Cyan & Indigo Accents
  4: {
    bg: 'bg-[#0A0A0F]',
    text: 'text-[#F4F4F8]',
    muted: 'text-[#A1A1B5]',
    kicker: 'text-[#22D3EE]',
    borderSubtle: 'border-white/[0.08]',
    card: 'ds-card',
    subCard: 'ds-subcard',
    primaryBtn: 'ds-btn-primary',
    secondaryBtn: 'ds-btn-secondary',
    dotActive: 'bg-[#22D3EE]',
    dotPast: 'bg-[#6366F1]/70',
    dotFuture: 'bg-white/20',
    inputClass: 'ds-input',
  },
};
