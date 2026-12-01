export type TalkTypeId = 'pitch' | 'viva' | 'presentation';

export type StudyGroup = 'Coach' | 'Practice alone';

export type ErrorNoticeKind =
  | 'mic_permission_denied'
  | 'no_audio_detected'
  | 'transcription_failed'
  | 'slow_network'
  | 'general';

export interface ErrorNotice {
  kind: ErrorNoticeKind;
  title: string;
  whatHappened: string;
  nextStep: string;
  details?: string;
}

export interface QuestionnaireAnswers {
  feedbackClear: number | null;
  feedbackUseful: number | null;
  feelMoreConfident: number | null;
  submittedAt?: number;
}

export interface AttemptCsvRow {
  participantId: string;
  group: StudyGroup;
  attemptNumber: number;
  talkType: string;
  timestamp: string;
  duration: number;
  wordsPerMinute: number;
  fillerCount: number;
  fillerPerMinute: number;
  repeatedWords: number;
  longPauseCount: number;
  longestPause: number;
  vocalVariation: number;
  overallScore: number;
  feedbackClear: number | '';
  feedbackUseful: number | '';
  feelMoreConfident: number | '';
  // New columns at end (backward-compatible)
  predictedFillers?: number | '';
  negotiatedGoal?: string;
  goalMet?: string;
  intentionalIssuesCount?: number;
  editedWordsCount?: number;
  coachingLevel?: CoachingLevel | '';
  coachingStyle?: CoachingStyle | '';
  targetMode?: TargetMode | '';
  languageMix?: LanguageMix | '';
  suppressedIssues?: string;
  cueFeedback?: string;
  pausesPerMinute?: number;
  dataQuality?: string;
  transcriptCorrectionsCount?: number;
  disagreeCount?: number;
  thumbsUpCount?: number;
  thumbsDownCount?: number;
  askCoachQuestionCount?: number;
  predictedVsActualFillerGap?: number | '';
  goalProposed?: string;
  goalChosen?: string;
}

export type CoachingStyle = 'encouraging' | 'direct' | 'analytical';
export type CoachingLevel = 'just_data' | 'suggest' | 'coach_me';
export type LanguageMix = 'en' | 'en_hi' | 'en_ta' | 'other';
export type TargetMode = 'standard' | 'adaptive';

export interface SetupOptions {
  customFillers: string[];
  languageMix: LanguageMix;
  coachingStyle: CoachingStyle;
  coachingLevel: CoachingLevel;
  targetMode: TargetMode;
  accentNoPenalty: boolean;
  scriptText?: string;
}

export interface NegotiatedGoal {
  metricId: 'duration' | 'pace' | 'fillers' | 'repetition' | 'pauses' | 'vocal_variation';
  targetValue: string;
  rawTarget: number;
  status: 'pending' | 'met' | 'not_met';
  originalProposal: string;
  originalRawTarget?: number;
  deviationPercent?: number;
  adjustmentType?: 'proposed' | 'easier' | 'harder' | 'custom';
}

export interface CueFeedbackEntry {
  rating?: 'up' | 'down';
  reason?: string;
}

export interface ScriptAnalysis {
  coveragePercent: number; // 0-100%
  matchedWords: number;
  skippedWords: string[];
  improvisedWords: string[];
}

export interface StudentRecordGroup {
  participantId: string;
  group: StudyGroup;
  attemptCount: number;
  latestScore: number;
  bestScore: number;
  averageScore: number;
  firstScore: number;
  scoreDelta: number;
  latestTimestamp: number;
  attempts: SpeechAttempt[];
}

export interface TalkTypeConfig {
  id: TalkTypeId;
  name: string;
  badge: string;
  tagline: string;
  description: string;
  targetDurationSeconds: number; // e.g. 120s (user-configurable)
  durationRange: [number, number]; // ±5% ideal window [minSec, maxSec]
  idealPaceRange: [number, number]; // [minWpm, maxWpm] e.g. [120, 150]
  targetFillersPerMin: number; // max ideal fillers per minute, e.g. 2.0
  targetRepeatsPerMin: number; // max acceptable repeats per minute
  targetMaxPauseSeconds: number; // max natural pause duration, e.g. 2.0s
  idealPausesRange: [number, number]; // expected natural pauses per speech
  expectedVocalDynamicMin: number; // minimum ideal vocal variation score (75)
}

export interface PauseEvent {
  start: number; // start time in seconds
  end: number; // end time in seconds
  duration: number; // duration in seconds
  category?: 'natural' | 'warning' | 'long'; // 0.5-2s natural, 2-3s warning, >3s long
}

export interface HighlightedSpan {
  startIdx: number; // character start index in transcript
  endIdx: number; // character end index in transcript
  type: 'filler' | 'repetition' | 'false_start';
  text: string;
  suggestion?: string;
  explanation?: string;
}

export interface MetricSubDetail {
  label: string;
  value: string;
}

export interface MetricEvaluation {
  id: 'duration' | 'pace' | 'fillers' | 'repetition' | 'pauses' | 'vocal_variation';
  name: string;
  valueDisplay: string;
  rawNumericValue: number;
  targetDisplay: string;
  status: 'green' | 'amber' | 'red'; // green = On Target, amber = Needs Adjustment, red = Needs Attention
  score: number; // 0 - 100
  deviationPercent: number; // distance from ideal (used to pick weakest areas in code)
  feedbackLabel: string;
  shortSummary: string;
  details: string;
  subMetrics?: MetricSubDetail[];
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
  isCrutchWord: boolean;
  occurrences: { startIdx: number; endIdx: number }[];
  coachingSuggestion?: string;
}

export interface UnclearWordItem {
  word: string;
  reason: string;
  suggestion: string;
}

export interface ClarityAnalysis {
  available: boolean;
  unavailableReason?: string;
  score?: number; // 0 - 100
  intelligibilityLabel?: 'Clear' | 'Mostly Clear' | 'Needs Clarity';
  summary?: string;
  unclearWords: UnclearWordItem[];
  suggestions: string[];
}

export interface PersonalizedFeedback {
  available: boolean;
  unavailableReason?: string;
  strongestAreas: { area: string; detail: string }[];
  weakestAreas: { area: string; detail: string }[];
  suggestions: { title: string; action: string; impact: string }[];
}

export interface TranscriptWord {
  word: string;
  start: number; // in seconds
  end: number; // in seconds
}

export interface SpeechAttempt {
  id: string;
  participantId?: string;
  group?: StudyGroup;
  attemptNumber: number;
  timestamp: number;
  talkTypeId: TalkTypeId;
  targetDurationSeconds?: number;
  audioUrl?: string;
  audioDuration: number; // seconds
  transcript: string;
  words?: TranscriptWord[];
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
  weakestMetricIds: [string, string];
  topCoachingTips: CoachingTip[];
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number; // pauses > 2.0s (or >1s legacy)
  averagePauseSeconds?: number;
  naturalPausesCount?: number; // 0.5 - 2.0s
  warningPausesCount?: number; // 2.0 - 3.0s
  longPausesOver3sCount?: number; // > 3.0s
  fillersCount: number;
  fillersPerMinute: number;
  fillerList: { word: string; count: number }[];
  repetitionsCount: number; // false starts count (kept for backward compatibility)
  repetitionList: string[];
  falseStartsCount?: number;
  falseStartList?: string[];
  repeatedPhrasesCount?: number;
  repeatedPhraseList?: { phrase: string; count: number }[];
  intentionalRepetitionsCount?: number;
  repetitionPercentage?: number; // % of total spoken words (excluding intentional emphasis)
  repeatedWordStats: RepeatedWordStat[];
  vocalDynamicScore: number; // 0 - 100
  pitchVariationHz: number;
  pitchVariationScore?: number;
  loudnessVariationScore?: number;
  vocalEmphasisScore?: number;
  waveformPeaks: number[];
  highlightSpans: HighlightedSpan[];
  clarityAnalysis?: ClarityAnalysis;
  personalizedFeedback?: PersonalizedFeedback;
  questionnaire?: QuestionnaireAnswers;
  isDemo?: boolean;
  originalTranscript?: string;
  isEdited?: boolean;
  predictedFillers?: number;
  negotiatedGoal?: NegotiatedGoal;
  goalMet?: boolean;
  intentionalIssues?: string[];
  disagreedIssues?: string[];
  resolvedMoments?: string[];
  scriptStats?: ScriptAnalysis;
  adaptiveTargetNotice?: {
    message: string;
    metricId: string;
    previousTarget: number;
    newTarget: number;
  };
  coachingLevel?: CoachingLevel;
  coachingStyle?: CoachingStyle;
  targetMode?: TargetMode;
  languageMix?: LanguageMix;
  customFillers?: string[];
  suppressedIssues?: string[];
  cueFeedback?: Record<string, CueFeedbackEntry>;
  transcriptCorrectionsCount?: number;
  askCoachQuestionsCount?: number;
  excludedFillers?: string[];
  selfFeeling?: string;
}

export interface PreliminaryAudioInsights {
  durationSeconds: number;
  pausesCount: number;
  longestPauseSeconds: number;
  vocalDynamicScore: number;
  waveformPeaks: number[];
}
