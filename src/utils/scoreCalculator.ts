import { TALK_TYPE_CONFIGS, TalkTypeConfig, formatTime } from '../config/talkTypes';
import {
  MetricEvaluation,
  CoachingTip,
  SpeechAttempt,
  NextRunGoal,
  GoalEvaluationResult,
  GoalMetricId,
  TargetMode,
  PersonalBestInfo,
  TranscriptWord,
  DataQualityEvaluation,
} from '../types/speech';
import { AudioAnalysisResult } from './audioAnalysis';
import {
  TextAnalysisResult,
  analyzeTranscriptWords,
  buildWordsFromTranscript,
} from './textAnalysis';

export interface ScoreCalculationResult {
  metrics: SpeechAttempt['metrics'];
  overallScore: number;
  weakestMetricIds: [string, string];
  defaultCoachingTips: CoachingTip[];
  hiddenCueTypes: string[];
  fallbackCueTypes: string[];
}

/**
 * Counts 👎 ratings per cue type (metricId) across runs, ignoring ratings
 * recorded before the user clicked "Show again" for that cue type.
 * Returns cue types marked 👎 at least twice.
 */
export function computeSuppressedCueTypes(
  attempts: SpeechAttempt[],
  unhiddenAtMap: Record<string, number> = {}
): string[] {
  if (!attempts || attempts.length === 0) return [];

  const downCounts: Record<string, number> = {};
  for (const att of attempts) {
    if (!att.cueFeedback || att.cueFeedback.length === 0) continue;
    const seenInRun = new Set<string>();
    for (const fb of att.cueFeedback) {
      if (fb.rating !== 'down' || !fb.metricId) continue;
      if (seenInRun.has(fb.metricId)) continue;
      const resetAt = unhiddenAtMap[fb.metricId] ?? 0;
      if ((fb.updatedAt || att.timestamp || 0) <= resetAt) continue;
      seenInRun.add(fb.metricId);
      downCounts[fb.metricId] = (downCounts[fb.metricId] ?? 0) + 1;
    }
  }

  return Object.entries(downCounts)
    .filter(([, count]) => count >= 2)
    .map(([metricId]) => metricId);
}

/**
 * Selects up to 2 Coach Cues from ranked metrics while skipping suppressed cue types
 * unless no other non-suppressed cue is available.
 */
export function selectCoachingCues(
  allMetrics: MetricEvaluation[],
  config: TalkTypeConfig,
  suppressedCueTypes: string[] = [],
  existingTips: CoachingTip[] = []
): {
  weakestMetricIds: [string, string];
  coachingTips: CoachingTip[];
  hiddenCueTypes: string[];
  fallbackCueTypes: string[];
} {
  const ranked = [...allMetrics].sort((a, b) => {
    if (b.deviationPercent !== a.deviationPercent) {
      return b.deviationPercent - a.deviationPercent;
    }
    return a.score - b.score;
  });

  const suppressedSet = new Set(suppressedCueTypes);
  const selected: MetricEvaluation[] = [];
  const skippedSuppressed: MetricEvaluation[] = [];

  for (const metric of ranked) {
    if (selected.length >= 2) break;
    if (suppressedSet.has(metric.id)) {
      skippedSuppressed.push(metric);
    } else {
      selected.push(metric);
    }
  }

  const fallbackCueTypes: string[] = [];
  const remainingSuppressed = [...skippedSuppressed];

  while (selected.length < 2 && remainingSuppressed.length > 0) {
    const fallback = remainingSuppressed.shift()!;
    selected.push(fallback);
    fallbackCueTypes.push(fallback.id);
  }

  const hiddenCueTypes = remainingSuppressed.map((m) => m.id);
  const existingByMetric = new Map<string, CoachingTip>(
    existingTips.filter((t) => t.metricId).map((t) => [t.metricId, t])
  );

  const coachingTips = selected.map(
    (m) => existingByMetric.get(m.id) ?? generateDeterministicTip(m, config)
  );

  const weakestMetricIds: [string, string] = [
    selected[0]?.id ?? ranked[0].id,
    selected[1]?.id ?? ranked[1].id,
  ];

  return {
    weakestMetricIds,
    coachingTips,
    hiddenCueTypes,
    fallbackCueTypes,
  };
}

/**
 * Resolves the active TalkTypeConfig for Standard or Adaptive target mode.
 * In Adaptive mode, fillers and pauses targets become 80% of the user's best of the last 3 runs,
 * never looser (higher) than the standard target.
 */
export function resolveEffectiveTalkConfig(
  baseConfig: TalkTypeConfig,
  targetMode: TargetMode,
  pastAttempts: SpeechAttempt[]
): TalkTypeConfig {
  if (targetMode !== 'adaptive' || !pastAttempts || pastAttempts.length === 0) {
    return baseConfig;
  }

  const recentRuns = pastAttempts.slice(-3);
  const bestFillersPerMin = Math.min(...recentRuns.map((a) => a.fillersPerMinute));
  const bestMaxPause = Math.min(...recentRuns.map((a) => a.longestPauseSeconds));

  const adaptiveFillersPerMin = Number(
    Math.min(baseConfig.targetFillersPerMin, Math.max(0, bestFillersPerMin * 0.8)).toFixed(1)
  );
  const adaptiveMaxPause = Number(
    Math.min(baseConfig.targetMaxPauseSeconds, Math.max(0, bestMaxPause * 0.8)).toFixed(1)
  );

  return {
    ...baseConfig,
    targetFillersPerMin: adaptiveFillersPerMin,
    targetMaxPauseSeconds: adaptiveMaxPause,
  };
}

export function computeSpeechScores(
  config: TalkTypeConfig,
  audio: AudioAnalysisResult,
  text: TextAnalysisResult,
  suppressedCueTypes: string[] = []
): ScoreCalculationResult {
  // 1. DURATION METRIC
  const actualDuration = text.durationSeconds > 0 ? text.durationSeconds : audio.durationSeconds;
  const targetDuration = config.targetDurationSeconds;
  const [minDur, maxDur] = config.durationRange;

  let durationScore = 100;
  let durationStatus: MetricEvaluation['status'] = 'green';
  let durationDeviation = 0;
  let durationFeedback = 'Spot on time';

  if (actualDuration >= minDur && actualDuration <= maxDur) {
    durationScore = 95 + Math.round(5 * (1 - Math.abs(actualDuration - targetDuration) / (maxDur - minDur || 1)));
    durationStatus = 'green';
    durationDeviation = 0;
    durationFeedback = 'Well-timed delivery';
  } else if (actualDuration < minDur) {
    const diff = minDur - actualDuration;
    durationDeviation = (diff / targetDuration) * 100;
    durationScore = Math.max(30, Math.round(90 - durationDeviation * 1.8));
    durationStatus = durationScore >= 70 ? 'amber' : 'red';
    durationFeedback = `Under time target by ${Math.round(diff)}s`;
  } else {
    const diff = actualDuration - maxDur;
    durationDeviation = (diff / targetDuration) * 100;
    durationScore = Math.max(30, Math.round(90 - durationDeviation * 1.8));
    durationStatus = durationScore >= 70 ? 'amber' : 'red';
    durationFeedback = `Over time target by ${Math.round(diff)}s`;
  }

  const durationMetric: MetricEvaluation = {
    id: 'duration',
    name: 'Duration',
    valueDisplay: formatTime(actualDuration),
    rawNumericValue: actualDuration,
    targetDisplay: `${formatTime(targetDuration)} (${formatTime(minDur)} – ${formatTime(maxDur)})`,
    status: durationStatus,
    score: durationScore,
    deviationPercent: durationDeviation,
    feedbackLabel: durationFeedback,
    shortSummary: `${formatTime(actualDuration)} vs target ${formatTime(targetDuration)}`,
    details: `Your speech ran for ${formatTime(actualDuration)}. Target window is ${formatTime(minDur)} to ${formatTime(maxDur)}.`,
  };

  // 2. PACE METRIC (Words Per Minute)
  const actualPace = text.wordsPerMinute;
  const [minPace, maxPace] = config.idealPaceRange;
  const paceMidpoint = (minPace + maxPace) / 2;

  let paceScore = 100;
  let paceStatus: MetricEvaluation['status'] = 'green';
  let paceDeviation = 0;
  let paceFeedback = 'Ideal tempo';

  if (actualPace >= minPace && actualPace <= maxPace) {
    paceScore = 95;
    paceStatus = 'green';
    paceDeviation = 0;
    paceFeedback = 'Comfortable, natural pace';
  } else if (actualPace < minPace) {
    const diff = minPace - actualPace;
    paceDeviation = (diff / paceMidpoint) * 100;
    paceScore = Math.max(25, Math.round(90 - paceDeviation * 2));
    paceStatus = paceScore >= 70 ? 'amber' : 'red';
    paceFeedback = diff > 25 ? 'Noticeably slow' : 'Slightly slow';
  } else {
    const diff = actualPace - maxPace;
    paceDeviation = (diff / paceMidpoint) * 100;
    paceScore = Math.max(25, Math.round(90 - paceDeviation * 1.9));
    paceStatus = paceScore >= 70 ? 'amber' : 'red';
    paceFeedback = diff > 25 ? 'Rushing through points' : 'Slightly fast';
  }

  const paceMetric: MetricEvaluation = {
    id: 'pace',
    name: 'Pace',
    valueDisplay: `${actualPace} wpm`,
    rawNumericValue: actualPace,
    targetDisplay: `${minPace} – ${maxPace} wpm`,
    status: paceStatus,
    score: paceScore,
    deviationPercent: paceDeviation,
    feedbackLabel: paceFeedback,
    shortSummary: `${actualPace} words/min (ideal: ${minPace}–${maxPace})`,
    details: `You spoke at ${actualPace} words per minute. Target range is ${minPace}–${maxPace} WPM for clear comprehension.`,
  };

  // 3. FILLER WORDS METRIC
  const fillersCount = text.fillersCount;
  const fillersPerMin = text.fillersPerMinute;
  const targetFillersPerMin = config.targetFillersPerMin;

  let fillerScore = 100;
  let fillerStatus: MetricEvaluation['status'] = 'green';
  let fillerDeviation = 0;
  let fillerFeedback = 'Crisp & filler-free';

  const eliteFillerThreshold = Math.min(1.0, targetFillersPerMin * 0.5);
  const safeFillerDenom = Math.max(0.2, targetFillersPerMin);

  if (fillersPerMin <= eliteFillerThreshold) {
    fillerScore = 98;
    fillerStatus = 'green';
    fillerDeviation = 0;
    fillerFeedback = 'Excellent clarity';
  } else if (fillersPerMin <= targetFillersPerMin) {
    fillerScore = 85;
    fillerStatus = 'green';
    fillerDeviation = 5;
    fillerFeedback = 'Acceptable filler count';
  } else if (fillersPerMin <= targetFillersPerMin * 1.9) {
    fillerDeviation = ((fillersPerMin - targetFillersPerMin) / safeFillerDenom) * 80;
    fillerScore = Math.max(62, Math.round(82 - fillerDeviation * 0.4));
    fillerStatus = 'amber';
    fillerFeedback = 'Noticeable fillers';
  } else {
    fillerDeviation = ((fillersPerMin - targetFillersPerMin) / safeFillerDenom) * 100;
    fillerScore = Math.max(25, Math.round(65 - fillerDeviation * 0.35));
    fillerStatus = 'red';
    fillerFeedback = 'High filler concentration';
  }

  const fillerMetric: MetricEvaluation = {
    id: 'fillers',
    name: 'Filler words',
    valueDisplay: `${fillersCount} (${fillersPerMin}/min)`,
    rawNumericValue: fillersCount,
    targetDisplay: `< ${targetFillersPerMin} / min`,
    status: fillerStatus,
    score: fillerScore,
    deviationPercent: fillerDeviation,
    feedbackLabel: fillerFeedback,
    shortSummary: `${fillersCount} fillers detected (${fillersPerMin}/min)`,
    details: `${fillersCount} filler words detected (${fillersPerMin} per minute). Common: ${
      text.fillerList.map((f) => `"${f.word}" (${f.count})`).slice(0, 3).join(', ') || 'none'
    }.`,
  };

  // 4. REPEATED WORDS METRIC (uses ONLY the flagged repeated words list)
  const flaggedWords = text.repeatedWordStats || [];
  const flaggedCount = flaggedWords.length;
  const repeatsCount = text.repetitionsCount;

  let repeatScore = 100;
  let repeatStatus: MetricEvaluation['status'] = 'green';
  let repeatDeviation = 0;
  let repeatFeedback = 'Varied vocabulary, no flagged repeats';

  if (flaggedCount === 0) {
    repeatScore = 100;
    repeatStatus = 'green';
    repeatDeviation = 0;
    repeatFeedback = 'Varied vocabulary, no flagged repeats';
  } else if (flaggedCount === 1) {
    repeatScore = 88;
    repeatStatus = 'green';
    repeatDeviation = 8;
    repeatFeedback = '1 flagged repeated word';
  } else if (flaggedCount <= 3) {
    repeatScore = Math.max(66, 78 - flaggedCount * 4);
    repeatStatus = 'amber';
    repeatDeviation = 24 + flaggedCount * 6;
    repeatFeedback = `${flaggedCount} flagged repeated words`;
  } else {
    repeatScore = Math.max(30, 68 - (flaggedCount - 3) * 10);
    repeatStatus = 'red';
    repeatDeviation = 45 + flaggedCount * 10;
    repeatFeedback = `${flaggedCount} flagged repeated words`;
  }

  const topWordsList = flaggedWords
    .slice(0, 3)
    .map((w) => `"${w.word}" (${w.count}x)`)
    .join(', ');

  const repeatMetric: MetricEvaluation = {
    id: 'repetition',
    name: 'Repeated words',
    valueDisplay: `${flaggedCount} ${flaggedCount === 1 ? 'word' : 'words'}`,
    rawNumericValue: flaggedCount,
    targetDisplay: '0 – 1 words',
    status: repeatStatus,
    score: repeatScore,
    deviationPercent: repeatDeviation,
    feedbackLabel: repeatFeedback,
    shortSummary: topWordsList
      ? `Flagged: ${topWordsList}`
      : 'Clean phrasing with no flagged repeated words',
    details:
      flaggedCount === 0
        ? `No vocabulary or crutch words exceeded the repetition thresholds.${
            repeatsCount > 0 ? ` (${repeatsCount} immediate false starts also noted in transcript.)` : ''
          }`
        : `Flagged ${flaggedCount} overused ${
            flaggedCount === 1 ? 'word' : 'words'
          } (${topWordsList}). Click "Inspect repeated words" to review occurrences.${
            repeatsCount > 0 ? ` Plus ${repeatsCount} immediate false starts.` : ''
          }`,
  };

  // 5. PAUSES METRIC
  const longestPause = text.longestPauseSeconds;
  const longPausesCount = text.totalLongPauses;
  const maxAllowedPause = config.targetMaxPauseSeconds;

  let pauseScore = 95;
  let pauseStatus: MetricEvaluation['status'] = 'green';
  let pauseDeviation = 0;
  let pauseFeedback = 'Natural pause cadence';

  const safePauseDenom = Math.max(0.5, maxAllowedPause);

  if (longestPause <= maxAllowedPause) {
    pauseScore = 95;
    pauseStatus = 'green';
    pauseDeviation = 0;
    pauseFeedback = 'Good pacing breaks';
  } else if (longestPause <= maxAllowedPause + 1.2) {
    pauseDeviation = ((longestPause - maxAllowedPause) / safePauseDenom) * 60;
    pauseScore = Math.max(65, Math.round(85 - pauseDeviation * 0.4));
    pauseStatus = 'amber';
    pauseFeedback = `Longest pause: ${longestPause}s`;
  } else {
    pauseDeviation = ((longestPause - maxAllowedPause) / safePauseDenom) * 100;
    pauseScore = Math.max(25, Math.round(65 - pauseDeviation * 0.35));
    pauseStatus = 'red';
    pauseFeedback = `Awkward silence: ${longestPause}s`;
  }

  const pauseMetric: MetricEvaluation = {
    id: 'pauses',
    name: 'Pauses (>1s)',
    valueDisplay: `${longPausesCount} (max ${longestPause}s)`,
    rawNumericValue: longPausesCount,
    targetDisplay: `Max < ${maxAllowedPause}s`,
    status: pauseStatus,
    score: pauseScore,
    deviationPercent: pauseDeviation,
    feedbackLabel: pauseFeedback,
    shortSummary: `${longPausesCount} pauses over 1s (longest: ${longestPause}s)`,
    details: `Identified ${longPausesCount} pauses lasting longer than 1 second. Longest pause was ${longestPause}s (target < ${maxAllowedPause}s).`,
  };

  // 6. VOCAL VARIATION METRIC (pitch-based semitone spread)
  const hasEnoughVoicedAudio =
    audio.hasEnoughVoicedAudio ??
    (audio.voicedFrameCount === undefined || audio.voicedFrameCount >= 50);

  let vocalMetric: MetricEvaluation;
  const vocalScore = hasEnoughVoicedAudio ? audio.vocalDynamicScore : 0;

  if (!hasEnoughVoicedAudio) {
    vocalMetric = {
      id: 'vocal_variation',
      name: 'Vocal variation',
      valueDisplay: 'Not enough voiced audio to measure',
      rawNumericValue: 0,
      targetDisplay: '≥ 3.5 semitones (Score 75+)',
      status: 'amber',
      score: 0,
      deviationPercent: 0,
      feedbackLabel: 'Fewer than 50 voiced frames detected',
      shortSummary: 'Not enough voiced audio to measure (< 50 voiced frames)',
      details:
        'Fewer than 50 voiced 40ms frames (70–400 Hz) were detected. Speak a bit longer in a quiet setting to measure semitone pitch spread.',
    };
  } else {
    const semitoneSpread = Number((audio.pitchSemitoneStdDev ?? 0).toFixed(1));
    let vocalStatus: MetricEvaluation['status'] = 'green';
    let vocalDeviation = 0;
    let vocalFeedback = `Expressive pitch range (${vocalScore}/100)`;

    if (vocalScore >= 75) {
      vocalStatus = 'green';
      vocalDeviation = 0;
      vocalFeedback = `Expressive pitch range (${vocalScore}/100)`;
    } else if (vocalScore >= 50) {
      vocalStatus = 'amber';
      vocalDeviation = (75 - vocalScore) * 1.5;
      vocalFeedback = `Moderate pitch inflection (${vocalScore}/100)`;
    } else {
      vocalStatus = 'red';
      vocalDeviation = (75 - vocalScore) * 2.2;
      vocalFeedback = `Narrow or monotone pitch (${vocalScore}/100)`;
    }

    vocalMetric = {
      id: 'vocal_variation',
      name: 'Vocal variation',
      valueDisplay: `${semitoneSpread.toFixed(1)} semitones spread`,
      rawNumericValue: semitoneSpread,
      targetDisplay: '≥ 3.5 semitones (Score 75+)',
      status: vocalStatus,
      score: vocalScore,
      deviationPercent: vocalDeviation,
      feedbackLabel: vocalFeedback,
      shortSummary: `${semitoneSpread.toFixed(1)} semitones spread (median ${audio.medianPitchHz} Hz, score ${vocalScore}/100)`,
      details: `Measured ${semitoneSpread.toFixed(1)} semitones pitch spread across ${audio.voicedFrameCount} voiced frames (median pitch ${audio.medianPitchHz} Hz). Score scales linearly from 0 at ≤0.5 semitones to 100 at ≥4.5 semitones.`,
    };
  }

  const metrics = {
    duration: durationMetric,
    pace: paceMetric,
    fillers: fillerMetric,
    repetition: repeatMetric,
    pauses: pauseMetric,
    vocalVariation: vocalMetric,
  };

  // Compute Overall Score (weighted average)
  // Weights: Pace (22%), Fillers (22%), Duration (18%), Pauses (16%), Vocal (12%), Repetition (10%)
  const weightedSum = hasEnoughVoicedAudio
    ? paceScore * 0.22 +
      fillerScore * 0.22 +
      durationScore * 0.18 +
      pauseScore * 0.16 +
      vocalScore * 0.12 +
      repeatScore * 0.10
    : (paceScore * 0.22 +
        fillerScore * 0.22 +
        durationScore * 0.18 +
        pauseScore * 0.16 +
        repeatScore * 0.10) /
      0.88;

  const overallScore = Math.max(15, Math.min(100, Math.round(weightedSum)));

  // CHOOSE THE TWO METRICS FURTHEST FROM TARGETS IN CODE (respecting suppressed cues)
  const candidateList = [
    durationMetric,
    paceMetric,
    fillerMetric,
    repeatMetric,
    pauseMetric,
    vocalMetric,
  ];

  const cueSelection = selectCoachingCues(
    candidateList,
    config,
    suppressedCueTypes
  );

  return {
    metrics,
    overallScore,
    weakestMetricIds: cueSelection.weakestMetricIds,
    defaultCoachingTips: cueSelection.coachingTips,
    hiddenCueTypes: cueSelection.hiddenCueTypes,
    fallbackCueTypes: cueSelection.fallbackCueTypes,
  };
}

/**
 * Fallback deterministic coaching tip generator (ensures zero empty state)
 */
function generateDeterministicTip(
  metric: MetricEvaluation,
  config: TalkTypeConfig
): CoachingTip {
  switch (metric.id) {
    case 'fillers':
      return {
        metricId: 'fillers',
        issue: 'Too many filler words',
        tip: 'Whenever you feel an "um" or "like" coming, close your lips and take a silent breath instead.',
        goal: `Aim for under ${Math.max(2, Math.round(config.targetFillersPerMin * 1.5))} filler words in your next run.`,
      };
    case 'pace':
      return metric.rawNumericValue > config.idealPaceRange[1]
        ? {
            metricId: 'pace',
            issue: 'Rushed speech pace',
            tip: 'Slow down at transitions between slides or points. Insert a deliberate breath before each new thought.',
            goal: `Aim for a steady ${config.idealPaceRange[0]}–${config.idealPaceRange[1]} WPM.`,
          }
        : {
            metricId: 'pace',
            issue: 'Slow delivery tempo',
            tip: 'Keep your momentum moving forward. Connect your sentences with more fluid energy.',
            goal: `Increase pace toward ${config.idealPaceRange[0]} WPM.`,
          };
    case 'duration':
      return metric.rawNumericValue > config.durationRange[1]
        ? {
            metricId: 'duration',
            issue: 'Presentation over target time',
            tip: 'Trim secondary examples or background points so you can focus on your key takeaway.',
            goal: `Finish within ${formatTime(config.durationRange[1])}.`,
          }
        : {
            metricId: 'duration',
            issue: 'Presentation ended too early',
            tip: 'Expand on your evidence and explain the real-world impact of your main argument.',
            goal: `Expand to at least ${formatTime(config.durationRange[0])}.`,
          };
    case 'pauses':
      return {
        metricId: 'pauses',
        issue: 'Unplanned pauses over 2 seconds',
        tip: 'Keep a small bulleted cue card handy so you never lose your train of thought midway through.',
        goal: `Keep all natural pauses under ${config.targetMaxPauseSeconds}s.`,
      };
    case 'repetition':
      return {
        metricId: 'repetition',
        issue: 'Overused repeated words',
        tip: 'Swap overused vocabulary or crutch words for fresh synonyms, or take a clean silent pause instead of repeating phrases.',
        goal: 'Keep flagged repeated words at 0–1.',
      };
    case 'vocal_variation':
      return {
        metricId: 'vocal_variation',
        issue: 'Narrow pitch variation',
        tip: 'Vary your pitch on key verbs and contrast important points instead of staying near one note.',
        goal: 'Reach at least 3.5 semitones spread (score 75+).',
      };
    default:
      return {
        metricId: metric.id,
        issue: `Improve ${metric.name}`,
        tip: 'Practice delivering this section in front of a mirror or friend.',
        goal: `Meet the target of ${metric.targetDisplay}.`,
      };
  }
}

export interface CoachingMetricBreakdown {
  metricId: string;
  metricName: string;
  measured: string;
  target: string;
  gap: string;
  comparisonLine: string;
}

/**
 * Computes the exact measured value, target, and gap in code for a Coach Cue card's "Why this?" drawer.
 */
export function getCoachingMetricBreakdown(
  attempt: SpeechAttempt,
  metricId: string
): CoachingMetricBreakdown | null {
  const config = TALK_TYPE_CONFIGS[attempt.talkTypeId];
  if (!config) return null;

  switch (metricId) {
    case 'fillers': {
      const count = attempt.fillersCount;
      const perMin = attempt.fillersPerMinute;
      const targetPerMin =
        attempt.effectiveTargets?.targetFillersPerMin ?? config.targetFillersPerMin;
      const wordLabel = count === 1 ? 'filler' : 'fillers';
      const diff = Number((perMin - targetPerMin).toFixed(1));
      const ratioLabel =
        targetPerMin > 0 ? ` (${(perMin / targetPerMin).toFixed(1)}× limit)` : '';
      const gap =
        perMin > targetPerMin
          ? `+${diff}/min above target${ratioLabel}`
          : `Within target (${Math.abs(diff)}/min headroom)`;

      return {
        metricId,
        metricName: 'Filler words',
        measured: `${count} ${wordLabel} (${perMin}/min)`,
        target: `Under ${targetPerMin}/min`,
        gap,
        comparisonLine: `${count} ${wordLabel} = ${perMin}/min vs target under ${targetPerMin}/min`,
      };
    }

    case 'pace': {
      const wpm = attempt.metrics.pace.rawNumericValue;
      const [minPace, maxPace] = config.idealPaceRange;
      let gap = `On target (${minPace}–${maxPace} WPM)`;
      if (wpm > maxPace) {
        gap = `+${wpm - maxPace} WPM faster than upper limit`;
      } else if (wpm < minPace) {
        gap = `${minPace - wpm} WPM slower than lower limit`;
      }

      return {
        metricId,
        metricName: 'Pace',
        measured: `${wpm} WPM`,
        target: `${minPace}–${maxPace} WPM`,
        gap,
        comparisonLine: `${wpm} WPM vs target ${minPace}–${maxPace} WPM`,
      };
    }

    case 'duration': {
      const actual = attempt.metrics.duration.rawNumericValue;
      const targetSec = config.targetDurationSeconds;
      const [minDur, maxDur] = config.durationRange;
      let gap = `${Math.abs(Math.round(actual - targetSec))}s from ideal ${formatTime(targetSec)} mark`;
      if (actual > maxDur) {
        gap = `+${Math.round(actual - maxDur)}s over ${formatTime(maxDur)} window (+${Math.round(actual - targetSec)}s vs target)`;
      } else if (actual < minDur) {
        gap = `${Math.round(minDur - actual)}s under ${formatTime(minDur)} window (${Math.round(targetSec - actual)}s short of target)`;
      }

      return {
        metricId,
        metricName: 'Duration',
        measured: `${formatTime(actual)} (${Math.round(actual)}s)`,
        target: `${formatTime(targetSec)} (window ${formatTime(minDur)}–${formatTime(maxDur)})`,
        gap,
        comparisonLine: `${formatTime(actual)} vs target ${formatTime(targetSec)} (${formatTime(minDur)}–${formatTime(maxDur)})`,
      };
    }

    case 'pauses': {
      const count = attempt.totalLongPauses;
      const longest = attempt.longestPauseSeconds;
      const maxAllowed =
        attempt.effectiveTargets?.targetMaxPauseSeconds ?? config.targetMaxPauseSeconds;
      const pauseLabel = count === 1 ? 'pause' : 'pauses';
      const diff = Number((longest - maxAllowed).toFixed(1));
      const gap =
        longest > maxAllowed
          ? `+${diff}s longer than max ${maxAllowed}s pause limit`
          : `Within limit (${Math.abs(diff)}s under ${maxAllowed}s limit)`;

      return {
        metricId,
        metricName: 'Pauses (>1s)',
        measured: `${count} ${pauseLabel} > 1s (longest ${longest}s)`,
        target: `Max pause under ${maxAllowed}s`,
        gap,
        comparisonLine: `Longest pause ${longest}s (${count} > 1s) vs target under ${maxAllowed}s`,
      };
    }

    case 'repetition': {
      const flaggedCount = attempt.metrics.repetition.rawNumericValue;
      const gap =
        flaggedCount > 1
          ? `${flaggedCount - 1} above target ceiling (0–1 flagged words)`
          : 'Within target (0–1 flagged words)';

      return {
        metricId,
        metricName: 'Repeated words',
        measured: `${flaggedCount} flagged ${flaggedCount === 1 ? 'word' : 'words'}`,
        target: '0–1 flagged words',
        gap,
        comparisonLine: `${flaggedCount} flagged repeated ${flaggedCount === 1 ? 'word' : 'words'} vs target 0–1`,
      };
    }

    case 'vocal_variation': {
      const hasEnough = attempt.hasEnoughVoicedAudio ?? true;
      if (!hasEnough) {
        return {
          metricId,
          metricName: 'Vocal variation',
          measured: 'Not enough voiced audio to measure (< 50 voiced frames)',
          target: '≥ 3.5 semitones (Score 75+/100)',
          gap: 'Need at least 50 voiced 40ms frames',
          comparisonLine: 'Fewer than 50 voiced frames detected vs target ≥ 3.5 semitones',
        };
      }
      const score = attempt.vocalDynamicScore;
      const semitones =
        attempt.pitchSemitoneStdDev ??
        Number((0.5 + (score / 100) * 4.0).toFixed(1));
      const gap =
        score < 75
          ? `${(3.5 - semitones).toFixed(1)} semitones below 3.5 target (${75 - score} pts below 75)`
          : `+${(semitones - 3.5).toFixed(1)} semitones above 3.5 target`;

      return {
        metricId,
        metricName: 'Vocal variation',
        measured: `${semitones.toFixed(1)} semitones spread (${score}/100)`,
        target: '≥ 3.5 semitones (Score 75+/100)',
        gap,
        comparisonLine: `${semitones.toFixed(1)} semitones (${score}/100) vs target ≥ 3.5 semitones (75+/100)`,
      };
    }

    default:
      return null;
  }
}

/**
 * Generates 3 concrete goal options for the next run, ordered from the 3 metrics furthest from target.
 */
export function generateNextRunGoalOptions(attempt: SpeechAttempt): NextRunGoal[] {
  const config = TALK_TYPE_CONFIGS[attempt.talkTypeId];
  if (!config) return [];

  const allMetrics: MetricEvaluation[] = [
    attempt.metrics.duration,
    attempt.metrics.pace,
    attempt.metrics.fillers,
    attempt.metrics.repetition,
    attempt.metrics.pauses,
    attempt.metrics.vocalVariation,
  ];

  const ranked = [...allMetrics].sort((a, b) => {
    if (b.deviationPercent !== a.deviationPercent) {
      return b.deviationPercent - a.deviationPercent;
    }
    return a.score - b.score;
  });

  const top3 = ranked.slice(0, 3);

  return top3.map((metric) => buildGoalOptionForMetric(metric.id as GoalMetricId, attempt, config));
}

export function buildGoalForMetric(
  metricId: GoalMetricId,
  attempt: SpeechAttempt,
  configOverride?: TalkTypeConfig
): NextRunGoal {
  const config = configOverride ?? TALK_TYPE_CONFIGS[attempt.talkTypeId];
  return buildGoalOptionForMetric(metricId, attempt, config);
}

function buildGoalOptionForMetric(
  metricId: GoalMetricId,
  attempt: SpeechAttempt,
  config: TalkTypeConfig
): NextRunGoal {
  switch (metricId) {
    case 'fillers': {
      const targetPerSpeech = Math.max(
        2,
        Math.round(config.targetFillersPerMin * (config.targetDurationSeconds / 60))
      );
      const current = attempt.fillersCount;
      const goalMax =
        current > targetPerSpeech
          ? Math.max(3, Math.min(targetPerSpeech, Math.ceil(current * 0.6)))
          : Math.max(1, Math.min(targetPerSpeech, current > 1 ? current - 1 : 2));

      return {
        id: `goal-fillers-${goalMax}`,
        metricId: 'fillers',
        label: `Fillers under ${goalMax}`,
        comparator: 'lt',
        targetValue: goalMax,
        unit: 'fillers',
      };
    }

    case 'pace': {
      const [minPace, maxPace] = config.idealPaceRange;
      return {
        id: `goal-pace-${minPace}-${maxPace}`,
        metricId: 'pace',
        label: `Pace ${minPace}–${maxPace} WPM`,
        comparator: 'range',
        targetValue: minPace,
        targetMax: maxPace,
        unit: 'WPM',
      };
    }

    case 'duration': {
      const [minDur, maxDur] = config.durationRange;
      const actual = attempt.metrics.duration.rawNumericValue;
      if (actual < minDur) {
        return {
          id: `goal-duration-reach-${minDur}`,
          metricId: 'duration',
          label: `Reach ${formatTime(minDur)} duration`,
          comparator: 'gte',
          targetValue: minDur,
          unit: 's',
        };
      }
      if (actual > maxDur) {
        return {
          id: `goal-duration-under-${maxDur}`,
          metricId: 'duration',
          label: `Finish within ${formatTime(maxDur)}`,
          comparator: 'lte',
          targetValue: maxDur,
          unit: 's',
        };
      }
      return {
        id: `goal-duration-range-${minDur}-${maxDur}`,
        metricId: 'duration',
        label: `Duration ${formatTime(minDur)}–${formatTime(maxDur)}`,
        comparator: 'range',
        targetValue: minDur,
        targetMax: maxDur,
        unit: 's',
      };
    }

    case 'pauses': {
      const maxPause = config.targetMaxPauseSeconds;
      return {
        id: `goal-pauses-${maxPause}`,
        metricId: 'pauses',
        label: `Longest pause under ${maxPause}s`,
        comparator: 'lt',
        targetValue: maxPause,
        unit: 's',
      };
    }

    case 'repetition': {
      const currentFlagged = attempt.metrics.repetition.rawNumericValue;
      const targetMax = currentFlagged > 1 ? 1 : 0;
      return {
        id: `goal-repetition-${targetMax}`,
        metricId: 'repetition',
        label: targetMax === 0 ? '0 flagged repeated words' : 'Repeated words ≤ 1',
        comparator: 'lte',
        targetValue: targetMax,
        unit: 'words',
      };
    }

    case 'vocal_variation':
    default: {
      const targetScore = 75;
      return {
        id: `goal-vocal-${targetScore}`,
        metricId: 'vocal_variation',
        label: `Vocal score ${targetScore}+`,
        comparator: 'gte',
        targetValue: targetScore,
        unit: 'pts',
      };
    }
  }
}

/**
 * Evaluates a saved NextRunGoal against the newly completed SpeechAttempt in code.
 */
export function evaluateGoalAgainstAttempt(
  goal: NextRunGoal,
  attempt: SpeechAttempt
): GoalEvaluationResult {
  switch (goal.metricId) {
    case 'fillers': {
      const actual = attempt.fillersCount;
      const target = goal.targetValue ?? 3;
      const met = goal.comparator === 'lte' ? actual <= target : actual < target;
      const wordLabel = actual === 1 ? 'filler' : 'fillers';
      return {
        goal,
        met,
        actualValueDisplay: `${actual} ${wordLabel} (${attempt.fillersPerMinute}/min)`,
        targetDisplay: `${goal.comparator === 'lte' ? '≤' : '<'} ${target} fillers`,
      };
    }

    case 'pace': {
      const actual = attempt.metrics.pace.rawNumericValue;
      const min = goal.targetValue ?? 130;
      const max = goal.targetMax ?? 160;
      let met = actual >= min && actual <= max;
      let targetDisplay = `${min}–${max} WPM`;
      if (goal.comparator === 'gte') {
        met = actual >= min;
        targetDisplay = `≥ ${min} WPM`;
      } else if (goal.comparator === 'lte') {
        met = actual <= min;
        targetDisplay = `≤ ${min} WPM`;
      }
      return {
        goal,
        met,
        actualValueDisplay: `${actual} WPM`,
        targetDisplay,
      };
    }

    case 'duration': {
      const actual = attempt.metrics.duration.rawNumericValue;
      const targetMin = goal.targetValue ?? 110;
      const targetMax = goal.targetMax ?? 130;
      let met = false;
      let targetDisplay = '';
      if (goal.comparator === 'gte') {
        met = actual >= targetMin;
        targetDisplay = `≥ ${formatTime(targetMin)}`;
      } else if (goal.comparator === 'lte') {
        met = actual <= targetMin;
        targetDisplay = `≤ ${formatTime(targetMin)}`;
      } else {
        met = actual >= targetMin && actual <= targetMax;
        targetDisplay = `${formatTime(targetMin)}–${formatTime(targetMax)}`;
      }
      return {
        goal,
        met,
        actualValueDisplay: `${formatTime(actual)} (${Math.round(actual)}s)`,
        targetDisplay,
      };
    }

    case 'pauses': {
      const actual = attempt.longestPauseSeconds;
      const target = goal.targetValue ?? 2.2;
      const met = goal.comparator === 'lte' ? actual <= target : actual < target;
      return {
        goal,
        met,
        actualValueDisplay: `${actual}s longest pause (${attempt.totalLongPauses} > 1s)`,
        targetDisplay: `${goal.comparator === 'lte' ? '≤' : '<'} ${target}s`,
      };
    }

    case 'repetition': {
      const isFalseStartGoal = (goal.label || '').toLowerCase().includes('false start');
      const actual = isFalseStartGoal
        ? attempt.repetitionsCount
        : attempt.metrics.repetition.rawNumericValue;
      const target = goal.targetValue ?? 1;
      const met = goal.comparator === 'lt' ? actual < target : actual <= target;
      const unitLabel = isFalseStartGoal
        ? actual === 1
          ? 'false start'
          : 'false starts'
        : actual === 1
        ? 'flagged word'
        : 'flagged words';
      return {
        goal,
        met,
        actualValueDisplay: `${actual} ${unitLabel}`,
        targetDisplay: `${goal.comparator === 'lt' ? '<' : '≤'} ${target} ${
          isFalseStartGoal ? 'false starts' : 'words'
        }`,
      };
    }

    case 'vocal_variation': {
      const hasEnough = attempt.hasEnoughVoicedAudio ?? true;
      const actual = attempt.vocalDynamicScore;
      const target = goal.targetValue ?? 75;
      const met = hasEnough ? actual >= target : false;
      const semitoneDisplay =
        attempt.pitchSemitoneStdDev !== undefined
          ? `${attempt.pitchSemitoneStdDev.toFixed(1)} semitones`
          : `${attempt.pitchVariationHz} Hz`;
      return {
        goal,
        met,
        actualValueDisplay: hasEnough
          ? `${actual}/100 (${semitoneDisplay})`
          : 'Not enough voiced audio to measure',
        targetDisplay: `≥ ${target}/100`,
      };
    }

    case 'custom':
    default: {
      const durationStr = formatTime(attempt.metrics.duration.rawNumericValue);
      const paceStr = `${attempt.metrics.pace.rawNumericValue} WPM`;
      const fillerStr = `${attempt.fillersCount} fillers`;
      return {
        goal,
        met: typeof goal.customSelfMet === 'boolean' ? goal.customSelfMet : null,
        actualValueDisplay: `${durationStr} • ${paceStr} • ${fillerStr}`,
        targetDisplay: goal.label,
      };
    }
  }
}

/**
 * Computes each metric's personal best across the user's other runs (shown when 2+ runs exist)
 * and whether the current run strictly beats that personal best.
 */
export function computeMetricPersonalBests(
  attempt: SpeechAttempt,
  allAttempts: SpeechAttempt[]
): Partial<
  Record<
    'duration' | 'pace' | 'fillers' | 'repetition' | 'pauses' | 'vocal_variation',
    PersonalBestInfo
  >
> {
  if (!allAttempts || allAttempts.length < 2) {
    return {};
  }

  const otherAttempts = allAttempts.filter((a) => a.id !== attempt.id);
  if (otherAttempts.length === 0) {
    return {};
  }

  const talkConfig = TALK_TYPE_CONFIGS[attempt.talkTypeId];

  // 1. Duration (closer to target duration is better; prefer same talkTypeId if available)
  const sameFormatOthers = otherAttempts.filter(
    (a) => a.talkTypeId === attempt.talkTypeId
  );
  const durationPool = sameFormatOthers.length > 0 ? sameFormatOthers : otherAttempts;
  const targetSec = talkConfig.targetDurationSeconds;
  const bestDurationAttempt = durationPool.reduce((best, curr) => {
    const bestDiff = Math.abs(best.metrics.duration.rawNumericValue - targetSec);
    const currDiff = Math.abs(curr.metrics.duration.rawNumericValue - targetSec);
    if (currDiff !== bestDiff) return currDiff < bestDiff ? curr : best;
    return curr.metrics.duration.score > best.metrics.duration.score ? curr : best;
  });
  const currDurDiff = Math.abs(attempt.metrics.duration.rawNumericValue - targetSec);
  const bestDurDiff = Math.abs(bestDurationAttempt.metrics.duration.rawNumericValue - targetSec);

  // 2. Pace (closer to ideal range, then closer to midpoint)
  const [minPace, maxPace] = talkConfig.idealPaceRange;
  const paceMid = (minPace + maxPace) / 2;
  const paceDist = (wpm: number) =>
    wpm < minPace ? minPace - wpm : wpm > maxPace ? wpm - maxPace : 0;
  const bestPaceAttempt = otherAttempts.reduce((best, curr) => {
    const bDist = paceDist(best.metrics.pace.rawNumericValue);
    const cDist = paceDist(curr.metrics.pace.rawNumericValue);
    if (cDist !== bDist) return cDist < bDist ? curr : best;
    const bMid = Math.abs(best.metrics.pace.rawNumericValue - paceMid);
    const cMid = Math.abs(curr.metrics.pace.rawNumericValue - paceMid);
    return cMid < bMid ? curr : best;
  });
  const currPaceDist = paceDist(attempt.metrics.pace.rawNumericValue);
  const bestPaceDist = paceDist(bestPaceAttempt.metrics.pace.rawNumericValue);
  const currPaceMidDiff = Math.abs(attempt.metrics.pace.rawNumericValue - paceMid);
  const bestPaceMidDiff = Math.abs(bestPaceAttempt.metrics.pace.rawNumericValue - paceMid);

  // 3. Fillers (lower fillersPerMinute is better, tie-break lower fillersCount)
  const bestFillerAttempt = otherAttempts.reduce((best, curr) => {
    if (curr.fillersPerMinute !== best.fillersPerMinute) {
      return curr.fillersPerMinute < best.fillersPerMinute ? curr : best;
    }
    return curr.fillersCount < best.fillersCount ? curr : best;
  });

  // 4. Repetition (lower rawNumericValue is better, tie-break higher score)
  const bestRepeatAttempt = otherAttempts.reduce((best, curr) => {
    if (curr.metrics.repetition.rawNumericValue !== best.metrics.repetition.rawNumericValue) {
      return curr.metrics.repetition.rawNumericValue < best.metrics.repetition.rawNumericValue
        ? curr
        : best;
    }
    return curr.metrics.repetition.score > best.metrics.repetition.score ? curr : best;
  });

  // 5. Pauses (lower longestPauseSeconds is better, tie-break lower totalLongPauses)
  const bestPauseAttempt = otherAttempts.reduce((best, curr) => {
    if (curr.longestPauseSeconds !== best.longestPauseSeconds) {
      return curr.longestPauseSeconds < best.longestPauseSeconds ? curr : best;
    }
    return curr.totalLongPauses < best.totalLongPauses ? curr : best;
  });

  // 6. Vocal variation (higher vocalDynamicScore / semitone spread is better; ignore runs with <50 voiced frames)
  const validVocalOthers = otherAttempts.filter(
    (a) => a.hasEnoughVoicedAudio !== false
  );
  const bestVocalAttempt =
    validVocalOthers.length > 0
      ? validVocalOthers.reduce((best, curr) =>
          curr.vocalDynamicScore > best.vocalDynamicScore ? curr : best
        )
      : null;

  return {
    duration: {
      valueDisplay: bestDurationAttempt.metrics.duration.valueDisplay,
      beatsIt: currDurDiff < bestDurDiff,
    },
    pace: {
      valueDisplay: bestPaceAttempt.metrics.pace.valueDisplay,
      beatsIt:
        currPaceDist < bestPaceDist ||
        (currPaceDist === bestPaceDist && currPaceMidDiff < bestPaceMidDiff),
    },
    fillers: {
      valueDisplay: bestFillerAttempt.metrics.fillers.valueDisplay,
      beatsIt:
        attempt.fillersPerMinute < bestFillerAttempt.fillersPerMinute ||
        (attempt.fillersPerMinute === bestFillerAttempt.fillersPerMinute &&
          attempt.fillersCount < bestFillerAttempt.fillersCount),
    },
    repetition: {
      valueDisplay: bestRepeatAttempt.metrics.repetition.valueDisplay,
      beatsIt:
        attempt.metrics.repetition.rawNumericValue <
        bestRepeatAttempt.metrics.repetition.rawNumericValue,
    },
    pauses: {
      valueDisplay: bestPauseAttempt.metrics.pauses.valueDisplay,
      beatsIt:
        attempt.longestPauseSeconds < bestPauseAttempt.longestPauseSeconds ||
        (attempt.longestPauseSeconds === bestPauseAttempt.longestPauseSeconds &&
          attempt.totalLongPauses < bestPauseAttempt.totalLongPauses),
    },
    ...(bestVocalAttempt
      ? {
          vocal_variation: {
            valueDisplay: bestVocalAttempt.metrics.vocalVariation.valueDisplay,
            beatsIt:
              attempt.hasEnoughVoicedAudio !== false &&
              attempt.vocalDynamicScore > bestVocalAttempt.vocalDynamicScore,
          },
        }
      : {}),
  };
}

export interface MetricRangeBarConfig {
  targetStartPercent: number;
  targetWidthPercent: number;
  dotPercent: number;
  inTarget: boolean;
}

/**
 * Computes normalized percentages (0–100) for the horizontal target range bar on each MetricCard.
 */
export function computeMetricRangeBar(
  metric: MetricEvaluation,
  attempt: SpeechAttempt,
  talkConfig: TalkTypeConfig
): MetricRangeBarConfig {
  const clamp = (val: number) => Math.max(2, Math.min(98, val));

  switch (metric.id) {
    case 'duration': {
      const [minDur, maxDur] = talkConfig.durationRange;
      const actual = metric.rawNumericValue;
      const maxScale = Math.max(maxDur * 1.35, actual * 1.1, 1);
      const targetStart = (minDur / maxScale) * 100;
      const targetEnd = (maxDur / maxScale) * 100;
      return {
        targetStartPercent: targetStart,
        targetWidthPercent: Math.max(6, targetEnd - targetStart),
        dotPercent: clamp((actual / maxScale) * 100),
        inTarget: actual >= minDur && actual <= maxDur,
      };
    }

    case 'pace': {
      const [minPace, maxPace] = talkConfig.idealPaceRange;
      const actual = metric.rawNumericValue;
      const minScale = Math.min(80, minPace - 35, actual - 10);
      const maxScale = Math.max(200, maxPace + 35, actual + 10);
      const span = Math.max(1, maxScale - minScale);
      const targetStart = ((minPace - minScale) / span) * 100;
      const targetEnd = ((maxPace - minScale) / span) * 100;
      return {
        targetStartPercent: targetStart,
        targetWidthPercent: Math.max(8, targetEnd - targetStart),
        dotPercent: clamp(((actual - minScale) / span) * 100),
        inTarget: actual >= minPace && actual <= maxPace,
      };
    }

    case 'fillers': {
      const targetPerMin =
        attempt.effectiveTargets?.targetFillersPerMin ?? talkConfig.targetFillersPerMin;
      const actualPerMin = attempt.fillersPerMinute;
      const maxScale = Math.max(targetPerMin * 2.5, actualPerMin * 1.15, 3);
      const targetWidth = (targetPerMin / maxScale) * 100;
      return {
        targetStartPercent: 0,
        targetWidthPercent: Math.max(12, Math.min(80, targetWidth)),
        dotPercent: clamp((actualPerMin / maxScale) * 100),
        inTarget: actualPerMin <= targetPerMin,
      };
    }

    case 'repetition': {
      const actual = metric.rawNumericValue;
      const maxScale = Math.max(6, actual + 1.5);
      const targetEnd = (1.3 / maxScale) * 100;
      return {
        targetStartPercent: 0,
        targetWidthPercent: Math.max(14, targetEnd),
        dotPercent: clamp((actual / maxScale) * 100),
        inTarget: actual <= 1,
      };
    }

    case 'pauses': {
      const maxPause =
        attempt.effectiveTargets?.targetMaxPauseSeconds ?? talkConfig.targetMaxPauseSeconds;
      const actualPause = attempt.longestPauseSeconds;
      const maxScale = Math.max(maxPause * 2.2, actualPause * 1.15, 3);
      const targetWidth = (maxPause / maxScale) * 100;
      return {
        targetStartPercent: 0,
        targetWidthPercent: Math.max(14, Math.min(80, targetWidth)),
        dotPercent: clamp((actualPause / maxScale) * 100),
        inTarget: actualPause <= maxPause,
      };
    }

    case 'vocal_variation':
    default: {
      const scoreVal = metric.score;
      return {
        targetStartPercent: 75,
        targetWidthPercent: 25,
        dotPercent: clamp(scoreVal),
        inTarget: scoreVal >= 75,
      };
    }
  }
}

/**
 * Recomputes all speech metrics, overall score, and Coach Cues strictly in code
 * after a user edits a transcript word or marks a highlight as "Not a filler".
 * Preserves the original pre-edit transcript and words for export.
 */
export function recomputeAttemptFromWords(
  attempt: SpeechAttempt,
  updatedWords: TranscriptWord[],
  customFillers: string[] = [],
  incrementCorrections = true,
  suppressedCueTypes: string[] = []
): SpeechAttempt {
  const originalTranscript = attempt.originalTranscript ?? attempt.transcript;
  const originalWords =
    attempt.originalWords ??
    attempt.words ??
    buildWordsFromTranscript(attempt.transcript, attempt.audioDuration);
  const originalOverallScore = attempt.originalOverallScore ?? attempt.overallScore;

  const textMetrics = analyzeTranscriptWords(
    updatedWords,
    attempt.audioDuration,
    customFillers
  );

  const baseConfig = TALK_TYPE_CONFIGS[attempt.talkTypeId];
  const effectiveConfig: TalkTypeConfig = {
    ...baseConfig,
    targetFillersPerMin:
      attempt.effectiveTargets?.targetFillersPerMin ?? baseConfig.targetFillersPerMin,
    targetMaxPauseSeconds:
      attempt.effectiveTargets?.targetMaxPauseSeconds ?? baseConfig.targetMaxPauseSeconds,
  };

  const fallbackSemitones = Number(
    (0.5 + (attempt.vocalDynamicScore / 100) * 4.0).toFixed(1)
  );

  const audioProxy: AudioAnalysisResult = {
    durationSeconds: attempt.audioDuration,
    pauses: attempt.pauses || [],
    longestPauseSeconds: attempt.longestPauseSeconds,
    totalLongPauses: attempt.totalLongPauses,
    vocalDynamicScore: attempt.vocalDynamicScore,
    volumeStdDev: 0,
    pitchVariationHz: attempt.pitchVariationHz,
    pitchSemitoneStdDev: attempt.pitchSemitoneStdDev ?? fallbackSemitones,
    medianPitchHz: attempt.medianPitchHz ?? 0,
    voicedFrameCount: attempt.voicedFrameCount ?? 100,
    hasEnoughVoicedAudio: attempt.hasEnoughVoicedAudio ?? true,
    pitchContour: attempt.pitchContour || [],
    waveformPeaks: attempt.waveformPeaks || [],
  };

  const scoreResult = computeSpeechScores(
    effectiveConfig,
    audioProxy,
    textMetrics,
    suppressedCueTypes
  );

  return {
    ...attempt,
    originalTranscript,
    originalWords,
    originalOverallScore,
    correctionCount: incrementCorrections
      ? (attempt.correctionCount ?? 0) + 1
      : attempt.correctionCount ?? 0,
    audioDuration: Math.max(attempt.audioDuration, textMetrics.durationSeconds),
    transcript: textMetrics.transcript,
    words: textMetrics.words,
    wordCount: textMetrics.wordCount,
    metrics: scoreResult.metrics,
    overallScore: scoreResult.overallScore,
    weakestMetricIds: scoreResult.weakestMetricIds,
    topCoachingTips: scoreResult.defaultCoachingTips,
    hiddenCueTypes: scoreResult.hiddenCueTypes,
    fallbackCueTypes: scoreResult.fallbackCueTypes,
    pauses: textMetrics.pauses,
    longestPauseSeconds: textMetrics.longestPauseSeconds,
    totalLongPauses: textMetrics.totalLongPauses,
    fillersCount: textMetrics.fillersCount,
    fillersPerMinute: textMetrics.fillersPerMinute,
    fillerList: textMetrics.fillerList,
    repetitionsCount: textMetrics.repetitionsCount,
    repetitionList: textMetrics.repetitionList,
    repeatedWordStats: textMetrics.repeatedWordStats,
    highlightSpans: textMetrics.highlightSpans,
  };
}

/**
 * Computes the dashboard data-quality rating strictly in code:
 * - Low: recording < 50% of target duration OR < 30 seconds
 * - Medium: recording < 75% of target duration OR low average word confidence (if available)
 * - High: otherwise
 */
export function computeDataQuality(
  attempt: SpeechAttempt,
  talkConfig: TalkTypeConfig
): DataQualityEvaluation {
  const actualDuration =
    attempt.metrics?.duration?.rawNumericValue ?? attempt.audioDuration ?? 0;
  const targetDuration = Math.max(1, talkConfig.targetDurationSeconds);
  const durationRatio = actualDuration / targetDuration;
  const durationRatioPercent = Math.round(durationRatio * 100);

  const confidenceValues = (attempt.words || [])
    .map((w) => w.confidence)
    .filter((c): c is number => typeof c === 'number' && Number.isFinite(c) && c >= 0);

  let averageWordConfidence: number | null = null;
  if (confidenceValues.length > 0) {
    const rawAvg =
      confidenceValues.reduce((sum, val) => sum + val, 0) / confidenceValues.length;
    averageWordConfidence = rawAvg > 1 ? rawAvg / 100 : rawAvg;
  }

  const isLowConfidence =
    averageWordConfidence !== null && averageWordConfidence < 0.75;

  const recommendedSeconds = Math.max(30, Math.ceil(targetDuration * 0.75));

  if (actualDuration < 30 || durationRatio < 0.5) {
    const reasons: string[] = [];
    if (actualDuration < 30) {
      reasons.push(
        `the recording is only ${formatTime(actualDuration)} (under 30 seconds)`
      );
    }
    if (durationRatio < 0.5) {
      reasons.push(
        `it covers ${durationRatioPercent}% of the ${formatTime(targetDuration)} target (under 50%)`
      );
    }

    return {
      level: 'Low',
      reason: `Data quality is Low because ${reasons.join(' and ')}. Short clips can skew pace, filler rate, and pitch spread.`,
      recommendation: `Record at least ${formatTime(recommendedSeconds)} (75%+ of the target duration) in a quiet spot for a reliable evaluation.`,
      shortTag: actualDuration < 30 ? 'Under 30s' : `${durationRatioPercent}% of target`,
      durationRatioPercent,
      averageWordConfidence,
    };
  }

  if (durationRatio < 0.75 || isLowConfidence) {
    const reasons: string[] = [];
    if (durationRatio < 0.75) {
      reasons.push(
        `the recording (${formatTime(actualDuration)}) is ${durationRatioPercent}% of the ${formatTime(targetDuration)} target (under 75%)`
      );
    }
    if (isLowConfidence && averageWordConfidence !== null) {
      reasons.push(
        `average word confidence is low (${Math.round(averageWordConfidence * 100)}%)`
      );
    }

    const recommendation =
      isLowConfidence && durationRatio < 0.75
        ? `Speak closer to your microphone in a quieter room and aim for at least ${formatTime(recommendedSeconds)}.`
        : isLowConfidence
          ? 'Move closer to your microphone and reduce background noise so every word is captured clearly.'
          : `Aim for at least ${formatTime(recommendedSeconds)} (75%+ of the target) so all rhythm and pitch averages stabilize.`;

    return {
      level: 'Medium',
      reason: `Data quality is Medium because ${reasons.join(' and ')}.`,
      recommendation,
      shortTag:
        durationRatio < 0.75
          ? `${durationRatioPercent}% of target`
          : 'Low word confidence',
      durationRatioPercent,
      averageWordConfidence,
    };
  }

  return {
    level: 'High',
    reason: `Recording covers ${durationRatioPercent}% of target duration with sufficient speech data.`,
    recommendation: '',
    shortTag: `${durationRatioPercent}% of target`,
    durationRatioPercent,
    averageWordConfidence,
  };
}

export interface WhatIfOverrides {
  removeFillers: number;
  targetLongestPauseSeconds: number;
  paceWpm: number;
}

export interface BiggestGainInfo {
  metricId: 'pace' | 'fillers' | 'pauses' | 'duration' | 'repetition' | 'vocal_variation';
  metricName: string;
  gainPoints: number;
  targetSummary: string;
}

export interface WhatIfSimulationResult {
  baselineScore: number;
  simulatedScore: number;
  scoreDelta: number;
  simulatedMetrics: {
    pace: MetricEvaluation;
    fillers: MetricEvaluation;
    pauses: MetricEvaluation;
  };
  simulatedFillersCount: number;
  simulatedFillersPerMinute: number;
  simulatedLongestPauseSeconds: number;
  simulatedLongPausesCount: number;
  simulatedPaceWpm: number;
  biggestGain: BiggestGainInfo;
}

function scorePaceForWhatIf(wpm: number, config: TalkTypeConfig): {
  score: number;
  status: MetricEvaluation['status'];
  feedbackLabel: string;
} {
  const [minPace, maxPace] = config.idealPaceRange;
  const paceMidpoint = (minPace + maxPace) / 2;

  if (wpm >= minPace && wpm <= maxPace) {
    return { score: 95, status: 'green', feedbackLabel: 'Comfortable, natural pace' };
  }
  if (wpm < minPace) {
    const diff = minPace - wpm;
    const dev = (diff / paceMidpoint) * 100;
    const score = Math.max(25, Math.round(90 - dev * 2));
    return {
      score,
      status: score >= 70 ? 'amber' : 'red',
      feedbackLabel: diff > 25 ? 'Noticeably slow' : 'Slightly slow',
    };
  }
  const diff = wpm - maxPace;
  const dev = (diff / paceMidpoint) * 100;
  const score = Math.max(25, Math.round(90 - dev * 1.9));
  return {
    score,
    status: score >= 70 ? 'amber' : 'red',
    feedbackLabel: diff > 25 ? 'Rushing through points' : 'Slightly fast',
  };
}

function scoreFillersForWhatIf(fillersPerMin: number, config: TalkTypeConfig): {
  score: number;
  status: MetricEvaluation['status'];
  feedbackLabel: string;
} {
  const targetFillersPerMin = config.targetFillersPerMin;
  const eliteThreshold = Math.min(1.0, targetFillersPerMin * 0.5);
  const safeDenom = Math.max(0.2, targetFillersPerMin);

  if (fillersPerMin <= eliteThreshold) {
    return { score: 98, status: 'green', feedbackLabel: 'Excellent clarity' };
  }
  if (fillersPerMin <= targetFillersPerMin) {
    return { score: 85, status: 'green', feedbackLabel: 'Acceptable filler count' };
  }
  if (fillersPerMin <= targetFillersPerMin * 1.9) {
    const dev = ((fillersPerMin - targetFillersPerMin) / safeDenom) * 80;
    const score = Math.max(62, Math.round(82 - dev * 0.4));
    return { score, status: 'amber', feedbackLabel: 'Noticeable fillers' };
  }
  const dev = ((fillersPerMin - targetFillersPerMin) / safeDenom) * 100;
  const score = Math.max(25, Math.round(65 - dev * 0.35));
  return { score, status: 'red', feedbackLabel: 'High filler concentration' };
}

function scorePausesForWhatIf(longestPause: number, config: TalkTypeConfig): {
  score: number;
  status: MetricEvaluation['status'];
  feedbackLabel: string;
} {
  const maxAllowedPause = config.targetMaxPauseSeconds;
  const safeDenom = Math.max(0.5, maxAllowedPause);

  if (longestPause <= maxAllowedPause) {
    return { score: 95, status: 'green', feedbackLabel: 'Good pacing breaks' };
  }
  if (longestPause <= maxAllowedPause + 1.2) {
    const dev = ((longestPause - maxAllowedPause) / safeDenom) * 60;
    const score = Math.max(65, Math.round(85 - dev * 0.4));
    return { score, status: 'amber', feedbackLabel: `Longest pause: ${longestPause}s` };
  }
  const dev = ((longestPause - maxAllowedPause) / safeDenom) * 100;
  const score = Math.max(25, Math.round(65 - dev * 0.35));
  return { score, status: 'red', feedbackLabel: `Awkward silence: ${longestPause}s` };
}

function computeWeightedOverallScore(
  scores: {
    pace: number;
    fillers: number;
    duration: number;
    pauses: number;
    vocal: number;
    repetition: number;
  },
  hasEnoughVoicedAudio: boolean
): number {
  const weightedSum = hasEnoughVoicedAudio
    ? scores.pace * 0.22 +
      scores.fillers * 0.22 +
      scores.duration * 0.18 +
      scores.pauses * 0.16 +
      scores.vocal * 0.12 +
      scores.repetition * 0.10
    : (scores.pace * 0.22 +
        scores.fillers * 0.22 +
        scores.duration * 0.18 +
        scores.pauses * 0.16 +
        scores.repetition * 0.10) /
      0.88;

  return Math.max(15, Math.min(100, Math.round(weightedSum)));
}

/**
 * Recomputes overall score and affected metric chips strictly in code
 * using the exact SpeakSharp scoring rules for the "What if?" simulator.
 */
export function simulateWhatIfScores(
  attempt: SpeechAttempt,
  baseConfig: TalkTypeConfig,
  overrides: WhatIfOverrides
): WhatIfSimulationResult {
  const effectiveConfig: TalkTypeConfig = {
    ...baseConfig,
    targetFillersPerMin:
      attempt.effectiveTargets?.targetFillersPerMin ?? baseConfig.targetFillersPerMin,
    targetMaxPauseSeconds:
      attempt.effectiveTargets?.targetMaxPauseSeconds ?? baseConfig.targetMaxPauseSeconds,
  };

  const hasEnoughVoicedAudio =
    attempt.hasEnoughVoicedAudio ??
    (attempt.voicedFrameCount === undefined || attempt.voicedFrameCount >= 50);

  const actualDuration =
    attempt.metrics.duration.rawNumericValue > 0
      ? attempt.metrics.duration.rawNumericValue
      : attempt.audioDuration;
  const durationMinutes = Math.max(0.1, actualDuration / 60);

  // Simulated Fillers
  const maxRemovable = Math.max(0, attempt.fillersCount);
  const clampedRemoved = Math.max(0, Math.min(maxRemovable, Math.round(overrides.removeFillers)));
  const simulatedFillersCount = Math.max(0, attempt.fillersCount - clampedRemoved);
  const simulatedFillersPerMinute = Number((simulatedFillersCount / durationMinutes).toFixed(1));
  const fillerEval = scoreFillersForWhatIf(simulatedFillersPerMinute, effectiveConfig);

  const simulatedFillersMetric: MetricEvaluation = {
    ...attempt.metrics.fillers,
    valueDisplay: `${simulatedFillersCount} (${simulatedFillersPerMinute}/min)`,
    rawNumericValue: simulatedFillersCount,
    status: fillerEval.status,
    score: fillerEval.score,
    feedbackLabel: fillerEval.feedbackLabel,
  };

  // Simulated Pauses
  const origLongest = Math.max(0, attempt.longestPauseSeconds);
  const simulatedLongestPauseSeconds = Number(
    Math.max(0, Math.min(origLongest, overrides.targetLongestPauseSeconds)).toFixed(1)
  );
  const simulatedLongPausesCount =
    simulatedLongestPauseSeconds <= 1.0
      ? 0
      : (attempt.pauses || []).filter((p) => p.duration > 1).length;
  const pauseEval = scorePausesForWhatIf(simulatedLongestPauseSeconds, effectiveConfig);

  const simulatedPausesMetric: MetricEvaluation = {
    ...attempt.metrics.pauses,
    valueDisplay: `${simulatedLongPausesCount} (max ${simulatedLongestPauseSeconds}s)`,
    rawNumericValue: simulatedLongPausesCount,
    status: pauseEval.status,
    score: pauseEval.score,
    feedbackLabel: pauseEval.feedbackLabel,
  };

  // Simulated Pace
  const simulatedPaceWpm = Math.max(40, Math.min(260, Math.round(overrides.paceWpm)));
  const paceEval = scorePaceForWhatIf(simulatedPaceWpm, effectiveConfig);
  const simulatedPaceMetric: MetricEvaluation = {
    ...attempt.metrics.pace,
    valueDisplay: `${simulatedPaceWpm} wpm`,
    rawNumericValue: simulatedPaceWpm,
    status: paceEval.status,
    score: paceEval.score,
    feedbackLabel: paceEval.feedbackLabel,
  };

  const baselineScores = {
    pace: attempt.metrics.pace.score,
    fillers: attempt.metrics.fillers.score,
    duration: attempt.metrics.duration.score,
    pauses: attempt.metrics.pauses.score,
    vocal: hasEnoughVoicedAudio ? attempt.metrics.vocalVariation.score : 0,
    repetition: attempt.metrics.repetition.score,
  };

  const simulatedScore = computeWeightedOverallScore(
    {
      pace: paceEval.score,
      fillers: fillerEval.score,
      duration: baselineScores.duration,
      pauses: pauseEval.score,
      vocal: baselineScores.vocal,
      repetition: baselineScores.repetition,
    },
    hasEnoughVoicedAudio
  );

  const baselineScore = attempt.overallScore;

  // Determine which single metric brought to target gives the biggest overall gain
  const gainCandidates: BiggestGainInfo[] = [
    {
      metricId: 'fillers',
      metricName: 'Filler words',
      gainPoints: Math.max(
        0,
        computeWeightedOverallScore({ ...baselineScores, fillers: 98 }, hasEnoughVoicedAudio) -
          baselineScore
      ),
      targetSummary: `removing fillers to < ${effectiveConfig.targetFillersPerMin}/min`,
    },
    {
      metricId: 'pace',
      metricName: 'Pace',
      gainPoints: Math.max(
        0,
        computeWeightedOverallScore({ ...baselineScores, pace: 95 }, hasEnoughVoicedAudio) -
          baselineScore
      ),
      targetSummary: `delivering inside ${effectiveConfig.idealPaceRange[0]}–${effectiveConfig.idealPaceRange[1]} WPM`,
    },
    {
      metricId: 'pauses',
      metricName: 'Pauses (>1s)',
      gainPoints: Math.max(
        0,
        computeWeightedOverallScore({ ...baselineScores, pauses: 95 }, hasEnoughVoicedAudio) -
          baselineScore
      ),
      targetSummary: `keeping pauses under ${effectiveConfig.targetMaxPauseSeconds}s`,
    },
    {
      metricId: 'duration',
      metricName: 'Duration',
      gainPoints: Math.max(
        0,
        computeWeightedOverallScore({ ...baselineScores, duration: 100 }, hasEnoughVoicedAudio) -
          baselineScore
      ),
      targetSummary: `finishing near ${formatTime(effectiveConfig.targetDurationSeconds)}`,
    },
    {
      metricId: 'repetition',
      metricName: 'Repeated words',
      gainPoints: Math.max(
        0,
        computeWeightedOverallScore({ ...baselineScores, repetition: 100 }, hasEnoughVoicedAudio) -
          baselineScore
      ),
      targetSummary: 'bringing flagged repeats to 0',
    },
    ...(hasEnoughVoicedAudio
      ? [
          {
            metricId: 'vocal_variation' as const,
            metricName: 'Vocal variation',
            gainPoints: Math.max(
              0,
              computeWeightedOverallScore({ ...baselineScores, vocal: 90 }, true) - baselineScore
            ),
            targetSummary: 'increasing pitch spread above 3.5 semitones',
          },
        ]
      : []),
  ];

  const biggestGain = gainCandidates.reduce((best, curr) =>
    curr.gainPoints > best.gainPoints ? curr : best
  );

  return {
    baselineScore,
    simulatedScore,
    scoreDelta: simulatedScore - baselineScore,
    simulatedMetrics: {
      pace: simulatedPaceMetric,
      fillers: simulatedFillersMetric,
      pauses: simulatedPausesMetric,
    },
    simulatedFillersCount,
    simulatedFillersPerMinute,
    simulatedLongestPauseSeconds,
    simulatedLongPausesCount,
    simulatedPaceWpm,
    biggestGain,
  };
}






