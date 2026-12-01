import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import {
  MetricEvaluation,
  CoachingTip,
  SpeechAttempt,
  CoachingStyle,
  NegotiatedGoal,
} from '../types/speech';
import { AudioAnalysisResult } from './audioAnalysis';
import { TextAnalysisResult } from './textAnalysis';

export type DataQualityLevel = 'High' | 'Medium' | 'Low';

export interface DataQualityInfo {
  level: DataQualityLevel;
  coveragePercent: number;
  explanation: string;
}

export function computeDataQuality(
  audioDurationSeconds: number,
  targetDurationSeconds: number
): DataQualityInfo {
  const actual = Math.max(0, audioDurationSeconds || 0);
  const target = Math.max(0, targetDurationSeconds || 0);
  const ratio = target > 0 ? actual / target : 1;
  const coveragePercent = target > 0 ? Math.round(ratio * 100) : 100;

  if (actual < 30 || (target > 0 && ratio < 0.5)) {
    const reasons: string[] = [];
    if (actual < 30) reasons.push(`under 30 seconds (${Math.round(actual)}s)`);
    if (target > 0 && ratio < 0.5) reasons.push(`under 50% of your ${formatTime(target)} target`);
    return {
      level: 'Low',
      coveragePercent,
      explanation: `Short sample (${reasons.join(' and ')}). Metrics reflect an early snapshot—record a longer run before treating these scores as a full verdict.`,
    };
  }

  if (target > 0 && ratio < 0.75) {
    return {
      level: 'Medium',
      coveragePercent,
      explanation: `Partial run (${coveragePercent}% of your ${formatTime(target)} target). Averages for pace, fillers, and vocal variation may shift in a full-length rehearsal.`,
    };
  }

  return {
    level: 'High',
    coveragePercent,
    explanation: 'Full-length sample covering at least 75% of your target duration and 30+ seconds.',
  };
}

export function buildAdaptiveTalkConfig(
  baseConfig: TalkTypeConfig,
  previousAttempts: SpeechAttempt[]
): { config: TalkTypeConfig; notice?: SpeechAttempt['adaptiveTargetNotice'] } {
  // Adaptive targets only activate after 2 or more prior runs
  if (!previousAttempts || previousAttempts.length < 2) {
    return { config: baseConfig };
  }

  const latest = previousAttempts[previousAttempts.length - 1];
  const adapted: TalkTypeConfig = {
    ...baseConfig,
    idealPaceRange: [...baseConfig.idealPaceRange] as [number, number],
  };

  // Pick the largest gap from standard targets and create an achievable intermediate step
  const prevFillers = latest.fillersPerMinute ?? 0;
  const prevPace = latest.metrics?.pace?.rawNumericValue ?? baseConfig.idealPaceRange[0];
  const prevVocal = latest.vocalDynamicScore ?? baseConfig.expectedVocalDynamicMin;
  const prevMaxPause = latest.longestPauseSeconds ?? 0;

  if (prevFillers > baseConfig.targetFillersPerMin + 0.8) {
    const newTarget = Number(
      Math.max(baseConfig.targetFillersPerMin, (prevFillers + baseConfig.targetFillersPerMin) / 2).toFixed(1)
    );
    adapted.targetFillersPerMin = newTarget;
    return {
      config: adapted,
      notice: {
        metricId: 'fillers',
        previousTarget: baseConfig.targetFillersPerMin,
        newTarget,
        message: `Adaptive target: stepped filler goal from ${baseConfig.targetFillersPerMin}/min to ${newTarget}/min based on your last run (${prevFillers}/min).`,
      },
    };
  }

  if (prevPace < baseConfig.idealPaceRange[0] - 10) {
    const newMin = Math.round((prevPace + baseConfig.idealPaceRange[0]) / 2);
    adapted.idealPaceRange = [newMin, baseConfig.idealPaceRange[1]];
    return {
      config: adapted,
      notice: {
        metricId: 'pace',
        previousTarget: baseConfig.idealPaceRange[0],
        newTarget: newMin,
        message: `Adaptive target: stepped minimum pace from ${baseConfig.idealPaceRange[0]} WPM to ${newMin} WPM based on your last run (${prevPace} WPM).`,
      },
    };
  }

  if (prevPace > baseConfig.idealPaceRange[1] + 10) {
    const newMax = Math.round((prevPace + baseConfig.idealPaceRange[1]) / 2);
    adapted.idealPaceRange = [baseConfig.idealPaceRange[0], newMax];
    return {
      config: adapted,
      notice: {
        metricId: 'pace',
        previousTarget: baseConfig.idealPaceRange[1],
        newTarget: newMax,
        message: `Adaptive target: stepped maximum pace from ${baseConfig.idealPaceRange[1]} WPM to ${newMax} WPM based on your last run (${prevPace} WPM).`,
      },
    };
  }

  if (prevMaxPause > baseConfig.targetMaxPauseSeconds + 0.8) {
    const newMaxPause = Number(
      ((prevMaxPause + baseConfig.targetMaxPauseSeconds) / 2).toFixed(1)
    );
    adapted.targetMaxPauseSeconds = newMaxPause;
    return {
      config: adapted,
      notice: {
        metricId: 'pauses',
        previousTarget: baseConfig.targetMaxPauseSeconds,
        newTarget: newMaxPause,
        message: `Adaptive target: stepped max pause threshold from ${baseConfig.targetMaxPauseSeconds}s to ${newMaxPause}s based on your last run (${prevMaxPause}s).`,
      },
    };
  }

  if (prevVocal < baseConfig.expectedVocalDynamicMin - 8) {
    const newVocalMin = Math.round((prevVocal + baseConfig.expectedVocalDynamicMin) / 2);
    adapted.expectedVocalDynamicMin = newVocalMin;
    return {
      config: adapted,
      notice: {
        metricId: 'vocal_variation',
        previousTarget: baseConfig.expectedVocalDynamicMin,
        newTarget: newVocalMin,
        message: `Adaptive target: stepped vocal variation goal from ${baseConfig.expectedVocalDynamicMin} to ${newVocalMin} based on your last run (${prevVocal}/100).`,
      },
    };
  }

  return { config: adapted };
}

export interface ScoreCalculationResult {
  metrics: SpeechAttempt['metrics'];
  overallScore: number;
  weakestMetricIds: [string, string];
  defaultCoachingTips: CoachingTip[];
}

export function computeSpeechScores(
  config: TalkTypeConfig,
  audio: AudioAnalysisResult,
  text: TextAnalysisResult,
  coachingStyle: CoachingStyle = 'encouraging'
): ScoreCalculationResult {
  // 1. DURATION METRIC (Ideal: within ±5%, Warning: 5-10%, Needs attention: >10%)
  const actualDuration = audio.durationSeconds;
  const targetDuration = config.targetDurationSeconds;
  const diffSeconds = Math.round(actualDuration - targetDuration);
  const absDiffSeconds = Math.abs(diffSeconds);
  const deviationPct =
    targetDuration > 0 ? Number(((absDiffSeconds / targetDuration) * 100).toFixed(1)) : 0;

  let durationScore = 100;
  let durationStatus: MetricEvaluation['status'] = 'green';
  let durationFeedback = 'Within ±5% of target duration';
  let deltaDisplay = 'On target';

  if (diffSeconds > 0) {
    deltaDisplay = `+${diffSeconds}s exceeded`;
  } else if (diffSeconds < 0) {
    deltaDisplay = `${absDiffSeconds}s remaining`;
  }

  if (deviationPct <= 5.0) {
    durationScore = Math.max(90, Math.round(100 - deviationPct * 2));
    durationStatus = 'green';
    durationFeedback =
      absDiffSeconds <= 2
        ? 'Right on your target duration.'
        : diffSeconds > 0
          ? `Within ±5% target (+${diffSeconds}s).`
          : `Within ±5% target (${absDiffSeconds}s remaining).`;
  } else if (deviationPct <= 10.0) {
    durationScore = Math.max(68, Math.round(88 - (deviationPct - 5) * 4));
    durationStatus = 'amber';
    durationFeedback =
      diffSeconds > 0
        ? `Exceeded target by ${diffSeconds}s (${deviationPct}% over).`
        : `${absDiffSeconds}s remaining under target (${deviationPct}% short).`;
  } else {
    durationScore = Math.max(25, Math.round(67 - (deviationPct - 10) * 1.4));
    durationStatus = 'red';
    durationFeedback =
      diffSeconds > 0
        ? `Exceeded target by ${diffSeconds}s (${deviationPct}% deviation).`
        : `Ended ${absDiffSeconds}s early (${deviationPct}% short of target).`;
  }

  const minIdeal = Math.round(targetDuration * 0.95);
  const maxIdeal = Math.round(targetDuration * 1.05);

  const durationMetric: MetricEvaluation = {
    id: 'duration',
    name: 'Duration',
    valueDisplay: formatTime(actualDuration),
    rawNumericValue: actualDuration,
    targetDisplay: `${formatTime(targetDuration)} (±5%)`,
    status: durationStatus,
    score: durationScore,
    deviationPercent: deviationPct,
    feedbackLabel: durationFeedback,
    shortSummary: `${formatTime(actualDuration)} vs ${formatTime(targetDuration)} (${deltaDisplay})`,
    details: `Actual duration: ${formatTime(actualDuration)}. Target: ${formatTime(targetDuration)} (ideal ±5% window: ${formatTime(minIdeal)}–${formatTime(maxIdeal)}). Difference: ${deltaDisplay}.`,
    subMetrics: [
      { label: 'Actual', value: formatTime(actualDuration) },
      { label: 'Target', value: formatTime(targetDuration) },
      { label: diffSeconds >= 0 ? 'Exceeded' : 'Remaining', value: deltaDisplay },
    ],
  };

  // 2. SPEAKING PACE METRIC (uses config.idealPaceRange)
  const actualPace = text.wordsPerMinute;
  const minIdealPace = config.idealPaceRange[0];
  const maxIdealPace = config.idealPaceRange[1];
  const paceMid = (minIdealPace + maxIdealPace) / 2;
  const paceHalfSpan = Math.max(10, (maxIdealPace - minIdealPace) / 2);

  let paceScore = 96;
  let paceStatus: MetricEvaluation['status'] = 'green';
  let paceDeviation = 0;
  let paceFeedback = 'Your speaking pace is clear, natural, and easy for listeners to follow.';

  if (actualPace >= minIdealPace && actualPace <= maxIdealPace) {
    const distFromMid = Math.abs(actualPace - paceMid);
    paceScore = Math.round(100 - (distFromMid / paceHalfSpan) * 6);
    paceStatus = 'green';
    paceDeviation = 0;
    paceFeedback = 'Your speaking pace is clear, natural, and easy for listeners to follow.';
  } else if (actualPace >= minIdealPace - 20 && actualPace < minIdealPace) {
    const diff = minIdealPace - actualPace;
    paceDeviation = Number(((diff / paceMid) * 100).toFixed(1));
    paceScore = Math.max(66, Math.round(84 - diff * 0.9));
    paceStatus = 'amber';
    paceFeedback =
      'Your speaking pace is slightly slow. Try speaking more naturally and confidently.';
  } else if (actualPace > maxIdealPace && actualPace <= maxIdealPace + 12) {
    const diff = actualPace - maxIdealPace;
    paceDeviation = Number(((diff / paceMid) * 100).toFixed(1));
    paceScore = Math.max(66, Math.round(84 - diff * 1.5));
    paceStatus = 'amber';
    paceFeedback =
      'Your speaking pace is slightly fast. Pause briefly after key points so ideas land.';
  } else if (actualPace < minIdealPace - 20) {
    const diff = minIdealPace - actualPace;
    paceDeviation = Number(((diff / paceMid) * 100).toFixed(1));
    paceScore = Math.max(25, Math.round(64 - (minIdealPace - 20 - actualPace) * 0.9));
    paceStatus = 'red';
    paceFeedback =
      'Your speaking pace is noticeably slow. Keep momentum moving naturally between points.';
  } else {
    const diff = actualPace - maxIdealPace;
    paceDeviation = Number(((diff / paceMid) * 100).toFixed(1));
    paceScore = Math.max(25, Math.round(64 - (actualPace - (maxIdealPace + 12)) * 0.9));
    paceStatus = 'red';
    paceFeedback =
      'Your speaking pace is too fast. Slow down and breathe at sentence boundaries for clarity.';
  }

  const paceMetric: MetricEvaluation = {
    id: 'pace',
    name: 'Speaking Pace',
    valueDisplay: `${actualPace} WPM`,
    rawNumericValue: actualPace,
    targetDisplay: `${minIdealPace} – ${maxIdealPace} WPM`,
    status: paceStatus,
    score: paceScore,
    deviationPercent: paceDeviation,
    feedbackLabel: paceFeedback,
    shortSummary: `${actualPace} words/min (ideal: ${minIdealPace}–${maxIdealPace} WPM)`,
    details: `You spoke ${text.wordCount} words at ${actualPace} words per minute. Target range for ${config.name} is ${minIdealPace}–${maxIdealPace} WPM.`,
    subMetrics: [
      { label: 'Speed', value: `${actualPace} WPM` },
      { label: 'Total Words', value: `${text.wordCount}` },
    ],
  };

  // 3. FILLER WORDS METRIC (uses config.targetFillersPerMin)
  const fillersCount = text.fillersCount;
  const fillersPerMin = text.fillersPerMinute;
  const idealFillerMax = Math.max(0.5, config.targetFillersPerMin);
  const warnFillerMax = idealFillerMax + 2.0;

  let fillerScore = 98;
  let fillerStatus: MetricEvaluation['status'] = 'green';
  let fillerDeviation = 0;
  let fillerFeedback = 'Clean delivery with minimal filler words.';

  if (fillersPerMin <= idealFillerMax) {
    fillerScore = Math.max(85, Math.round(100 - (fillersPerMin / idealFillerMax) * 15));
    fillerStatus = 'green';
    fillerDeviation = 0;
    fillerFeedback =
      fillersCount === 0
        ? 'Zero filler words detected—crisp and confident delivery.'
        : `Within target range (${fillersPerMin}/min).`;
  } else if (fillersPerMin <= warnFillerMax) {
    fillerDeviation = Number((((fillersPerMin - idealFillerMax) / idealFillerMax) * 40).toFixed(1));
    fillerScore = Math.max(60, Math.round(82 - (fillersPerMin - idealFillerMax) * 10));
    fillerStatus = 'amber';
    fillerFeedback = `Moderate filler rate (${fillersPerMin}/min). Try replacing fillers with silent pauses.`;
  } else {
    fillerDeviation = Number((((fillersPerMin - idealFillerMax) / idealFillerMax) * 65).toFixed(1));
    fillerScore = Math.max(20, Math.round(58 - (fillersPerMin - warnFillerMax) * 7));
    fillerStatus = 'red';
    fillerFeedback = `High filler rate (${fillersPerMin}/min). Slow down and pause silently instead of saying "um" or "like".`;
  }

  const fillerBreakdownText =
    text.fillerList.length > 0
      ? text.fillerList
          .slice(0, 5)
          .map((f) => `"${f.word}" (${f.count})`)
          .join(', ')
      : 'None detected';

  const fillerMetric: MetricEvaluation = {
    id: 'fillers',
    name: 'Filler Words',
    valueDisplay: `${fillersCount} (${fillersPerMin}/min)`,
    rawNumericValue: fillersPerMin,
    targetDisplay: `0 – ${idealFillerMax} / min`,
    status: fillerStatus,
    score: fillerScore,
    deviationPercent: fillerDeviation,
    feedbackLabel: fillerFeedback,
    shortSummary: `${fillersCount} fillers (${fillersPerMin}/min)`,
    details: `Detected ${fillersCount} filler words (${fillersPerMin}/min). Target: 0–${idealFillerMax}/min. Breakdown: ${fillerBreakdownText}.`,
    subMetrics: text.fillerList.slice(0, 4).map((f) => ({
      label: `"${f.word}"`,
      value: `${f.count}×`,
    })),
  };

  // 4. REPEATED WORDS & PHRASES METRIC (uses ONLY flagged repeatedWordStats + false starts/phrases)
  const flaggedStats = text.repeatedWordStats || [];
  const falseStartsCount = text.falseStartsCount;
  const repeatedPhrasesCount = text.repeatedPhrasesCount;
  const repeatedWordsUniqueCount = flaggedStats.length;

  // Recompute percentage from flagged repeated words so metric & overall score use only the flagged list
  const flaggedPenaltyTokens = flaggedStats.reduce((sum, stat) => {
    const baseline = stat.isCrutchWord ? 1 : Math.min(2, stat.count - 1);
    return sum + Math.max(1, stat.count - baseline);
  }, 0);
  const repetitionPct =
    text.wordCount > 0
      ? Number(Math.min(100, (flaggedPenaltyTokens / text.wordCount) * 100).toFixed(1))
      : text.repetitionPercentage;

  let repeatScore = 98;
  let repeatStatus: MetricEvaluation['status'] = 'green';
  let repeatDeviation = 0;
  let repeatFeedback = 'Smooth fluency with minimal flagged word repetition.';

  if (repeatedWordsUniqueCount === 0 || repetitionPct <= 2.0) {
    repeatScore =
      repeatedWordsUniqueCount === 0
        ? 100
        : Math.max(85, Math.round(100 - repetitionPct * 7));
    repeatStatus = 'green';
    repeatDeviation = 0;
    repeatFeedback =
      repeatedWordsUniqueCount === 0
        ? 'No repeated words crossed the flagging threshold.'
        : text.intentionalRepetitionsCount > 0
          ? `Low flagged repetition (${repetitionPct}%). Intentional emphasis was not penalized.`
          : `Low flagged repetition (${repetitionPct}% across ${repeatedWordsUniqueCount} flagged word${repeatedWordsUniqueCount === 1 ? '' : 's'}).`;
  } else if (repetitionPct <= 4.0) {
    repeatDeviation = Number((((repetitionPct - 2.0) / 2.0) * 45).toFixed(1));
    repeatScore = Math.max(60, Math.round(82 - (repetitionPct - 2.0) * 10));
    repeatStatus = 'amber';
    repeatFeedback = `${repeatedWordsUniqueCount} flagged repeated word${repeatedWordsUniqueCount === 1 ? '' : 's'} (${repetitionPct}%). Vary overused words.`;
  } else {
    repeatDeviation = Number((((repetitionPct - 2.0) / 2.0) * 70).toFixed(1));
    repeatScore = Math.max(20, Math.round(58 - (repetitionPct - 4.0) * 6));
    repeatStatus = 'red';
    repeatFeedback = `High flagged repetition (${repetitionPct}% across ${repeatedWordsUniqueCount} flagged word${repeatedWordsUniqueCount === 1 ? '' : 's'}).`;
  }

  const repeatMetric: MetricEvaluation = {
    id: 'repetition',
    name: 'Repeated Words & Phrases',
    valueDisplay: `${repetitionPct}%`,
    rawNumericValue: repetitionPct,
    targetDisplay: '0 – 2%',
    status: repeatStatus,
    score: repeatScore,
    deviationPercent: repeatDeviation,
    feedbackLabel: repeatFeedback,
    shortSummary: `${repeatedWordsUniqueCount} flagged words • ${repeatedPhrasesCount} phrases • ${falseStartsCount} false starts`,
    details: `Flagged repeated words (${repeatedWordsUniqueCount} meeting >=4 uses, >=1%, or 3+ crutch uses) account for ${repetitionPct}% of spoken words.${
      text.intentionalRepetitionsCount > 0
        ? ` ${text.intentionalRepetitionsCount} intentional emphasis pattern(s) excluded from penalty.`
        : ''
    }`,
    subMetrics: [
      { label: 'Flagged Words', value: `${repeatedWordsUniqueCount}` },
      { label: 'Repeated Phrases', value: `${repeatedPhrasesCount}` },
      { label: 'False Starts', value: `${falseStartsCount}` },
    ],
  };

  // 5. PAUSES METRIC (uses config.targetMaxPauseSeconds)
  const longestPause = audio.longestPauseSeconds;
  const averagePause = audio.averagePauseSeconds;
  const maxNaturalPause = config.targetMaxPauseSeconds || 2.0;
  const longPausesOver2s = audio.pauses.filter((p) => p.duration > maxNaturalPause).length;
  const longPausesOver3s = audio.pauses.filter((p) => p.duration > maxNaturalPause + 1.0).length;
  const naturalPauses = audio.naturalPausesCount; // 0.5-2s

  let pauseScore = 96;
  let pauseStatus: MetricEvaluation['status'] = 'green';
  let pauseDeviation = 0;
  let pauseFeedback =
    naturalPauses > 0
      ? `${naturalPauses} natural pause${naturalPauses === 1 ? '' : 's'} (0.5–${maxNaturalPause}s) supporting clear pacing.`
      : 'Smooth pacing with no disruptive silences.';

  if (longPausesOver2s === 0) {
    pauseScore = 96;
    pauseStatus = 'green';
    pauseDeviation = 0;
  } else if (longPausesOver3s >= 2 || (longPausesOver3s === 1 && longestPause > maxNaturalPause + 2.2)) {
    pauseDeviation = Number((35 + longPausesOver3s * 22 + (longestPause - (maxNaturalPause + 1)) * 10).toFixed(1));
    pauseScore = Math.max(25, Math.round(62 - longPausesOver3s * 10 - (longestPause - (maxNaturalPause + 1)) * 6));
    pauseStatus = 'red';
    pauseFeedback = `Frequent or extended pauses over ${maxNaturalPause + 1}s detected (longest: ${longestPause}s).`;
  } else {
    pauseDeviation = Number((18 + longPausesOver2s * 10 + Math.max(0, longestPause - maxNaturalPause) * 12).toFixed(1));
    pauseScore = Math.max(62, Math.round(84 - longPausesOver2s * 5 - Math.max(0, longestPause - maxNaturalPause) * 8));
    pauseStatus = 'amber';
    pauseFeedback = `${longPausesOver2s} pause${longPausesOver2s === 1 ? '' : 's'} over ${maxNaturalPause}s (longest: ${longestPause}s). Keep transitions crisp.`;
  }

  const pauseMetric: MetricEvaluation = {
    id: 'pauses',
    name: 'Pauses',
    valueDisplay: `${longPausesOver2s} long (${longestPause}s max)`,
    rawNumericValue: longPausesOver2s,
    targetDisplay: `0.5–${maxNaturalPause}s natural`,
    status: pauseStatus,
    score: pauseScore,
    deviationPercent: pauseDeviation,
    feedbackLabel: pauseFeedback,
    shortSummary: `${longPausesOver2s} long (>${maxNaturalPause}s) • avg ${averagePause}s • max ${longestPause}s`,
    details: `Natural pauses (0.5–${maxNaturalPause}s) are healthy and not penalized (${naturalPauses} detected). Long pauses (>${maxNaturalPause}s): ${longPausesOver2s} (${longPausesOver3s} over ${maxNaturalPause + 1}s). Average pause: ${averagePause}s. Longest pause: ${longestPause}s.`,
    subMetrics: [
      { label: `Long (>${maxNaturalPause}s)`, value: `${longPausesOver2s}` },
      { label: 'Avg Pause', value: `${averagePause}s` },
      { label: 'Longest', value: `${longestPause}s` },
    ],
  };

  // 6. VOCAL VARIATION METRIC (uses config.expectedVocalDynamicMin)
  const vocalScore = audio.vocalDynamicScore;
  const vocalMin = config.expectedVocalDynamicMin || 75;
  let vocalStatus: MetricEvaluation['status'] = 'green';
  let vocalDeviation = 0;
  let vocalFeedback = 'Natural pitch, loudness, and emphasis keep listeners engaged.';

  if (vocalScore >= vocalMin) {
    vocalStatus = 'green';
    vocalDeviation = 0;
    vocalFeedback = 'Balanced pitch, loudness variation, and natural vocal emphasis.';
  } else if (vocalScore >= Math.max(45, vocalMin - 25)) {
    vocalStatus = 'amber';
    vocalDeviation = Number(((vocalMin - vocalScore) * 1.4).toFixed(1));
    vocalFeedback =
      'Slightly even tone. Try gently emphasizing key verbs and numbers without forcing unnatural voice swings.';
  } else {
    vocalStatus = 'red';
    vocalDeviation = Number(((vocalMin - vocalScore) * 2.0).toFixed(1));
    vocalFeedback =
      'Delivery sounds monotone. Pause briefly before main points and lean slightly into important words naturally.';
  }

  const vocalMetric: MetricEvaluation = {
    id: 'vocal_variation',
    name: 'Vocal Variation',
    valueDisplay: `${vocalScore}/100`,
    rawNumericValue: vocalScore,
    targetDisplay: `${vocalMin} – 100`,
    status: vocalStatus,
    score: vocalScore,
    deviationPercent: vocalDeviation,
    feedbackLabel: vocalFeedback,
    shortSummary: `Pitch ${audio.pitchVariationScore}/100 • Loudness ${audio.loudnessVariationScore}/100 • Emphasis ${audio.vocalEmphasisScore}/100`,
    details: `Evaluated pitch spread (~${audio.pitchVariationHz} Hz, score ${audio.pitchVariationScore}/100), loudness dynamics (${audio.loudnessVariationScore}/100), and natural vocal emphasis (${audio.vocalEmphasisScore}/100). Aim for ${vocalMin}+ through natural emphasis on key takeaways rather than exaggerated tone shifts.`,
    subMetrics: [
      { label: 'Pitch', value: `${audio.pitchVariationScore}` },
      { label: 'Loudness', value: `${audio.loudnessVariationScore}` },
      { label: 'Emphasis', value: `${audio.vocalEmphasisScore}` },
    ],
  };

  const metrics = {
    duration: durationMetric,
    pace: paceMetric,
    fillers: fillerMetric,
    repetition: repeatMetric,
    pauses: pauseMetric,
    vocalVariation: vocalMetric,
  };

  // Compute Overall Score dynamically from all 6 feature scores
  // Weights: Pace (20%), Fillers (20%), Duration (18%), Pauses (16%), Vocal (14%), Repetition (12%)
  const weightedSum =
    paceScore * 0.2 +
    fillerScore * 0.2 +
    durationScore * 0.18 +
    pauseScore * 0.16 +
    vocalScore * 0.14 +
    repeatScore * 0.12;

  const overallScore = Math.max(0, Math.min(100, Math.round(weightedSum)));

  // Pick top 2 weakest metrics in code
  const candidateList = [
    durationMetric,
    paceMetric,
    fillerMetric,
    repeatMetric,
    pauseMetric,
    vocalMetric,
  ].sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return b.deviationPercent - a.deviationPercent;
  });

  const weakestMetricIds: [string, string] = [candidateList[0].id, candidateList[1].id];

  const defaultCoachingTips: CoachingTip[] = [
    generateDeterministicTip(candidateList[0], config, coachingStyle),
    generateDeterministicTip(candidateList[1], config, coachingStyle),
  ];

  return {
    metrics,
    overallScore,
    weakestMetricIds,
    defaultCoachingTips,
  };
}

function styleWrap(
  style: CoachingStyle,
  encouraging: string,
  direct: string,
  analytical: string
): string {
  if (style === 'direct') return direct;
  if (style === 'analytical') return analytical;
  return encouraging;
}

function generateDeterministicTip(
  metric: MetricEvaluation,
  config: TalkTypeConfig,
  coachingStyle: CoachingStyle = 'encouraging'
): CoachingTip {
  switch (metric.id) {
    case 'fillers':
      return {
        metricId: 'fillers',
        issue: 'Reduce filler words',
        tip: styleWrap(
          coachingStyle,
          'You have great material—whenever you feel an "um", "uh", or "like" coming, close your lips and take a calm half-second breath instead.',
          'Cut fillers by pausing silently for half a second whenever you feel "um", "uh", or "like" forming.',
          `Your filler rate (${metric.valueDisplay}) exceeded the ${metric.targetDisplay} target; insert silent 0.5s pauses at clause transitions to lower hesitation density.`
        ),
        goal: `Stay within 0–${config.targetFillersPerMin} filler words per minute.`,
      };
    case 'pace':
      return metric.rawNumericValue > config.idealPaceRange[1]
        ? {
            metricId: 'pace',
            issue: 'Slow down rushing transitions',
            tip: styleWrap(
              coachingStyle,
              'Your ideas are strong—give your audience room to enjoy them by taking a steady breath at the end of each key point.',
              'Slow down between points. Stop for one full breath after every main takeaway.',
              `Measured pace (${metric.valueDisplay}) sits above the ${metric.targetDisplay} target; adding brief clause-end pauses will bring WPM down.`
            ),
            goal: `Maintain a steady ${config.idealPaceRange[0]}–${config.idealPaceRange[1]} WPM.`,
          }
        : {
            metricId: 'pace',
            issue: 'Pick up speaking momentum',
            tip: styleWrap(
              coachingStyle,
              'You sound composed—try connecting clauses a touch more briskly as if sharing an exciting point with a friend.',
              'Pick up the tempo slightly. Link phrases cleanly without trailing off between clauses.',
              `Measured pace (${metric.valueDisplay}) falls below the ${metric.targetDisplay} target; reducing inter-clause latency raises WPM.`
            ),
            goal: `Bring pace up into ${config.idealPaceRange[0]}–${config.idealPaceRange[1]} WPM.`,
          };
    case 'duration':
      return metric.rawNumericValue > config.targetDurationSeconds
        ? {
            metricId: 'duration',
            issue: 'Tighten presentation timing',
            tip: styleWrap(
              coachingStyle,
              'Great depth—try trimming one secondary example so your closing takeaway lands comfortably inside your time limit.',
              'Cut one secondary example to finish within your target time.',
              `Elapsed time (${metric.valueDisplay}) exceeded the ${metric.targetDisplay} window; trimming ~${Math.abs(Math.round(metric.rawNumericValue - config.targetDurationSeconds))}s aligns timing.`
            ),
            goal: `Finish within ±5% of ${formatTime(config.targetDurationSeconds)}.`,
          }
        : {
            metricId: 'duration',
            issue: 'Flesh out key points to hit target time',
            tip: styleWrap(
              coachingStyle,
              'Solid core message—add one concrete example or brief takeaway explanation to fill your time window naturally.',
              'Expand one key point with a concrete example to reach your target time.',
              `Elapsed time (${metric.valueDisplay}) is shorter than ${metric.targetDisplay}; adding ~${Math.abs(Math.round(config.targetDurationSeconds - metric.rawNumericValue))}s of detail closes the gap.`
            ),
            goal: `Reach within ±5% of ${formatTime(config.targetDurationSeconds)}.`,
          };
    case 'pauses':
      return {
        metricId: 'pauses',
        issue: `Shorten hesitant pauses over ${config.targetMaxPauseSeconds}s`,
        tip: styleWrap(
          coachingStyle,
          `Natural 0.5–${config.targetMaxPauseSeconds}s pauses work well for you—keep a brief cue card of transition phrases so silences stay smooth and purposeful.`,
          `Shorten pauses past ${config.targetMaxPauseSeconds}s by keeping transition phrases ready at hand.`,
          `Detected ${metric.valueDisplay} beyond the ${config.targetMaxPauseSeconds}s natural threshold; pre-cueing transitions narrows pause variance.`
        ),
        goal: `Keep pauses within the natural 0.5–${config.targetMaxPauseSeconds}s range.`,
      };
    case 'repetition':
      return {
        metricId: 'repetition',
        issue: 'Reduce repeated words & false starts',
        tip: styleWrap(
          coachingStyle,
          'When a sentence starts awkwardly, give yourself a gentle silent beat instead of restarting the opening words.',
          'Stop restarting phrases mid-sentence. Pause briefly and say the sentence once cleanly.',
          `Non-intentional repetition reached ${metric.valueDisplay} (target: ${metric.targetDisplay}); a silent reset prevents duplicate opening tokens.`
        ),
        goal: 'Keep non-intentional repetition under 2% of words.',
      };
    case 'vocal_variation':
      return {
        metricId: 'vocal_variation',
        issue: 'Add natural vocal emphasis',
        tip: styleWrap(
          coachingStyle,
          'You have a clear voice—try leaning slightly into key verbs and numbers right before your main conclusion.',
          'Emphasize key verbs and numbers so your main takeaways stand out.',
          `Vocal variation scored ${metric.valueDisplay} against the ${metric.targetDisplay} target; increasing pitch/loudness contrast on key terms raises dynamism.`
        ),
        goal: `Reach a Vocal Variation score of ${config.expectedVocalDynamicMin}+.`,
      };
    default:
      return {
        metricId: metric.id,
        issue: `Improve ${metric.name}`,
        tip: styleWrap(
          coachingStyle,
          'Great effort—try rehearsing this section once more focusing specifically on this target.',
          `Rehearse this section again targeting ${metric.targetDisplay}.`,
          `${metric.name} measured ${metric.valueDisplay} versus target ${metric.targetDisplay}.`
        ),
        goal: `Meet target: ${metric.targetDisplay}.`,
      };
  }
}

export function evaluateNegotiatedGoal(
  goal: NegotiatedGoal,
  attempt: SpeechAttempt,
  config?: TalkTypeConfig
): { met: boolean; actualDisplay: string; summary: string } {
  switch (goal.metricId) {
    case 'fillers': {
      const actual = attempt.fillersPerMinute;
      const met = actual <= goal.rawTarget;
      return {
        met,
        actualDisplay: `${actual}/min`,
        summary: met
          ? `Goal met (${actual}/min vs target ${goal.targetValue})`
          : `Not met yet (${actual}/min vs target ${goal.targetValue})`,
      };
    }
    case 'pauses': {
      const actualMax = attempt.longestPauseSeconds;
      const met = actualMax <= Math.max(0.5, goal.rawTarget);
      return {
        met,
        actualDisplay: `${actualMax}s max`,
        summary: met
          ? `Goal met (longest ${actualMax}s vs target ${goal.targetValue})`
          : `Not met yet (longest ${actualMax}s vs target ${goal.targetValue})`,
      };
    }
    case 'pace': {
      const wpm = attempt.metrics.pace.rawNumericValue;
      const minWpm = config ? config.idealPaceRange[0] : goal.rawTarget - 12;
      const maxWpm = config ? config.idealPaceRange[1] : goal.rawTarget + 12;
      const met =
        Math.abs(wpm - goal.rawTarget) <= 12 || (wpm >= minWpm && wpm <= maxWpm);
      return {
        met,
        actualDisplay: `${wpm} WPM`,
        summary: met
          ? `Goal met (${wpm} WPM vs target ${goal.targetValue})`
          : `Not met yet (${wpm} WPM vs target ${goal.targetValue})`,
      };
    }
    case 'repetition': {
      const rep = attempt.metrics.repetition.rawNumericValue;
      const met = rep <= goal.rawTarget;
      return {
        met,
        actualDisplay: `${rep}%`,
        summary: met
          ? `Goal met (${rep}% vs target ${goal.targetValue})`
          : `Not met yet (${rep}% vs target ${goal.targetValue})`,
      };
    }
    case 'vocal_variation': {
      const vocal = attempt.vocalDynamicScore;
      const met = vocal >= goal.rawTarget;
      return {
        met,
        actualDisplay: `${vocal}/100`,
        summary: met
          ? `Goal met (${vocal}/100 vs target ${goal.targetValue})`
          : `Not met yet (${vocal}/100 vs target ${goal.targetValue})`,
      };
    }
    case 'duration': {
      const actual = attempt.audioDuration;
      const tolerance = Math.max(5, goal.rawTarget * 0.08);
      const met = Math.abs(actual - goal.rawTarget) <= tolerance;
      return {
        met,
        actualDisplay: formatTime(actual),
        summary: met
          ? `Goal met (${formatTime(actual)} vs target ${goal.targetValue})`
          : `Not met yet (${formatTime(actual)} vs target ${goal.targetValue})`,
      };
    }
    default:
      return { met: false, actualDisplay: '', summary: 'Goal pending' };
  }
}

export interface WhatIfOverrides {
  fillersRemovedCount: number;
  simulatedLongestPauseSeconds: number;
  simulatedWpm: number;
}

export interface WhatIfResult {
  overallScore: number;
  paceScore: number;
  fillerScore: number;
  pauseScore: number;
  simulatedFillersPerMin: number;
  simulatedFillersCount: number;
}

export function computeWhatIfScore(
  attempt: SpeechAttempt,
  config: TalkTypeConfig,
  overrides: WhatIfOverrides
): WhatIfResult {
  // Pace sub-score (same rules as computeSpeechScores)
  const actualPace = Math.max(40, Math.round(overrides.simulatedWpm));
  const minIdealPace = config.idealPaceRange[0];
  const maxIdealPace = config.idealPaceRange[1];
  const paceMid = (minIdealPace + maxIdealPace) / 2;
  const paceHalfSpan = Math.max(10, (maxIdealPace - minIdealPace) / 2);

  let paceScore = 96;
  if (actualPace >= minIdealPace && actualPace <= maxIdealPace) {
    const distFromMid = Math.abs(actualPace - paceMid);
    paceScore = Math.round(100 - (distFromMid / paceHalfSpan) * 6);
  } else if (actualPace >= minIdealPace - 20 && actualPace < minIdealPace) {
    paceScore = Math.max(66, Math.round(84 - (minIdealPace - actualPace) * 0.9));
  } else if (actualPace > maxIdealPace && actualPace <= maxIdealPace + 12) {
    paceScore = Math.max(66, Math.round(84 - (actualPace - maxIdealPace) * 1.5));
  } else if (actualPace < minIdealPace - 20) {
    paceScore = Math.max(25, Math.round(64 - (minIdealPace - 20 - actualPace) * 0.9));
  } else {
    paceScore = Math.max(25, Math.round(64 - (actualPace - (maxIdealPace + 12)) * 0.9));
  }

  // Fillers sub-score
  const remainingFillers = Math.max(0, attempt.fillersCount - Math.max(0, overrides.fillersRemovedCount));
  const durationMin = Math.max(0.25, attempt.audioDuration / 60);
  const simulatedFillersPerMin = Number((remainingFillers / durationMin).toFixed(1));
  const idealFillerMax = Math.max(0.5, config.targetFillersPerMin);
  const warnFillerMax = idealFillerMax + 2.0;

  let fillerScore = 98;
  if (simulatedFillersPerMin <= idealFillerMax) {
    fillerScore = Math.max(85, Math.round(100 - (simulatedFillersPerMin / idealFillerMax) * 15));
  } else if (simulatedFillersPerMin <= warnFillerMax) {
    fillerScore = Math.max(60, Math.round(82 - (simulatedFillersPerMin - idealFillerMax) * 10));
  } else {
    fillerScore = Math.max(20, Math.round(58 - (simulatedFillersPerMin - warnFillerMax) * 7));
  }

  // Pauses sub-score (simulate shortening the longest pause and updating pauses exceeding threshold)
  const maxNaturalPause = config.targetMaxPauseSeconds || 2.0;
  const origPauses = attempt.pauses || [];
  const origLongest = attempt.longestPauseSeconds;
  const simulatedLongest = Math.max(0.5, Number(overrides.simulatedLongestPauseSeconds.toFixed(1)));
  // Any pause taller than simulatedLongest gets capped at simulatedLongest in this what-if simulation
  const simPauses = origPauses.map((p) => ({
    ...p,
    duration: Math.min(p.duration, simulatedLongest),
  }));
  const longPausesOverThreshold = simPauses.filter((p) => p.duration > maxNaturalPause).length;
  const longPausesOver3s = simPauses.filter((p) => p.duration > maxNaturalPause + 1.0).length;
  const effectiveLongest = origPauses.length > 0 ? Math.min(origLongest, simulatedLongest) : simulatedLongest;

  let pauseScore = 96;
  if (longPausesOverThreshold === 0) {
    pauseScore = 96;
  } else if (
    longPausesOver3s >= 2 ||
    (longPausesOver3s === 1 && effectiveLongest > maxNaturalPause + 2.2)
  ) {
    pauseScore = Math.max(
      25,
      Math.round(62 - longPausesOver3s * 10 - (effectiveLongest - (maxNaturalPause + 1)) * 6)
    );
  } else {
    pauseScore = Math.max(
      62,
      Math.round(84 - longPausesOverThreshold * 5 - Math.max(0, effectiveLongest - maxNaturalPause) * 8)
    );
  }

  const durationScore = attempt.metrics.duration.score;
  const vocalScore = attempt.metrics.vocalVariation.score;
  const repeatScore = attempt.metrics.repetition.score;

  const overallScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        paceScore * 0.2 +
          fillerScore * 0.2 +
          durationScore * 0.18 +
          pauseScore * 0.16 +
          vocalScore * 0.14 +
          repeatScore * 0.12
      )
    )
  );

  return {
    overallScore,
    paceScore,
    fillerScore,
    pauseScore,
    simulatedFillersPerMin,
    simulatedFillersCount: remainingFillers,
  };
}

export function recomputeAttemptWithConfig(
  attempt: SpeechAttempt,
  config: TalkTypeConfig,
  coachingStyle: CoachingStyle = 'encouraging'
): SpeechAttempt {
  const synthAudio: AudioAnalysisResult = {
    durationSeconds: attempt.audioDuration,
    pauses: attempt.pauses || [],
    longestPauseSeconds: attempt.longestPauseSeconds,
    totalLongPauses: attempt.totalLongPauses,
    averagePauseSeconds: attempt.averagePauseSeconds ?? 0,
    naturalPausesCount: attempt.naturalPausesCount ?? 0,
    warningPausesCount: attempt.warningPausesCount ?? 0,
    longPausesOver3sCount: attempt.longPausesOver3sCount ?? 0,
    vocalDynamicScore: attempt.vocalDynamicScore,
    volumeStdDev: 0,
    pitchVariationHz: attempt.pitchVariationHz,
    pitchVariationScore: attempt.pitchVariationScore ?? attempt.vocalDynamicScore,
    loudnessVariationScore: attempt.loudnessVariationScore ?? attempt.vocalDynamicScore,
    vocalEmphasisScore: attempt.vocalEmphasisScore ?? attempt.vocalDynamicScore,
    waveformPeaks: attempt.waveformPeaks || [],
    maxRms: 0.1,
  };

  const synthText: TextAnalysisResult = {
    wordCount: attempt.wordCount,
    wordsPerMinute: attempt.metrics.pace.rawNumericValue,
    fillersCount: attempt.fillersCount,
    fillersPerMinute: attempt.fillersPerMinute,
    fillerList: attempt.fillerList || [],
    repetitionsCount: attempt.repetitionsCount,
    repetitionList: attempt.repetitionList || [],
    falseStartsCount: attempt.falseStartsCount ?? 0,
    falseStartList: attempt.falseStartList ?? [],
    repeatedPhrasesCount: attempt.repeatedPhrasesCount ?? 0,
    repeatedPhraseList: attempt.repeatedPhraseList ?? [],
    intentionalRepetitionsCount: attempt.intentionalRepetitionsCount ?? 0,
    repetitionPercentage:
      attempt.repetitionPercentage ?? attempt.metrics.repetition.rawNumericValue,
    repeatedWordStats: attempt.repeatedWordStats || [],
    highlightSpans: attempt.highlightSpans || [],
  };

  const result = computeSpeechScores(config, synthAudio, synthText, coachingStyle);
  return {
    ...attempt,
    metrics: result.metrics,
    overallScore: result.overallScore,
    weakestMetricIds: result.weakestMetricIds,
    topCoachingTips: result.defaultCoachingTips,
  };
}
