import { TalkTypeConfig, TalkTypeId } from '../types/speech';

export type { TalkTypeConfig, TalkTypeId };

export const TALK_TYPE_CONFIGS: Record<TalkTypeId, TalkTypeConfig> = {
  pitch: {
    id: 'pitch',
    name: '2-minute pitch',
    badge: '2 Min',
    tagline: 'High impact & crisp delivery',
    description: 'Ideal for project showcases, startup demos, and quick student introductions.',
    targetDurationSeconds: 120, // 2:00
    durationRange: [114, 126], // ±5% ideal window
    idealPaceRange: [125, 155],
    targetFillersPerMin: 1.5,
    targetRepeatsPerMin: 0.8,
    targetMaxPauseSeconds: 2.0,
    idealPausesRange: [2, 6],
    expectedVocalDynamicMin: 75,
  },
  viva: {
    id: 'viva',
    name: '5-minute viva',
    badge: '5 Min',
    tagline: 'Structured & articulate defence',
    description: 'Designed for thesis orals, project examinations, and technical Q&A.',
    targetDurationSeconds: 300, // 5:00
    durationRange: [285, 315], // ±5% ideal window
    idealPaceRange: [115, 145],
    targetFillersPerMin: 2.0,
    targetRepeatsPerMin: 0.6,
    targetMaxPauseSeconds: 2.5,
    idealPausesRange: [4, 10],
    expectedVocalDynamicMin: 70,
  },
  presentation: {
    id: 'presentation',
    name: 'Class presentation',
    badge: '7 Min',
    tagline: 'Engaging, clear & balanced',
    description: 'Standard classroom seminar or slide lecture with smooth narrative transitions.',
    targetDurationSeconds: 420, // 7:00
    durationRange: [399, 441], // ±5% ideal window
    idealPaceRange: [120, 150],
    targetFillersPerMin: 2.0,
    targetRepeatsPerMin: 0.8,
    targetMaxPauseSeconds: 2.0,
    idealPausesRange: [5, 14],
    expectedVocalDynamicMin: 75,
  },
};

export const TALK_TYPES_LIST = Object.values(TALK_TYPE_CONFIGS);

export function buildEffectiveTalkConfig(
  talkTypeId: TalkTypeId,
  customTargetSeconds?: number
): TalkTypeConfig {
  const base = TALK_TYPE_CONFIGS[talkTypeId];
  const target =
    customTargetSeconds && customTargetSeconds >= 15
      ? Math.round(customTargetSeconds)
      : base.targetDurationSeconds;
  const minDur = Math.round(target * 0.95);
  const maxDur = Math.round(target * 1.05);

  return {
    ...base,
    targetDurationSeconds: target,
    durationRange: [minDur, maxDur],
  };
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
