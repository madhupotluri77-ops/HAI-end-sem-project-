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
    durationRange: [110, 130], // 1:50 to 2:10
    idealPaceRange: [130, 160], // energetic conversational pace
    targetFillersPerMin: 2.0, // max 4 fillers total
    targetRepeatsPerMin: 0.8,
    targetMaxPauseSeconds: 2.2, // quick transitions
    idealPausesRange: [2, 6],
    expectedVocalDynamicMin: 35,
  },
  viva: {
    id: 'viva',
    name: '5-minute viva',
    badge: '5 Min',
    tagline: 'Structured & articulate defence',
    description: 'Designed for thesis orals, project examinations, and technical Q&A.',
    targetDurationSeconds: 300, // 5:00
    durationRange: [270, 330], // 4:30 to 5:30
    idealPaceRange: [120, 150], // measured, thoughtful pace
    targetFillersPerMin: 1.8, // high clarity required
    targetRepeatsPerMin: 0.6,
    targetMaxPauseSeconds: 3.5, // thoughtful pauses before complex points are natural
    idealPausesRange: [4, 10],
    expectedVocalDynamicMin: 30,
  },
  presentation: {
    id: 'presentation',
    name: 'Class presentation',
    badge: '7 Min',
    tagline: 'Engaging, clear & balanced',
    description: 'Standard classroom seminar or slide lecture with smooth narrative transitions.',
    targetDurationSeconds: 420, // 7:00
    durationRange: [360, 480], // 6:00 to 8:00
    idealPaceRange: [125, 155], // comfortable listening speed
    targetFillersPerMin: 2.2,
    targetRepeatsPerMin: 0.8,
    targetMaxPauseSeconds: 3.0,
    idealPausesRange: [5, 14],
    expectedVocalDynamicMin: 32,
  },
};

export const TALK_TYPES_LIST = Object.values(TALK_TYPE_CONFIGS);

/**
 * Single source-of-truth filler words config array.
 * Matched in code against the raw verbatim transcript.
 */
export const FILLER_WORDS: readonly string[] = [
  'um',
  'uh',
  'er',
  'ah',
  'like',
  'you know',
  'basically',
  'actually',
  'literally',
  'kind of',
  'sort of',
  'i mean',
  'so yeah',
  'right',
];

export function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
