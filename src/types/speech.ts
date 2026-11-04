export type TalkTypeId = 'pitch' | 'viva' | 'presentation';

export interface TalkTypeConfig {
  id: TalkTypeId;
  name: string;
  badge: string;
  tagline: string;
  description: string;
  targetDurationSeconds: number; // e.g. 120s
  durationRange: [number, number]; // [minSec, maxSec] e.g. [105, 135]
  idealPaceRange: [number, number]; // [minWpm, maxWpm] e.g. [120, 160]
  targetFillersPerMin: number; // max acceptable fillers per minute, e.g. 2.0
  targetRepeatsPerMin: number; // max acceptable repeats per minute, e.g. 0.8
  targetMaxPauseSeconds: number; // max acceptable single pause duration, e.g. 2.5s
  idealPausesRange: [number, number]; // expected natural pauses > 1s per speech
  expectedVocalDynamicMin: number; // minimum dynamic range % (e.g. 35)
}

export interface PauseEvent {
  start: number; // start time in seconds
  end: number; // end time in seconds
  duration: number; // duration in seconds
}

export interface HighlightedSpan {
  startIdx: number; // character start index in transcript
  endIdx: number; // character end index in transcript
  type: 'filler' | 'repetition';
  text: string;
  suggestion?: string;
}

export interface MetricEvaluation {
  id: 'duration' | 'pace' | 'fillers' | 'repetition' | 'pauses' | 'vocal_variation';
  name: string;
  valueDisplay: string;
  rawNumericValue: number;
  targetDisplay: string;
  status: 'green' | 'amber' | 'red'; // Color coded
  score: number; // 0 - 100
  deviationPercent: number; // distance from ideal (used to pick top 2 in code)
  feedbackLabel: string;
  shortSummary: string;
  details: string;
}

export interface CoachingTip {
  metricId: string;
  issue: string;
  tip: string;
  goal: string;
}

export interface RepeatedWordStat {
  word: string;
  count: number;
  percentageOfSpeech: number; // e.g. 3.2%
  isCrutchWord: boolean; // e.g. "basically", "actually", "like", "stuff", "very", "really", "so", "just"
  occurrences: { startIdx: number; endIdx: number }[];
  coachingSuggestion?: string;
}

export interface SpeechAttempt {
  id: string;
  attemptNumber: number;
  timestamp: number;
  talkTypeId: TalkTypeId;
  audioUrl?: string; // object URL or data URL for playback
  audioDuration: number; // seconds
  transcript: string;
  wordCount: number;
  metrics: {
    duration: MetricEvaluation;
    pace: MetricEvaluation;
    fillers: MetricEvaluation;
    repetition: MetricEvaluation;
    pauses: MetricEvaluation;
    vocalVariation: MetricEvaluation;
  };
  overallScore: number; // 0 - 100
  weakestMetricIds: [string, string]; // Chosen strictly in code
  topCoachingTips: CoachingTip[]; // 2 actionable cards
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number;
  fillersCount: number;
  fillersPerMinute: number;
  fillerList: { word: string; count: number }[];
  repetitionsCount: number;
  repetitionList: string[];
  repeatedWordStats: RepeatedWordStat[]; // Complete breakdown of all words repeatedly used
  vocalDynamicScore: number; // 0 - 100
  pitchVariationHz: number; // std dev in Hz
  waveformPeaks: number[]; // normalized peaks 0-1 for waveform visualizer
  highlightSpans: HighlightedSpan[];
  isDemo?: boolean;
}
