export type TalkTypeId = 'pitch' | 'viva' | 'presentation';
export type StudyGroup = 'A' | 'B';
export type CoachingStyle = 'gentle' | 'direct' | 'exam_focused';
export type TargetMode = 'standard' | 'adaptive';
export type LanguageMix = 'english' | 'hinglish' | 'tamil_english' | 'other';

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

export interface TranscriptWord {
  word: string;
  start: number; // start time in seconds
  end: number; // end time in seconds
  confidence?: number; // optional recognition confidence (0-1 or 0-100)
  ignoreFiller?: boolean;
  ignoreRepetition?: boolean;
}

export interface PauseEvent {
  start: number; // start time in seconds
  end: number; // end time in seconds
  duration: number; // duration in seconds
}

export interface PitchPoint {
  time: number; // time in seconds
  hz: number; // estimated fundamental frequency in Hz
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

export type CueFeedbackReason =
  | 'Not relevant'
  | 'Too vague'
  | 'Already know this'
  | 'Unfair';

export interface CueFeedbackEntry {
  cueIndex: number;
  metricId: string;
  issue: string;
  rating: 'up' | 'down';
  reason?: CueFeedbackReason;
  updatedAt: number;
}

export interface PersonalBestInfo {
  valueDisplay: string;
  beatsIt: boolean;
}

export interface CommentReplyMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

export interface CommentThreadItem {
  id: string;
  metricId: string;
  timestampSeconds: number;
  observation: string;
  status: 'open' | 'resolved';
  action: 'normal' | 'intentional' | 'disagree';
  reason?: string;
  replies: CommentReplyMessage[];
}

export interface FillerProfileEntry {
  word: string;
  totalRatePerMinute: number;
  currentRatePerMinute: number;
  previousRatePerMinute: number | null;
  trend: 'rising' | 'falling' | 'steady' | 'first_run';
  trendNote: string;
}

export interface RepeatedWordStat {
  word: string;
  count: number;
  percentageOfSpeech: number; // e.g. 3.2%
  isCrutchWord: boolean; // e.g. "basically", "actually", "like", "stuff", "very", "really", "so", "just"
  occurrences: { startIdx: number; endIdx: number }[];
  coachingSuggestion?: string;
}

export type GoalMetricId =
  | 'fillers'
  | 'pace'
  | 'duration'
  | 'pauses'
  | 'repetition'
  | 'vocal_variation'
  | 'custom';

export interface NextRunGoal {
  id: string;
  metricId: GoalMetricId;
  label: string;
  comparator?: 'lt' | 'lte' | 'gte' | 'range';
  targetValue?: number;
  targetMax?: number;
  unit?: string;
  isCustomText?: boolean;
  customSelfMet?: boolean;
}

export interface GoalEvaluationResult {
  goal: NextRunGoal;
  met: boolean | null;
  actualValueDisplay: string;
  targetDisplay: string;
}

export type ScriptDiffStatus = 'matched' | 'skipped' | 'extra';

export interface ScriptDiffToken {
  text: string;
  status: ScriptDiffStatus;
}

export interface ScriptComparisonResult {
  coveragePercent: number;
  totalScriptWords: number;
  matchedCount: number;
  skippedCount: number;
  extraCount: number;
  items: ScriptDiffToken[];
}

export interface SpeechAttempt {
  id: string;
  attemptNumber: number;
  timestamp: number;
  participantId?: string;
  group?: StudyGroup;
  coachingStyle?: CoachingStyle;
  targetMode?: TargetMode;
  effectiveTargets?: {
    targetFillersPerMin: number;
    targetMaxPauseSeconds: number;
  };
  talkTypeId: TalkTypeId;
  audioUrl?: string; // object URL or data URL for playback
  audioDuration: number; // seconds
  transcript: string;
  originalTranscript?: string; // preserved pre-correction transcript for export
  scriptText?: string;
  words?: TranscriptWord[];
  originalWords?: TranscriptWord[]; // preserved pre-correction words
  originalOverallScore?: number;
  correctionCount?: number;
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
  vocalDynamicScore: number; // 0 - 100 mapped from semitone spread
  pitchVariationHz: number; // std dev in Hz
  pitchSemitoneStdDev?: number; // std dev in semitones relative to median pitch
  medianPitchHz?: number; // speaker median pitch in Hz
  voicedFrameCount?: number; // voiced frames detected (>= 50 required)
  hasEnoughVoicedAudio?: boolean;
  pitchContour?: PitchPoint[]; // time-series pitch points (Hz) for timeline view
  waveformPeaks: number[]; // normalized peaks 0-1 for waveform visualizer
  highlightSpans: HighlightedSpan[];
  nextRunGoal?: NextRunGoal; // Goal chosen after this run for the following run
  targetGoalForThisRun?: NextRunGoal; // Goal carried over from the previous run
  cueFeedback?: CueFeedbackEntry[]; // User 👍/👎 and reason responses on Coach Cues
  hiddenCueTypes?: string[]; // Cue types hidden on this run due to 2+ 👎 ratings
  fallbackCueTypes?: string[]; // Suppressed cue types shown because no other cue was available
  commentThreads?: CommentThreadItem[];
  isDemo?: boolean;
}

export type DataQualityLevel = 'High' | 'Medium' | 'Low';

export interface DataQualityEvaluation {
  level: DataQualityLevel;
  reason: string;
  recommendation: string;
  shortTag: string;
  durationRatioPercent: number;
  averageWordConfidence: number | null;
}
