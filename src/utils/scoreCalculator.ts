import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { MetricEvaluation, CoachingTip, SpeechAttempt } from '../types/speech';
import { AudioAnalysisResult } from './audioAnalysis';
import { TextAnalysisResult } from './textAnalysis';

export interface ScoreCalculationResult {
  metrics: SpeechAttempt['metrics'];
  overallScore: number;
  weakestMetricIds: [string, string];
  defaultCoachingTips: CoachingTip[];
}

export function computeSpeechScores(
  config: TalkTypeConfig,
  audio: AudioAnalysisResult,
  text: TextAnalysisResult
): ScoreCalculationResult {
  // 1. DURATION METRIC
  const actualDuration = audio.durationSeconds;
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

  if (fillersPerMin <= 1.0) {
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
    fillerDeviation = ((fillersPerMin - targetFillersPerMin) / targetFillersPerMin) * 80;
    fillerScore = Math.max(62, Math.round(82 - fillerDeviation * 0.4));
    fillerStatus = 'amber';
    fillerFeedback = 'Noticeable fillers';
  } else {
    fillerDeviation = ((fillersPerMin - targetFillersPerMin) / targetFillersPerMin) * 100;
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

  // 4. REPEATED WORDS / PHRASES METRIC
  const repeatsCount = text.repetitionsCount;
  const topRepeatedCrutch = text.repeatedWordStats.filter((r) => r.isCrutchWord || r.count >= 3);
  const crutchCount = topRepeatedCrutch.reduce((acc, r) => acc + r.count, 0);

  let repeatScore = 100;
  let repeatStatus: MetricEvaluation['status'] = 'green';
  let repeatDeviation = 0;
  let repeatFeedback = 'Clean vocabulary & continuity';

  if (repeatsCount === 0 && topRepeatedCrutch.length <= 1) {
    repeatScore = 100;
    repeatStatus = 'green';
    repeatDeviation = 0;
    repeatFeedback = 'Zero false starts, varied vocabulary';
  } else if (repeatsCount <= 1 && topRepeatedCrutch.length <= 2) {
    repeatScore = 85;
    repeatStatus = 'green';
    repeatDeviation = 12;
    repeatFeedback = 'Minor word repetition';
  } else if (repeatsCount <= 2 || topRepeatedCrutch.length <= 4) {
    repeatScore = 70;
    repeatStatus = 'amber';
    repeatDeviation = 32;
    repeatFeedback = `${repeatsCount > 0 ? `${repeatsCount} false starts, ` : ''}${topRepeatedCrutch.length} words repeatedly used`;
  } else {
    repeatScore = Math.max(30, 70 - (repeatsCount * 12 + (topRepeatedCrutch.length - 3) * 8));
    repeatStatus = 'red';
    repeatDeviation = 45 + repeatsCount * 15 + topRepeatedCrutch.length * 6;
    repeatFeedback = `Repetitive words & stammers detected`;
  }

  const topWordsList = text.repeatedWordStats.slice(0, 3).map((w) => `"${w.word}" (${w.count}x)`).join(', ');

  const repeatMetric: MetricEvaluation = {
    id: 'repetition',
    name: 'Repeated words & phrases',
    valueDisplay: `${repeatsCount} false starts • ${text.repeatedWordStats.length} repeated words`,
    rawNumericValue: repeatsCount + text.repeatedWordStats.length,
    targetDisplay: '0 – 1 repeats',
    status: repeatStatus,
    score: repeatScore,
    deviationPercent: repeatDeviation,
    feedbackLabel: repeatFeedback,
    shortSummary: topWordsList ? `Frequently used: ${topWordsList}` : 'Clean phrasing with minimal repetition',
    details: repeatsCount === 0 && text.repeatedWordStats.length === 0
      ? 'Clean verbal continuity with no false starts or overused crutch words.'
      : `Identified ${repeatsCount} immediate repetitions${text.repetitionList.length > 0 ? ` (${text.repetitionList.slice(0, 2).join(', ')})` : ''} and ${text.repeatedWordStats.length} repeatedly used words${topWordsList ? ` including ${topWordsList}` : ''}. Click "Inspect Repeated Words" to see every occurrence.`,
  };

  // 5. PAUSES METRIC
  const longestPause = audio.longestPauseSeconds;
  const longPausesCount = audio.totalLongPauses;
  const maxAllowedPause = config.targetMaxPauseSeconds;

  let pauseScore = 95;
  let pauseStatus: MetricEvaluation['status'] = 'green';
  let pauseDeviation = 0;
  let pauseFeedback = 'Natural pause cadence';

  if (longestPause <= maxAllowedPause) {
    pauseScore = 95;
    pauseStatus = 'green';
    pauseDeviation = 0;
    pauseFeedback = 'Good pacing breaks';
  } else if (longestPause <= maxAllowedPause + 1.2) {
    pauseDeviation = ((longestPause - maxAllowedPause) / maxAllowedPause) * 60;
    pauseScore = Math.max(65, Math.round(85 - pauseDeviation * 0.4));
    pauseStatus = 'amber';
    pauseFeedback = `Longest pause: ${longestPause}s`;
  } else {
    pauseDeviation = ((longestPause - maxAllowedPause) / maxAllowedPause) * 100;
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

  // 6. VOCAL VARIATION METRIC
  const vocalScore = audio.vocalDynamicScore;
  let vocalStatus: MetricEvaluation['status'] = 'green';
  let vocalDeviation = 0;
  let vocalFeedback = 'Engaging & dynamic';

  if (vocalScore >= 75) {
    vocalStatus = 'green';
    vocalDeviation = 0;
    vocalFeedback = 'Expressive intonation';
  } else if (vocalScore >= 55) {
    vocalStatus = 'amber';
    vocalDeviation = (75 - vocalScore) * 1.5;
    vocalFeedback = 'Moderate inflection';
  } else {
    vocalStatus = 'red';
    vocalDeviation = (75 - vocalScore) * 2.2;
    vocalFeedback = 'Flat or monotone tone';
  }

  const vocalMetric: MetricEvaluation = {
    id: 'vocal_variation',
    name: 'Vocal variation',
    valueDisplay: `${vocalScore}/100`,
    rawNumericValue: vocalScore,
    targetDisplay: 'Score > 75',
    status: vocalStatus,
    score: vocalScore,
    deviationPercent: vocalDeviation,
    feedbackLabel: vocalFeedback,
    shortSummary: `${vocalFeedback} (${audio.pitchVariationHz}Hz pitch spread)`,
    details: `Measured volume dynamic range and pitch modulation (~${audio.pitchVariationHz} Hz variance). Energetic speakers score above 75.`,
  };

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
  const weightedSum =
    paceScore * 0.22 +
    fillerScore * 0.22 +
    durationScore * 0.18 +
    pauseScore * 0.16 +
    vocalScore * 0.12 +
    repeatScore * 0.10;

  const overallScore = Math.max(15, Math.min(100, Math.round(weightedSum)));

  // CHOOSE THE TWO METRICS FURTHEST FROM TARGETS IN CODE (strictly code-based)
  const candidateList = [
    durationMetric,
    paceMetric,
    fillerMetric,
    repeatMetric,
    pauseMetric,
    vocalMetric,
  ];

  // Sort by deviationPercent descending (or 100 - score descending)
  candidateList.sort((a, b) => {
    // Primary sort: deviationPercent
    if (b.deviationPercent !== a.deviationPercent) {
      return b.deviationPercent - a.deviationPercent;
    }
    // Secondary sort: lower score
    return a.score - b.score;
  });

  const weakestMetricIds: [string, string] = [candidateList[0].id, candidateList[1].id];

  // Generate deterministic coaching tips for the two weakest metrics
  const defaultCoachingTips: CoachingTip[] = [
    generateDeterministicTip(candidateList[0], config),
    generateDeterministicTip(candidateList[1], config),
  ];

  return {
    metrics,
    overallScore,
    weakestMetricIds,
    defaultCoachingTips,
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
        issue: 'Repeated words and false starts',
        tip: 'If you stumble on a word, simply pause silently instead of repeating the word immediately.',
        goal: 'Aim for zero immediate repeated phrases.',
      };
    case 'vocal_variation':
      return {
        metricId: 'vocal_variation',
        issue: 'Monotone voice delivery',
        tip: 'Emphasize key verbs and change your volume slightly when introducing new slides or ideas.',
        goal: 'Push vocal variation score above 75.',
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
