import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  SpeechAttempt,
  NextRunGoal,
  CueFeedbackReason,
  MetricEvaluation,
  CoachingTip,
  GoalMetricId,
} from '../types/speech';
import { TalkTypeConfig, TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import { STATUS_TOKENS } from '../theme/designSystem';
import { ScoreRing } from './ScoreRing';
import { TopThingsToFix } from './TopThingsToFix';
import { WaveformViewer } from './WaveformViewer';
import { TimelineSectionPanel } from './TimelineSectionPanel';
import { WhatIfSimulatorPanel } from './WhatIfSimulatorPanel';
import { GuidedDebrief } from './GuidedDebrief';
import { TranscriptViewer } from './TranscriptViewer';
import { RepeatedWordsInspector } from './RepeatedWordsInspector';
import { NextRunGoalSelector } from './NextRunGoalSelector';
import { FillerProfileCard } from './FillerProfileCard';
import { ScriptComparisonCard } from './ScriptComparisonCard';
import { ConfettiBurst } from './ConfettiBurst';
import { WrappedStoryView } from './WrappedStoryView';
import { getFlaggedRepeatedWords } from '../utils/textAnalysis';
import {
  evaluateGoalAgainstAttempt,
  computeMetricPersonalBests,
  computeDataQuality,
  WhatIfSimulationResult,
  buildGoalForMetric,
  generateNextRunGoalOptions,
} from '../utils/scoreCalculator';
import {
  TimelineMetricKey,
  extractProblemMomentsForMetric,
  extractTopProblemMoments,
} from '../utils/timelineMetrics';
import {
  PlayCircle,
  BarChart2,
  TrendingUp,
  Repeat,
  Download,
  Target,
  Check,
  CheckCircle2,
  X,
  PartyPopper,
  HeartHandshake,
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  PanelRightOpen,
  PanelRightClose,
  Gauge,
  MessageSquareWarning,
  PauseCircle,
  Activity,
  Clock,
  Sparkles,
  Compass,
  LayoutGrid,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';

const DEBRIEF_DONE_STORAGE_KEY = 'speaksharp_debrief_done_v1';

function readDoneDebriefIds(): string[] {
  try {
    const raw = window.localStorage.getItem(DEBRIEF_DONE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function hasCompletedDebrief(attemptId: string): boolean {
  return readDoneDebriefIds().includes(attemptId);
}

function markDebriefCompleted(attemptId: string): void {
  try {
    const current = readDoneDebriefIds();
    if (!current.includes(attemptId)) {
      window.localStorage.setItem(
        DEBRIEF_DONE_STORAGE_KEY,
        JSON.stringify([...current.slice(-40), attemptId])
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

function formatGoalLabelForToast(label: string): string {
  const trimmed = (label || '').trim();
  if (!trimmed) return 'your goal';
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

const VALID_TIMELINE_METRICS: TimelineMetricKey[] = [
  'pace',
  'fillers',
  'pauses',
  'repetition',
  'vocal_variation',
  'duration',
];

function resolveInitialMetric(attempt: SpeechAttempt): TimelineMetricKey {
  const firstWeak = attempt.weakestMetricIds?.[0];
  if (firstWeak && (VALID_TIMELINE_METRICS as string[]).includes(firstWeak)) {
    return firstWeak as TimelineMetricKey;
  }
  return 'fillers';
}

const STATUS_META: Record<
  MetricEvaluation['status'],
  { label: string; dotClass: string; pillClass: string }
> = {
  green: {
    label: STATUS_TOKENS.green.label,
    dotClass: 'bg-[#1F9D6B]',
    pillClass: STATUS_TOKENS.green.badgeClass,
  },
  amber: {
    label: 'Watch',
    dotClass: 'bg-[#E8A317]',
    pillClass: STATUS_TOKENS.amber.badgeClass,
  },
  red: {
    label: 'Needs work',
    dotClass: 'bg-[#E5484D]',
    pillClass: STATUS_TOKENS.red.badgeClass,
  },
};

interface DashboardScreenProps {
  attempt: SpeechAttempt;
  previousAttempt?: SpeechAttempt | null;
  allAttempts?: SpeechAttempt[];
  customFillers?: string[];
  onPracticeAgain: () => void;
  onViewProgress: () => void;
  onExportCsv?: () => void;
  onSaveNextRunGoal?: (goal: NextRunGoal) => void;
  onToggleCustomGoalMet?: (met: boolean) => void;
  onDismissHighlight?: (attemptId: string, wordIndices: number[], spanType: 'filler' | 'repetition') => void;
  onEditWord?: (attemptId: string, wordIndex: number, newText: string) => void;
  onRateCue?: (
    attemptId: string,
    cueIndex: number,
    metricId: string,
    issue: string,
    rating: 'up' | 'down' | null,
    reason?: CueFeedbackReason
  ) => void;
  onShowHiddenCue?: (attemptId: string, metricId: string) => void;
  onUpdateAttempt?: (updated: SpeechAttempt) => void;
  onResolveReplayWordIssue?: (
    attemptId: string,
    payload: {
      threadId: string;
      wordIndices: number[];
      spanType: 'filler' | 'repetition';
      action: 'intentional' | 'disagree';
      reason?: string;
      note: string;
      timestampSeconds: number;
    }
  ) => void;
  onSaveReplayWordReply?: (
    attemptId: string,
    payload: {
      threadId: string;
      metricId: string;
      timestampSeconds: number;
      observation: string;
      userText: string;
      assistantText: string;
    }
  ) => void;
  attemptsCount: number;
  dashboardView?: 'story' | 'full_data';
  onChangeDashboardView?: (view: 'story' | 'full_data') => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  attempt,
  previousAttempt,
  allAttempts,
  customFillers = [],
  onPracticeAgain,
  onViewProgress,
  onExportCsv,
  onSaveNextRunGoal,
  onToggleCustomGoalMet,
  onDismissHighlight,
  onEditWord,
  onRateCue,
  onShowHiddenCue,
  onUpdateAttempt,
  onResolveReplayWordIssue,
  onSaveReplayWordReply,
  attemptsCount,
  dashboardView: controlledDashboardView,
  onChangeDashboardView,
}) => {
  const [activeSelectedWord, setActiveSelectedWord] = useState<string | null>(null);
  const [activeMetric, setActiveMetric] = useState<TimelineMetricKey>(() =>
    resolveInitialMetric(attempt)
  );
  const [seekRequest, setSeekRequest] = useState<{ time: number; nonce: number } | null>(null);
  const [jumpRequest, setJumpRequest] = useState<{
    markerId?: string;
    time: number;
    wordIndices: number[];
    label: string;
    kind: TimelineMetricKey;
    nonce: number;
  } | null>(null);
  const [playRangeRequest, setPlayRangeRequest] = useState<{
    start: number;
    end: number;
    label: string;
    nonce: number;
  } | null>(null);
  const [selectedRange, setSelectedRange] = useState<{ start: number; end: number } | null>(null);
  const [whatIfSim, setWhatIfSim] = useState<WhatIfSimulationResult | null>(null);
  const [internalDashboardView, setInternalDashboardView] = useState<'story' | 'full_data'>('story');
  const dashboardView = controlledDashboardView ?? internalDashboardView;
  const setDashboardView = onChangeDashboardView ?? setInternalDashboardView;
  const [isGuidedDebriefOpen, setIsGuidedDebriefOpen] = useState<boolean>(false);
  const [isGuidedWalkActive, setIsGuidedWalkActive] = useState<boolean>(false);
  const [guidedWalkStep, setGuidedWalkStep] = useState<'moments' | 'goals'>('moments');
  const [guidedWalkIndex, setGuidedWalkIndex] = useState<number>(0);
  const [highlightedMarkerWordIndices, setHighlightedMarkerWordIndices] = useState<number[] | null>(
    null
  );
  const [highlightedMarkerKey, setHighlightedMarkerKey] = useState(0);
  const [isRepeatedDrawerOpen, setIsRepeatedDrawerOpen] = useState(false);

  const [showConfetti, setShowConfetti] = useState(false);
  const [goalToast, setGoalToast] = useState<{
    met: boolean;
    title: string;
    subtitle?: string;
  } | null>(null);

  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const timelineSectionRef = useRef<HTMLDivElement | null>(null);
  const cueJumpIndexRef = useRef<Record<string, number>>({});
  const lastCelebratedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setDashboardView('story');
    setActiveMetric(resolveInitialMetric(attempt));
    setSeekRequest(null);
    setJumpRequest(null);
    setPlayRangeRequest(null);
    setSelectedRange(null);
    setWhatIfSim(null);
    setHighlightedMarkerWordIndices(null);
    setActiveSelectedWord(null);
    setIsRepeatedDrawerOpen(false);
    setIsGuidedWalkActive(false);
    setGuidedWalkStep('moments');
    setGuidedWalkIndex(0);
    cueJumpIndexRef.current = {};
    setIsGuidedDebriefOpen(false);
  }, [attempt.id, attempt.attemptNumber]);

  useEffect(() => {
    if (!isRepeatedDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsRepeatedDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRepeatedDrawerOpen]);

  useEffect(() => {
    if (!attempt.targetGoalForThisRun) {
      setGoalToast(null);
      setShowConfetti(false);
      return;
    }

    const evalResult = evaluateGoalAgainstAttempt(attempt.targetGoalForThisRun, attempt);
    const key = `${attempt.id}:${String(evalResult.met)}`;

    if (evalResult.met === true) {
      const formattedLabel = formatGoalLabelForToast(evalResult.goal.label);
      setGoalToast({
        met: true,
        title: `Goal met: ${formattedLabel}!`,
        subtitle: `Actual: ${evalResult.actualValueDisplay}`,
      });
      if (lastCelebratedKeyRef.current !== key) {
        lastCelebratedKeyRef.current = key;
        setShowConfetti(true);
      }
    } else if (evalResult.met === false) {
      setShowConfetti(false);
      lastCelebratedKeyRef.current = key;
      setGoalToast({
        met: false,
        title: 'Keep going — you are getting closer!',
        subtitle: `You hit ${evalResult.actualValueDisplay}. Every run builds momentum toward ${formatGoalLabelForToast(evalResult.goal.label)}.`,
      });
    } else {
      setGoalToast(null);
      setShowConfetti(false);
      return;
    }

    const dismissTimer = window.setTimeout(() => {
      setGoalToast(null);
    }, 6000);

    return () => {
      window.clearTimeout(dismissTimer);
    };
  }, [attempt]);

  const baseTalkConfig = TALK_TYPE_CONFIGS[attempt.talkTypeId];
  const talkConfig = useMemo(
    () => ({
      ...baseTalkConfig,
      targetFillersPerMin:
        attempt.effectiveTargets?.targetFillersPerMin ?? baseTalkConfig.targetFillersPerMin,
      targetMaxPauseSeconds:
        attempt.effectiveTargets?.targetMaxPauseSeconds ?? baseTalkConfig.targetMaxPauseSeconds,
    }),
    [
      baseTalkConfig,
      attempt.effectiveTargets?.targetFillersPerMin,
      attempt.effectiveTargets?.targetMaxPauseSeconds,
    ]
  );

  const dataQuality = useMemo(
    () => computeDataQuality(attempt, talkConfig),
    [attempt, talkConfig]
  );
  const personalBests = computeMetricPersonalBests(
    attempt,
    allAttempts && allAttempts.length > 0 ? allAttempts : [attempt]
  );

  const flaggedRepeatedWords = useMemo(
    () =>
      getFlaggedRepeatedWords(
        attempt.repeatedWordStats || [],
        attempt.wordCount,
        customFillers
      ),
    [attempt.repeatedWordStats, attempt.wordCount, customFillers]
  );

  const walkMoments = useMemo(
    () => extractTopProblemMoments(attempt, talkConfig, customFillers, 4),
    [attempt, talkConfig, customFillers]
  );

  const walkGoalOptions = useMemo(() => generateNextRunGoalOptions(attempt), [attempt]);

  const currentWalkMoment =
    isGuidedWalkActive && guidedWalkStep === 'moments'
      ? walkMoments[guidedWalkIndex] || null
      : null;

  const metricChips = useMemo(() => {
    const paceChipValue = whatIfSim
      ? `${whatIfSim.simulatedPaceWpm} wpm`
      : `${attempt.metrics.pace.rawNumericValue} wpm`;
    const paceStatus = whatIfSim
      ? whatIfSim.simulatedMetrics.pace.status
      : attempt.metrics.pace.status;
    const paceSimulated = Boolean(
      whatIfSim && whatIfSim.simulatedPaceWpm !== attempt.metrics.pace.rawNumericValue
    );

    const fillersChipValue = whatIfSim
      ? `${whatIfSim.simulatedFillersCount} (${whatIfSim.simulatedFillersPerMinute}/m)`
      : `${attempt.fillersCount} (${attempt.fillersPerMinute}/m)`;
    const fillersStatus = whatIfSim
      ? whatIfSim.simulatedMetrics.fillers.status
      : attempt.metrics.fillers.status;
    const fillersSimulated = Boolean(
      whatIfSim && whatIfSim.simulatedFillersCount !== attempt.fillersCount
    );

    const pausesChipValue = whatIfSim
      ? `${whatIfSim.simulatedLongPausesCount} (${whatIfSim.simulatedLongestPauseSeconds}s)`
      : `${attempt.totalLongPauses} (${attempt.longestPauseSeconds}s)`;
    const pausesStatus = whatIfSim
      ? whatIfSim.simulatedMetrics.pauses.status
      : attempt.metrics.pauses.status;
    const pausesSimulated = Boolean(
      whatIfSim && whatIfSim.simulatedLongestPauseSeconds !== attempt.longestPauseSeconds
    );

    return [
      {
        key: 'pace' as TimelineMetricKey,
        label: 'Pace',
        value: paceChipValue,
        status: paceStatus,
        icon: Gauge,
        isSimulated: paceSimulated,
      },
      {
        key: 'fillers' as TimelineMetricKey,
        label: 'Fillers',
        value: fillersChipValue,
        status: fillersStatus,
        icon: MessageSquareWarning,
        isSimulated: fillersSimulated,
      },
      {
        key: 'pauses' as TimelineMetricKey,
        label: 'Pauses',
        value: pausesChipValue,
        status: pausesStatus,
        icon: PauseCircle,
        isSimulated: pausesSimulated,
      },
      {
        key: 'repetition' as TimelineMetricKey,
        label: 'Repeats',
        value: `${attempt.metrics.repetition.rawNumericValue} words`,
        status: attempt.metrics.repetition.status,
        icon: Repeat,
        isSimulated: false,
      },
      {
        key: 'vocal_variation' as TimelineMetricKey,
        label: 'Vocal variation',
        value:
          attempt.hasEnoughVoicedAudio === false
            ? 'Low audio'
            : attempt.pitchSemitoneStdDev !== undefined
            ? `${attempt.pitchSemitoneStdDev.toFixed(1)} st`
            : attempt.metrics.vocalVariation.valueDisplay,
        status: attempt.metrics.vocalVariation.status,
        icon: Activity,
        isSimulated: false,
      },
      {
        key: 'duration' as TimelineMetricKey,
        label: 'Duration',
        value: attempt.metrics.duration.valueDisplay,
        status: attempt.metrics.duration.status,
        icon: Clock,
        isSimulated: false,
      },
    ];
  }, [attempt, whatIfSim]);

  const overrideMetricEval = useMemo(() => {
    if (!whatIfSim) return undefined;
    if (activeMetric === 'pace') return whatIfSim.simulatedMetrics.pace;
    if (activeMetric === 'fillers') return whatIfSim.simulatedMetrics.fillers;
    if (activeMetric === 'pauses') return whatIfSim.simulatedMetrics.pauses;
    return undefined;
  }, [whatIfSim, activeMetric]);

  const handleWordSelect = (word: string | null) => {
    setActiveSelectedWord(word);
    if (word) {
      setIsRepeatedDrawerOpen(false);
      window.setTimeout(() => {
        transcriptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    }
  };

  const handleSelectTimelineMarker = (payload: {
    time: number;
    wordIndices: number[];
    label: string;
    kind: TimelineMetricKey;
  }) => {
    setHighlightedMarkerWordIndices(payload.wordIndices);
    setHighlightedMarkerKey((prev) => prev + 1);
  };

  const handleTranscriptWordSeek = (timeSeconds: number) => {
    setSeekRequest({ time: timeSeconds, nonce: Date.now() });
    setHighlightedMarkerWordIndices(null);
  };

  const handleCueShowMeWhere = (metricId: string) => {
    const mappedMetric: TimelineMetricKey = (VALID_TIMELINE_METRICS as string[]).includes(metricId)
      ? (metricId as TimelineMetricKey)
      : 'fillers';

    const moments = extractProblemMomentsForMetric(
      attempt,
      talkConfig,
      mappedMetric,
      customFillers
    );
    const currentCursor = cueJumpIndexRef.current[metricId] ?? 0;
    const chosen = moments.length > 0 ? moments[currentCursor % moments.length] : null;
    cueJumpIndexRef.current[metricId] = currentCursor + 1;

    setActiveMetric(mappedMetric);
    setSelectedRange(null);

    if (chosen) {
      setJumpRequest({
        markerId: chosen.id,
        time: chosen.time,
        wordIndices: chosen.wordIndices,
        label: chosen.label,
        kind: mappedMetric,
        nonce: Date.now(),
      });
      setHighlightedMarkerWordIndices(chosen.wordIndices);
      setHighlightedMarkerKey((prev) => prev + 1);
    }

    window.setTimeout(() => {
      timelineSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleCueTryThisGoal = (metricId: string, _tip: CoachingTip) => {
    if (!onSaveNextRunGoal) return;
    const validGoalMetrics: GoalMetricId[] = [
      'duration',
      'pace',
      'fillers',
      'repetition',
      'pauses',
      'vocal_variation',
    ];
    const safeMetricId: GoalMetricId = validGoalMetrics.includes(metricId as GoalMetricId)
      ? (metricId as GoalMetricId)
      : 'fillers';
    const goal = buildGoalForMetric(safeMetricId, attempt, talkConfig);
    onSaveNextRunGoal(goal);
  };

  const handleCompleteOrSkipDebrief = () => {
    markDebriefCompleted(attempt.id);
    setIsGuidedDebriefOpen(false);
  };

  const focusWalkMoment = (index: number) => {
    const moment = walkMoments[index];
    if (!moment) {
      setGuidedWalkStep('goals');
      return;
    }
    setGuidedWalkStep('moments');
    setGuidedWalkIndex(index);
    setActiveMetric(moment.metricId);
    setSelectedRange(null);
    setActiveSelectedWord(null);
    setPlayRangeRequest({
      start: moment.startClip,
      end: moment.endClip,
      label: moment.label,
      nonce: Date.now() + index,
    });
    setHighlightedMarkerWordIndices(moment.wordIndices);
    setHighlightedMarkerKey((prev) => prev + 1);
  };

  const handleStartGuidedWalk = () => {
    markDebriefCompleted(attempt.id);
    setIsGuidedDebriefOpen(false);
    setIsRepeatedDrawerOpen(false);
    setIsGuidedWalkActive(true);
    if (walkMoments.length === 0) {
      setGuidedWalkStep('goals');
      return;
    }
    focusWalkMoment(0);
  };

  const handleNextWalkMoment = () => {
    if (guidedWalkIndex + 1 < walkMoments.length) {
      focusWalkMoment(guidedWalkIndex + 1);
    } else {
      setGuidedWalkStep('goals');
    }
  };

  const handleSkipOrExitGuidedWalk = () => {
    setIsGuidedWalkActive(false);
    setGuidedWalkStep('moments');
    setGuidedWalkIndex(0);
    setHighlightedMarkerWordIndices(null);
  };

  const handleOpenDataView = () => {
    markDebriefCompleted(attempt.id);
    setIsGuidedDebriefOpen(false);
    setIsGuidedWalkActive(false);
    setHighlightedMarkerWordIndices(null);
  };

  const renderImprovementBanner = () => {
    if (!previousAttempt || previousAttempt.id === attempt.id) {
      return null;
    }

    const scoreDelta = attempt.overallScore - previousAttempt.overallScore;
    const prevDurMin = Math.max(0.1, (previousAttempt.metrics.duration.rawNumericValue || previousAttempt.audioDuration || 60) / 60);
    const currDurMin = Math.max(0.1, (attempt.metrics.duration.rawNumericValue || attempt.audioDuration || 60) / 60);

    const prevFillersPerMin = previousAttempt.fillersPerMinute ?? Number(((previousAttempt.fillersCount || 0) / prevDurMin).toFixed(1));
    const currFillersPerMin = attempt.fillersPerMinute ?? Number(((attempt.fillersCount || 0) / currDurMin).toFixed(1));
    const fillerRateDiff = Number((prevFillersPerMin - currFillersPerMin).toFixed(1));
    const fillerPercent = prevFillersPerMin > 0 ? Math.round((fillerRateDiff / prevFillersPerMin) * 100) : 0;

    const prevPausesPerMin = Number(((previousAttempt.totalLongPauses || 0) / prevDurMin).toFixed(1));
    const currPausesPerMin = Number(((attempt.totalLongPauses || 0) / currDurMin).toFixed(1));
    const pauseRateDiff = Number((prevPausesPerMin - currPausesPerMin).toFixed(1));

    const prevFalseStartsPerMin = Number(((previousAttempt.repetitionsCount || 0) / prevDurMin).toFixed(1));
    const currFalseStartsPerMin = Number(((attempt.repetitionsCount || 0) / currDurMin).toFixed(1));
    const falseStartsRateDiff = Number((prevFalseStartsPerMin - currFalseStartsPerMin).toFixed(1));

    return (
      <div className="ds-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-[12px] border flex items-center justify-center ${STATUS_TOKENS.green.badgeClass}`}>
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-display text-[16px] font-bold text-[#F4F4F8]">
                Coach&apos;s Review: Here&apos;s how you&apos;ve improved!
              </h4>
              <p className="text-[14px] text-[#A1A1B5]">
                Compared to Run #{previousAttempt.attemptNumber}
              </p>
            </div>
          </div>

          <span className={`inline-flex items-center gap-1.5 text-[14px] font-bold px-4 py-1.5 rounded-full border tabular-nums ${STATUS_TOKENS.green.badgeClass}`}>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{scoreDelta >= 0 ? `+${scoreDelta} pts score improvement` : `${scoreDelta} pts`}</span>
          </span>
        </div>

        {/* Comparison chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="ds-subcard p-4 text-[14px]">
            <span className="text-[12px] font-semibold text-[#A1A1B5] block">Fillers Rate</span>
            <span className="font-display text-[16px] font-bold text-[#F4F4F8] tabular-nums mt-1 block">
              {prevFillersPerMin}/min → {currFillersPerMin}/min
            </span>
            {fillerPercent > 0 && (
              <span className="block text-[12px] font-bold text-[#34D399] mt-1">
                ↓ {fillerPercent}% rate reduction
              </span>
            )}
          </div>

          <div className="ds-subcard p-4 text-[14px]">
            <span className="text-[12px] font-semibold text-[#A1A1B5] block">Pauses Rate (&gt;1s)</span>
            <span className="font-display text-[16px] font-bold text-[#F4F4F8] tabular-nums mt-1 block">
              {prevPausesPerMin}/min → {currPausesPerMin}/min
            </span>
            {pauseRateDiff > 0 && (
              <span className="block text-[12px] font-bold text-[#34D399] mt-1">
                ↓ {pauseRateDiff}/min fewer pauses
              </span>
            )}
          </div>

          <div className="ds-subcard p-4 text-[14px]">
            <span className="text-[12px] font-semibold text-[#A1A1B5] block">Pace (WPM)</span>
            <span className="font-display text-[16px] font-bold text-[#F4F4F8] tabular-nums mt-1 block">
              {previousAttempt.metrics.pace.rawNumericValue} → {attempt.metrics.pace.rawNumericValue}
            </span>
            <span className="block text-[12px] font-medium text-[#A1A1B5] mt-1">
              Target: {talkConfig.idealPaceRange[0]}–{talkConfig.idealPaceRange[1]}
            </span>
          </div>

          <div className="ds-subcard p-4 text-[14px]">
            <span className="text-[12px] font-semibold text-[#A1A1B5] block">False Starts Rate</span>
            <span className="font-display text-[16px] font-bold text-[#F4F4F8] tabular-nums mt-1 block">
              {prevFalseStartsPerMin}/min → {currFalseStartsPerMin}/min
            </span>
            {falseStartsRateDiff > 0 && (
              <span className="block text-[12px] font-bold text-[#34D399] mt-1">
                ↓ {falseStartsRateDiff}/min fewer false starts
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  if (dashboardView === 'story') {
    return (
      <WrappedStoryView
        attempt={attempt}
        allAttempts={allAttempts}
        talkConfig={talkConfig}
        customFillers={customFillers}
        onSaveNextRunGoal={onSaveNextRunGoal}
        onPracticeAgain={onPracticeAgain}
        onOpenFullData={() => setDashboardView('full_data')}
        onResolveWordIssue={
          onResolveReplayWordIssue
            ? (payload) => onResolveReplayWordIssue(attempt.id, payload)
            : undefined
        }
        onSaveWordReply={
          onSaveReplayWordReply
            ? (payload) => onSaveReplayWordReply(attempt.id, payload)
            : undefined
        }
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
      <ConfettiBurst active={showConfetti} onComplete={() => setShowConfetti(false)} />

      {/* Goal Feedback Toast */}
      {goalToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 right-6 z-50 max-w-sm w-[calc(100vw-3rem)]"
        >
          <div className="ds-card p-4 flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-[12px] border flex items-center justify-center shrink-0 ${
                goalToast.met
                  ? STATUS_TOKENS.green.badgeClass
                  : STATUS_TOKENS.amber.badgeClass
              }`}
            >
              {goalToast.met ? (
                <PartyPopper className="w-5 h-5" />
              ) : (
                <HeartHandshake className="w-5 h-5" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <p className="font-display text-[14px] font-bold leading-snug text-[#F4F4F8]">
                {goalToast.title}
              </p>
              {goalToast.subtitle && (
                <p className="text-[14px] mt-1 leading-relaxed text-[#A1A1B5]">
                  {goalToast.subtitle}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setGoalToast(null)}
              aria-label="Dismiss notification"
              className="p-1.5 rounded-full text-[#A1A1B5] hover:text-[#F4F4F8] hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Top action header */}
      <div className="ds-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-bold uppercase tracking-wider text-[#22D3EE]">
              Run #{attempt.attemptNumber}
            </span>
            <span className="text-[#A1A1B5]">•</span>
            <span className="text-[14px] font-semibold text-[#F4F4F8]">
              {talkConfig.name}
            </span>
            {attempt.participantId && (
              <>
                <span className="text-[#A1A1B5]">•</span>
                <span className="text-[14px] font-semibold text-[#F4F4F8]">
                  ID: {attempt.participantId}
                </span>
              </>
            )}
            {attempt.group && (
              <span className="text-[12px] font-bold px-3 py-0.5 rounded-full bg-[#22D3EE]/15 text-[#22D3EE] border border-cyan-500/30">
                Group {attempt.group} ({attempt.group === 'A' ? 'SpeakSharp' : 'Baseline'})
              </span>
            )}
            {attempt.isDemo && (
              <span className={`text-[12px] font-bold px-3 py-0.5 rounded-full border ${STATUS_TOKENS.amber.badgeClass}`}>
                Demo Session
              </span>
            )}
          </div>
          <h2 className="font-display text-[32px] font-bold text-[#F4F4F8] tracking-tight mt-2">
            Speech Evaluation
          </h2>
          <p className="text-[14px] text-[#A1A1B5] mt-1">
            Interactive timeline &amp; rhythm metrics calculated strictly in code from your rehearsal.
          </p>
        </div>

        {/* Header action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDashboardView('story')}
            className="ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4 text-[#22D3EE]" />
            <span>Your Talk, Wrapped</span>
          </button>

          <button
            type="button"
            onClick={handleStartGuidedWalk}
            className={
              isGuidedWalkActive
                ? 'min-h-[48px] inline-flex items-center gap-2 px-4 rounded-full text-[14px] font-bold border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#22D3EE] whitespace-nowrap shrink-0 cursor-pointer shadow-sm'
                : 'ds-btn-primary gap-2 px-4 text-[14px] whitespace-nowrap shrink-0'
            }
          >
            <Compass className="w-4 h-4" />
            <span>Yes, walk me through it</span>
          </button>

          <button
            type="button"
            onClick={handleOpenDataView}
            aria-pressed={!isGuidedDebriefOpen && !isGuidedWalkActive}
            className={
              !isGuidedDebriefOpen && !isGuidedWalkActive
                ? 'min-h-[48px] inline-flex items-center gap-2 px-4 rounded-full text-[14px] font-bold border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#22D3EE] whitespace-nowrap shrink-0 cursor-pointer shadow-sm'
                : 'ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap shrink-0'
            }
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Data view</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isGuidedDebriefOpen) {
                handleCompleteOrSkipDebrief();
              } else {
                setIsGuidedWalkActive(false);
                setIsGuidedDebriefOpen(true);
              }
            }}
            className={
              isGuidedDebriefOpen
                ? 'min-h-[48px] inline-flex items-center gap-2 px-4 rounded-full text-[14px] font-bold border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#22D3EE] whitespace-nowrap shrink-0 cursor-pointer shadow-sm'
                : 'ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap shrink-0'
            }
          >
            <Sparkles className="w-4 h-4" />
            <span>{isGuidedDebriefOpen ? 'Close Debrief' : 'Guided Debrief'}</span>
          </button>

          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          )}

          {attemptsCount > 1 && (
            <button
              type="button"
              onClick={onViewProgress}
              className="ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap shrink-0"
            >
              <BarChart2 className="w-4 h-4" />
              <span>Session Trends</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPracticeAgain}
            className="ds-btn-primary gap-2 px-5 text-[14px] whitespace-nowrap shrink-0"
          >
            <PlayCircle className="w-4 h-4 text-white" />
            <span>Practise Again</span>
          </button>
        </div>
      </div>

      {/* Goal Check from Previous Run */}
      {attempt.targetGoalForThisRun && (() => {
        const evalResult = evaluateGoalAgainstAttempt(attempt.targetGoalForThisRun, attempt);
        const isMet = evalResult.met === true;
        const isNotMet = evalResult.met === false;
        const statusStyle = isMet
          ? STATUS_TOKENS.green.badgeClass
          : isNotMet
          ? STATUS_TOKENS.red.badgeClass
          : 'bg-[#1E1E28] text-[#F4F4F8] border-white/10';

        return (
          <div className="ds-card p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div
                className={`w-12 h-12 rounded-[16px] border flex items-center justify-center font-bold text-[20px] shrink-0 ${statusStyle}`}
              >
                {isMet ? <CheckCircle2 className="w-6 h-6" /> : isNotMet ? <AlertCircle className="w-6 h-6" /> : <Target className="w-6 h-6" />}
              </div>

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[#A1A1B5]">
                    Goal Check
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[12px] font-bold px-3 py-0.5 rounded-full border ${statusStyle}`}
                  >
                    {isMet ? 'Met' : isNotMet ? 'Not met' : 'Custom goal check'}
                  </span>
                </div>

                <h4 className="font-display text-[16px] font-bold text-[#F4F4F8] mt-1">
                  {evalResult.goal.label}
                </h4>
                <p className="text-[14px] text-[#A1A1B5] mt-1">
                  Actual: <strong className="text-[#F4F4F8] tabular-nums">{evalResult.actualValueDisplay}</strong>
                  {!evalResult.goal.isCustomText || evalResult.goal.metricId !== 'custom'
                    ? ` • Target: ${evalResult.targetDisplay}`
                    : ''}
                </p>
                {isNotMet && (
                  <p className="text-[14px] font-semibold text-[#FB7185] mt-2">
                    Keep going! You&apos;re building consistency—focus on this target in your next rehearsal.
                  </p>
                )}
              </div>
            </div>

            {evalResult.goal.metricId === 'custom' && onToggleCustomGoalMet && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleCustomGoalMet(true)}
                  className={`min-h-[48px] inline-flex items-center gap-1.5 px-4 rounded-full text-[14px] font-bold border transition-colors cursor-pointer ${
                    isMet
                      ? STATUS_TOKENS.green.badgeClass
                      : 'ds-btn-secondary'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>Met</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleCustomGoalMet(false)}
                  className={`min-h-[48px] inline-flex items-center gap-1.5 px-4 rounded-full text-[14px] font-bold border transition-colors cursor-pointer ${
                    isNotMet
                      ? STATUS_TOKENS.red.badgeClass
                      : 'ds-btn-secondary'
                  }`}
                >
                  <X className="w-4 h-4" />
                  <span>Not met</span>
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* Coach Improvement Review Banner */}
      {renderImprovementBanner()}

      {/* Data Quality Banner when Low or Medium */}
      {(dataQuality.level === 'Low' || dataQuality.level === 'Medium') && (
        <div
          role="status"
          className={`rounded-[16px] p-6 border flex items-start gap-4 ${
            dataQuality.level === 'Low'
              ? STATUS_TOKENS.red.panelClass
              : STATUS_TOKENS.amber.panelClass
          }`}
        >
          <div
            className={`w-10 h-10 rounded-[12px] border flex items-center justify-center shrink-0 ${
              dataQuality.level === 'Low'
                ? STATUS_TOKENS.red.badgeClass
                : STATUS_TOKENS.amber.badgeClass
            }`}
          >
            {dataQuality.level === 'Low' ? (
              <AlertCircle className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-[16px] font-bold text-[#F4F4F8]">
                {dataQuality.level} Data Quality
              </h4>
              <span
                className={`text-[12px] font-bold px-3 py-0.5 rounded-full border ${
                  dataQuality.level === 'Low'
                    ? STATUS_TOKENS.red.badgeClass
                    : STATUS_TOKENS.amber.badgeClass
                }`}
              >
                {dataQuality.shortTag}
              </span>
            </div>
            <p className="text-[14px] text-[#F4F4F8] leading-relaxed">
              {dataQuality.reason}
            </p>
            {dataQuality.recommendation && (
              <p className="text-[14px] font-semibold text-[#22D3EE] leading-relaxed">
                What to do: {dataQuality.recommendation}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Guided Debrief Mode */}
      {isGuidedDebriefOpen ? (
        <GuidedDebrief
          attempt={attempt}
          talkConfig={talkConfig}
          customFillers={customFillers}
          onSaveNextRunGoal={onSaveNextRunGoal}
          onStartGuidedWalk={handleStartGuidedWalk}
          onCompleteOrSkip={handleCompleteOrSkipDebrief}
        />
      ) : (
        <div className="space-y-6">
          {/* Guided Walk Sticky Coach Bar */}
          {isGuidedWalkActive && (
            <div
              role="region"
              aria-label="Guided walk coach bar"
              className="sticky top-20 z-30 ds-card p-5"
            >
              {guidedWalkStep === 'moments' && currentWalkMoment ? (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-[#22D3EE]">
                        <Compass className="w-4 h-4 shrink-0 text-[#22D3EE]" />
                        <span>
                          Moment {guidedWalkIndex + 1} of {walkMoments.length}
                        </span>
                      </span>
                      <span className="text-[14px] font-mono font-bold text-[#F4F4F8] tabular-nums">
                        {formatTime(currentWalkMoment.startClip)}–{formatTime(currentWalkMoment.endClip)}
                      </span>
                      <span className="text-[12px] font-bold px-3 py-0.5 rounded-full bg-[#22D3EE]/15 border border-cyan-500/30 text-[#22D3EE]">
                        {currentWalkMoment.label}
                      </span>
                    </div>

                    <p className="text-[16px] font-semibold text-[#F4F4F8] leading-snug">
                      {currentWalkMoment.caption}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => focusWalkMoment(guidedWalkIndex)}
                      className="ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Replay 5s</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleNextWalkMoment}
                      className="ds-btn-primary gap-2 px-5 text-[14px] whitespace-nowrap shrink-0"
                    >
                      <span>Next moment</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleSkipOrExitGuidedWalk}
                      className="ds-btn-secondary px-4 text-[14px] whitespace-nowrap shrink-0"
                    >
                      <span>Skip</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <span className="text-[12px] font-bold uppercase tracking-wider text-[#34D399]">
                        Walk complete · Pick your focus for Run #{attempt.attemptNumber + 1}
                      </span>
                      <h3 className="font-display text-[20px] font-bold text-[#F4F4F8] mt-1">
                        Choose one next goal
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {walkMoments.length > 0 && (
                        <button
                          type="button"
                          onClick={() => focusWalkMoment(0)}
                          className="ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Review moments</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleSkipOrExitGuidedWalk}
                        className="ds-btn-primary gap-2 px-5 text-[14px] whitespace-nowrap"
                      >
                        <LayoutGrid className="w-4 h-4" />
                        <span>Done · Data view</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {walkGoalOptions.map((opt, idx) => {
                      const isSelected = Boolean(
                        attempt.nextRunGoal &&
                          (attempt.nextRunGoal.id === opt.id ||
                            attempt.nextRunGoal.metricId === opt.metricId)
                      );
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onSaveNextRunGoal?.(opt)}
                          className={`text-left rounded-[16px] p-4 transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                            isSelected
                              ? 'bg-[#6366F1]/15 border-2 border-[#6366F1] text-[#F4F4F8] shadow-sm'
                              : 'bg-[#1E1E28] text-[#F4F4F8] border border-white/10 hover:bg-[#252535]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[12px] font-bold uppercase tracking-wider ${isSelected ? 'text-[#22D3EE]' : 'text-[#A1A1B5]'}`}>
                              Option {idx + 1}
                            </span>
                            {isSelected && (
                              <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#22D3EE]">
                                <Check className="w-4 h-4" />
                                Selected
                              </span>
                            )}
                          </div>
                          <div className="font-display text-[16px] font-bold flex items-center gap-2">
                            <Target className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#22D3EE]' : 'text-[#6366F1]'}`} />
                            <span>{opt.label}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Main Timeline-Centric 12-Column Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left/Center Main Timeline & Transcript Workspace */}
            <div className="lg:col-span-8 min-w-0 space-y-6">
            {/* Row of 6 Clickable Metric Chips */}
            <div
              role="tablist"
              aria-label="Select timeline metric view"
              className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2"
            >
              {metricChips.map((chip) => {
                const isSelected = activeMetric === chip.key;
                const statusMeta = STATUS_META[chip.status];
                const IconComponent = chip.icon;
                const StatusIcon =
                  chip.status === 'green'
                    ? CheckCircle2
                    : chip.status === 'amber'
                    ? AlertTriangle
                    : AlertCircle;

                return (
                  <button
                    key={chip.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveMetric(chip.key)}
                    className={`text-left rounded-[16px] p-3 transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                      isSelected
                        ? 'bg-[#6366F1]/15 border-2 border-[#6366F1] text-[#F4F4F8] shadow-sm'
                        : 'bg-[#15151C] text-[#F4F4F8] border border-white/10 hover:bg-[#1E1E28]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12px] font-bold text-[#F4F4F8] flex items-center gap-1.5 truncate">
                        <IconComponent className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-[#22D3EE]' : 'text-[#A1A1B5]'}`} />
                        <span className="truncate">{chip.label}</span>
                      </span>
                    </div>

                    <div className="font-display text-[16px] font-bold text-[#F4F4F8] tabular-nums truncate">
                      {chip.value}
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.pillClass}`}
                      >
                        <StatusIcon className="w-3 h-3 shrink-0" />
                        <span>{statusMeta.label}</span>
                      </span>
                      {chip.isSimulated ? (
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#34D399]">
                          What-if
                        </span>
                      ) : (
                        isSelected && (
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#22D3EE]">
                            Active
                          </span>
                        )
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Central Large Interactive Timeline + Floating Section Panel */}
            <div ref={timelineSectionRef} className="space-y-4">
              <WaveformViewer
                attempt={attempt}
                talkConfig={talkConfig}
                activeMetric={activeMetric}
                customFillers={customFillers}
                seekRequest={seekRequest}
                jumpRequest={jumpRequest}
                playRangeRequest={playRangeRequest}
                selectedRange={selectedRange}
                onRangeSelect={setSelectedRange}
                onClearRange={() => setSelectedRange(null)}
                onSelectMarker={handleSelectTimelineMarker}
                onOpenRepeatedDrawer={() => setIsRepeatedDrawerOpen(true)}
                personalBest={personalBests[activeMetric]}
                overrideMetricEval={overrideMetricEval}
              />

              {selectedRange && (
                <TimelineSectionPanel
                  attempt={attempt}
                  allAttempts={allAttempts}
                  talkConfig={talkConfig}
                  customFillers={customFillers}
                  selectedRange={selectedRange}
                  onClose={() => setSelectedRange(null)}
                  onPlayRange={(start, end, label) =>
                    setPlayRangeRequest({ start, end, label, nonce: Date.now() })
                  }
                />
              )}
            </div>

            {/* What if? Score & Metric Simulator */}
            <WhatIfSimulatorPanel
              attempt={attempt}
              talkConfig={talkConfig}
              onSimulationChange={setWhatIfSim}
            />

            {/* Collapsible Drawer Trigger Bar for Repeated Words Inspector */}
            <div className="ds-card px-6 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-[12px] bg-[#22D3EE]/15 border border-cyan-500/30 text-[#22D3EE] flex items-center justify-center shrink-0">
                  <Repeat className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-[16px] font-bold text-[#F4F4F8]">
                      Repeated Words Inspector
                    </span>
                    <span className="text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#1E1E28] border border-white/10 text-[#F4F4F8] tabular-nums">
                      {flaggedRepeatedWords.length} flagged
                    </span>
                    {activeSelectedWord && (
                      <span className="text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#22D3EE]/15 border border-cyan-500/30 text-[#22D3EE]">
                        Highlighting &ldquo;{activeSelectedWord}&rdquo;
                      </span>
                    )}
                  </div>
                  <p className="text-[14px] text-[#A1A1B5] truncate mt-0.5">
                    {flaggedRepeatedWords.length > 0
                      ? `Top repeats: ${flaggedRepeatedWords
                          .slice(0, 3)
                          .map((w) => `${w.word} (${w.count}x)`)
                          .join(', ')}`
                      : 'No over-repeated words or crutch words detected in this run.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-expanded={isRepeatedDrawerOpen}
                onClick={() => setIsRepeatedDrawerOpen((prev) => !prev)}
                className="ds-btn-secondary gap-2 px-4 text-[14px] shrink-0"
              >
                {isRepeatedDrawerOpen ? (
                  <PanelRightClose className="w-4 h-4" />
                ) : (
                  <PanelRightOpen className="w-4 h-4" />
                )}
                <span>{isRepeatedDrawerOpen ? 'Close Drawer' : 'Open Inspector Drawer'}</span>
              </button>
            </div>

            {/* Highlighted Verbatim Transcript */}
            <div ref={transcriptRef}>
              <TranscriptViewer
                transcript={attempt.transcript}
                highlightSpans={attempt.highlightSpans}
                fillersCount={attempt.fillersCount}
                repetitionsCount={attempt.repetitionsCount}
                correctionCount={attempt.correctionCount ?? 0}
                activeSelectedWord={activeSelectedWord}
                onClearSelectedWord={() => setActiveSelectedWord(null)}
                repeatedWordStats={flaggedRepeatedWords}
                attempt={attempt}
                talkConfig={talkConfig}
                customFillers={customFillers}
                highlightedMarkerWordIndices={highlightedMarkerWordIndices}
                highlightedMarkerKey={highlightedMarkerKey}
                onWordSeek={handleTranscriptWordSeek}
                onDismissHighlight={
                  onDismissHighlight
                    ? (wordIndices, spanType) => onDismissHighlight(attempt.id, wordIndices, spanType)
                    : undefined
                }
                onEditWord={
                  onEditWord
                    ? (wordIndex, newText) => onEditWord(attempt.id, wordIndex, newText)
                    : undefined
                }
              />
            </div>

            {/* Script Comparison */}
            {attempt.scriptText && attempt.scriptText.trim().length > 0 && (
              <ScriptComparisonCard
                scriptText={attempt.scriptText}
                transcript={attempt.transcript}
              />
            )}

            {/* Your Filler Profile */}
            <FillerProfileCard
              attempts={allAttempts && allAttempts.length > 0 ? allAttempts : [attempt]}
              currentAttempt={attempt}
              previousAttempt={previousAttempt}
            />
          </div>

          {/* Right Side Panel: Score Ring + Coach Cues + Next Run Goal */}
          <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-20">
            {/* Overall Score Card */}
            <div className="ds-card p-6 flex flex-col items-center justify-center">
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-4 w-full">
                <ScoreRing
                  key={attempt.id}
                  score={whatIfSim ? whatIfSim.simulatedScore : attempt.overallScore}
                  size={134}
                />

                <div className="flex flex-col items-center sm:items-start text-center sm:text-left min-w-[110px]">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[#4A463F]">
                    Data quality
                  </span>
                  <span
                    className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-bold border ${
                      dataQuality.level === 'High'
                        ? STATUS_TOKENS.green.badgeClass
                        : dataQuality.level === 'Medium'
                        ? STATUS_TOKENS.amber.badgeClass
                        : STATUS_TOKENS.red.badgeClass
                    }`}
                  >
                    {dataQuality.level === 'High' ? (
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                    ) : dataQuality.level === 'Medium' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{dataQuality.level}</span>
                  </span>
                  <span className="mt-2 text-[14px] font-medium text-[#4A463F]">
                    {dataQuality.shortTag}
                  </span>

                  {whatIfSim && (
                    <span className="mt-2 inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-[12px] font-bold bg-[#22D3EE]/15 border border-cyan-500/30 text-[#22D3EE] tabular-nums">
                      What-if: {whatIfSim.baselineScore} to {whatIfSim.simulatedScore}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-white/10 w-full text-center">
                <p className="text-[14px] text-[#A1A1B5]">
                  {whatIfSim
                    ? 'Showing simulated score from your What-if sliders.'
                    : `Computed in code based on proximity to ${talkConfig.name} targets.`}
                </p>
              </div>
            </div>

            {/* Coach Cues (stacked cleanly in Side Panel) */}
            <TopThingsToFix
              tips={attempt.topCoachingTips}
              attempt={attempt}
              layout="stack"
              onPracticeAgain={onPracticeAgain}
              onShowMeWhere={handleCueShowMeWhere}
              onTryThisGoal={onSaveNextRunGoal ? handleCueTryThisGoal : undefined}
              onRateCue={
                onRateCue
                  ? (cueIndex, metricId, issue, rating, reason) =>
                      onRateCue(attempt.id, cueIndex, metricId, issue, rating, reason)
                  : undefined
              }
              onShowHiddenCue={
                onShowHiddenCue
                  ? (metricId) => onShowHiddenCue(attempt.id, metricId)
                  : undefined
              }
            />

            {/* Choose 1 Goal for Next Run */}
            {onSaveNextRunGoal && (
              <NextRunGoalSelector
                attempt={attempt}
                savedGoal={attempt.nextRunGoal}
                onSaveGoal={onSaveNextRunGoal}
              />
            )}
          </aside>
        </div>
        </div>
      )}

      {/* Collapsible Slide-Over Drawer for Repeated Words Inspector */}
      {isRepeatedDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Repeated Words Inspector Drawer"
        >
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setIsRepeatedDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-[#0A0A0F] border-l border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
              <span className="font-display text-[16px] font-bold uppercase tracking-wider text-[#F4F4F8]">
                Repeated Words Inspector
              </span>
              <button
                type="button"
                onClick={() => setIsRepeatedDrawerOpen(false)}
                className="ds-btn-secondary gap-1.5 px-4 text-[14px]"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>

            <RepeatedWordsInspector
              repeatedWords={flaggedRepeatedWords}
              activeSelectedWord={activeSelectedWord}
              onSelectWord={handleWordSelect}
              totalWordCount={attempt.wordCount}
              customFillers={customFillers}
            />
          </div>
        </div>
      )}

      {/* Bottom Practise Again Bar */}
      <div className="ds-card p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h4 className="font-display text-[20px] font-bold text-[#F4F4F8]">
            Ready for your next run?
          </h4>
          <p className="text-[14px] text-[#A1A1B5] mt-1">
            Focus on your top 2 priorities and watch your metrics climb.
          </p>
        </div>

        <button
          type="button"
          onClick={onPracticeAgain}
          className="ds-btn-primary w-full sm:w-auto px-6 gap-2 text-[16px]"
        >
          <PlayCircle className="w-4 h-4 text-white" />
          <span>Practise Again</span>
        </button>
      </div>

      {/* Dashboard Footer */}
      <div className="ds-subcard px-6 py-4 text-center text-[14px] text-[#4A463F]">
        Transcription accuracy can be lower for some accents. You can correct any word.
      </div>
    </div>
  );
};
