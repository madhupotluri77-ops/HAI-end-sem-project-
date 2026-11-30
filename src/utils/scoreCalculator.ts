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

  // 2. SPEAKING PACE METRIC (Ideal: 120-150 WPM, Warning: 100-119 or 151-160, Needs attention: <100 or >160)
  const actualPace = text.wordsPerMinute;
  const minIdealPace = 120;
  const maxIdealPace = 150;

  let paceScore = 96;
  let paceStatus: MetricEvaluation['status'] = 'green';
  let paceDeviation = 0;
  let paceFeedback = 'Your speaking pace is clear, natural, and easy for listeners to follow.';

  if (actualPace >= minIdealPace && actualPace <= maxIdealPace) {
    const distFromMid = Math.abs(actualPace - 135);
    paceScore = Math.round(100 - (distFromMid / 15) * 6);
    paceStatus = 'green';
    paceDeviation = 0;
    paceFeedback = 'Your speaking pace is clear, natural, and easy for listeners to follow.';
  } else if (actualPace >= 100 && actualPace <= 119) {
    const diff = 120 - actualPace;
    paceDeviation = Number(((diff / 135) * 100).toFixed(1));
    paceScore = Math.max(66, Math.round(84 - diff * 0.9));
    paceStatus = 'amber';
    paceFeedback =
      'Your speaking pace is slightly slow. Try speaking more naturally and confidently.';
  } else if (actualPace >= 151 && actualPace <= 160) {
    const diff = actualPace - 150;
    paceDeviation = Number(((diff / 135) * 100).toFixed(1));
    paceScore = Math.max(66, Math.round(84 - diff * 1.5));
    paceStatus = 'amber';
    paceFeedback =
      'Your speaking pace is slightly fast. Pause briefly after key points so ideas land.';
  } else if (actualPace < 100) {
    const diff = 120 - actualPace;
    paceDeviation = Number(((diff / 135) * 100).toFixed(1));
    paceScore = Math.max(25, Math.round(64 - (100 - actualPace) * 0.9));
    paceStatus = 'red';
    paceFeedback =
      'Your speaking pace is noticeably slow. Keep momentum moving naturally between points.';
  } else {
    // > 160
    const diff = actualPace - 150;
    paceDeviation = Number(((diff / 135) * 100).toFixed(1));
    paceScore = Math.max(25, Math.round(64 - (actualPace - 160) * 0.9));
    paceStatus = 'red';
    paceFeedback =
      'Your speaking pace is too fast. Slow down and breathe at sentence boundaries for clarity.';
  }

  const paceMetric: MetricEvaluation = {
    id: 'pace',
    name: 'Speaking Pace',
    valueDisplay: `${actualPace} WPM`,
    rawNumericValue: actualPace,
    targetDisplay: '120 – 150 WPM',
    status: paceStatus,
    score: paceScore,
    deviationPercent: paceDeviation,
    feedbackLabel: paceFeedback,
    shortSummary: `${actualPace} words/min (ideal: 120–150 WPM)`,
    details: `You spoke ${text.wordCount} words at ${actualPace} words per minute. Ideal range is 120–150 WPM; 100–119 or 151–160 WPM needs slight adjustment.`,
    subMetrics: [
      { label: 'Speed', value: `${actualPace} WPM` },
      { label: 'Total Words', value: `${text.wordCount}` },
    ],
  };

  // 3. FILLER WORDS METRIC (Ideal: 0-2/min, Warning: 2-4/min, Needs attention: >4/min)
  const fillersCount = text.fillersCount;
  const fillersPerMin = text.fillersPerMinute;

  let fillerScore = 98;
  let fillerStatus: MetricEvaluation['status'] = 'green';
  let fillerDeviation = 0;
  let fillerFeedback = 'Clean delivery with minimal filler words.';

  if (fillersPerMin <= 2.0) {
    fillerScore = Math.max(85, Math.round(100 - fillersPerMin * 7.5));
    fillerStatus = 'green';
    fillerDeviation = 0;
    fillerFeedback =
      fillersCount === 0
        ? 'Zero filler words detected—crisp and confident delivery.'
        : `Within ideal range (${fillersPerMin}/min).`;
  } else if (fillersPerMin <= 4.0) {
    fillerDeviation = Number((((fillersPerMin - 2.0) / 2.0) * 40).toFixed(1));
    fillerScore = Math.max(60, Math.round(82 - (fillersPerMin - 2.0) * 10));
    fillerStatus = 'amber';
    fillerFeedback = `Moderate filler rate (${fillersPerMin}/min). Try replacing fillers with silent pauses.`;
  } else {
    fillerDeviation = Number((((fillersPerMin - 2.0) / 2.0) * 65).toFixed(1));
    fillerScore = Math.max(20, Math.round(58 - (fillersPerMin - 4.0) * 7));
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
    targetDisplay: '0 – 2 / min',
    status: fillerStatus,
    score: fillerScore,
    deviationPercent: fillerDeviation,
    feedbackLabel: fillerFeedback,
    shortSummary: `${fillersCount} fillers (${fillersPerMin}/min)`,
    details: `Detected ${fillersCount} filler words (${fillersPerMin}/min). Breakdown: ${fillerBreakdownText}.`,
    subMetrics: text.fillerList.slice(0, 4).map((f) => ({
      label: `"${f.word}"`,
      value: `${f.count}×`,
    })),
  };

  // 4. REPEATED WORDS & PHRASES METRIC (Ideal: 0-2%, Warning: 2-4%, Needs attention: >4%)
  const repetitionPct = text.repetitionPercentage;
  const falseStartsCount = text.falseStartsCount;
  const repeatedPhrasesCount = text.repeatedPhrasesCount;
  const repeatedWordsUniqueCount = text.repeatedWordStats.length;

  let repeatScore = 98;
  let repeatStatus: MetricEvaluation['status'] = 'green';
  let repeatDeviation = 0;
  let repeatFeedback = 'Smooth fluency with varied phrasing.';

  if (repetitionPct <= 2.0) {
    repeatScore = Math.max(85, Math.round(100 - repetitionPct * 7));
    repeatStatus = 'green';
    repeatDeviation = 0;
    repeatFeedback =
      text.intentionalRepetitionsCount > 0
        ? `Low non-intentional repetition (${repetitionPct}%). Intentional emphasis was not penalized.`
        : `Low repetition (${repetitionPct}% of words).`;
  } else if (repetitionPct <= 4.0) {
    repeatDeviation = Number((((repetitionPct - 2.0) / 2.0) * 45).toFixed(1));
    repeatScore = Math.max(60, Math.round(82 - (repetitionPct - 2.0) * 10));
    repeatStatus = 'amber';
    repeatFeedback = `${repetitionPct}% repetition rate. Watch false starts and overused words.`;
  } else {
    repeatDeviation = Number((((repetitionPct - 2.0) / 2.0) * 70).toFixed(1));
    repeatScore = Math.max(20, Math.round(58 - (repetitionPct - 4.0) * 6));
    repeatStatus = 'red';
    repeatFeedback = `High repetition (${repetitionPct}%). Multiple stammers or repeated words/phrases detected.`;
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
    shortSummary: `${repeatedWordsUniqueCount} words • ${repeatedPhrasesCount} phrases • ${falseStartsCount} false starts`,
    details: `Non-intentional repetition accounts for ${repetitionPct}% of spoken words (${repeatedWordsUniqueCount} repeated words, ${repeatedPhrasesCount} repeated phrases, ${falseStartsCount} false starts).${
      text.intentionalRepetitionsCount > 0
        ? ` ${text.intentionalRepetitionsCount} intentional emphasis pattern(s) excluded from penalty.`
        : ''
    }`,
    subMetrics: [
      { label: 'Repeated Words', value: `${repeatedWordsUniqueCount}` },
      { label: 'Repeated Phrases', value: `${repeatedPhrasesCount}` },
      { label: 'False Starts', value: `${falseStartsCount}` },
    ],
  };

  // 5. PAUSES METRIC (Natural: 0.5-2s [not penalized], Warning: 2-3s, Needs attention: frequent >3s)
  const longestPause = audio.longestPauseSeconds;
  const averagePause = audio.averagePauseSeconds;
  const longPausesOver2s = audio.totalLongPauses; // >2s
  const longPausesOver3s = audio.longPausesOver3sCount; // >3s
  const naturalPauses = audio.naturalPausesCount; // 0.5-2s

  let pauseScore = 96;
  let pauseStatus: MetricEvaluation['status'] = 'green';
  let pauseDeviation = 0;
  let pauseFeedback =
    naturalPauses > 0
      ? `${naturalPauses} natural pause${naturalPauses === 1 ? '' : 's'} (0.5–2s) supporting clear pacing.`
      : 'Smooth pacing with no disruptive silences.';

  if (longPausesOver2s === 0) {
    pauseScore = 96;
    pauseStatus = 'green';
    pauseDeviation = 0;
  } else if (longPausesOver3s >= 2 || (longPausesOver3s === 1 && longestPause > 4.2)) {
    pauseDeviation = Number((35 + longPausesOver3s * 22 + (longestPause - 3) * 10).toFixed(1));
    pauseScore = Math.max(25, Math.round(62 - longPausesOver3s * 10 - (longestPause - 3) * 6));
    pauseStatus = 'red';
    pauseFeedback = `Frequent or extended pauses over 3s detected (longest: ${longestPause}s).`;
  } else {
    // Warning: 2-3s pauses or single mild >3s pause
    pauseDeviation = Number((18 + longPausesOver2s * 10 + Math.max(0, longestPause - 2) * 12).toFixed(1));
    pauseScore = Math.max(62, Math.round(84 - longPausesOver2s * 5 - Math.max(0, longestPause - 2) * 8));
    pauseStatus = 'amber';
    pauseFeedback = `${longPausesOver2s} pause${longPausesOver2s === 1 ? '' : 's'} over 2s (longest: ${longestPause}s). Keep transitions crisp.`;
  }

  const pauseMetric: MetricEvaluation = {
    id: 'pauses',
    name: 'Pauses',
    valueDisplay: `${longPausesOver2s} long (${longestPause}s max)`,
    rawNumericValue: longPausesOver2s,
    targetDisplay: '0.5–2s natural',
    status: pauseStatus,
    score: pauseScore,
    deviationPercent: pauseDeviation,
    feedbackLabel: pauseFeedback,
    shortSummary: `${longPausesOver2s} long (>2s) • avg ${averagePause}s • max ${longestPause}s`,
    details: `Natural pauses (0.5–2s) are healthy and not penalized (${naturalPauses} detected). Long pauses (>2s): ${longPausesOver2s} (${longPausesOver3s} over 3s). Average pause: ${averagePause}s. Longest pause: ${longestPause}s.`,
    subMetrics: [
      { label: 'Long (>2s)', value: `${longPausesOver2s}` },
      { label: 'Avg Pause', value: `${averagePause}s` },
      { label: 'Longest', value: `${longestPause}s` },
    ],
  };

  // 6. VOCAL VARIATION METRIC (Ideal: 75-100, Warning: 50-74, Needs attention: <50)
  const vocalScore = audio.vocalDynamicScore;
  let vocalStatus: MetricEvaluation['status'] = 'green';
  let vocalDeviation = 0;
  let vocalFeedback = 'Natural pitch, loudness, and emphasis keep listeners engaged.';

  if (vocalScore >= 75) {
    vocalStatus = 'green';
    vocalDeviation = 0;
    vocalFeedback = 'Balanced pitch, loudness variation, and natural vocal emphasis.';
  } else if (vocalScore >= 50) {
    vocalStatus = 'amber';
    vocalDeviation = Number(((75 - vocalScore) * 1.4).toFixed(1));
    vocalFeedback =
      'Slightly even tone. Try gently emphasizing key verbs and numbers without forcing unnatural voice swings.';
  } else {
    vocalStatus = 'red';
    vocalDeviation = Number(((75 - vocalScore) * 2.0).toFixed(1));
    vocalFeedback =
      'Delivery sounds monotone. Pause briefly before main points and lean slightly into important words naturally.';
  }

  const vocalMetric: MetricEvaluation = {
    id: 'vocal_variation',
    name: 'Vocal Variation',
    valueDisplay: `${vocalScore}/100`,
    rawNumericValue: vocalScore,
    targetDisplay: '75 – 100',
    status: vocalStatus,
    score: vocalScore,
    deviationPercent: vocalDeviation,
    feedbackLabel: vocalFeedback,
    shortSummary: `Pitch ${audio.pitchVariationScore}/100 • Loudness ${audio.loudnessVariationScore}/100 • Emphasis ${audio.vocalEmphasisScore}/100`,
    details: `Evaluated pitch spread (~${audio.pitchVariationHz} Hz, score ${audio.pitchVariationScore}/100), loudness dynamics (${audio.loudnessVariationScore}/100), and natural vocal emphasis (${audio.vocalEmphasisScore}/100). Aim for 75+ through natural emphasis on key takeaways rather than exaggerated tone shifts.`,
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

function generateDeterministicTip(
  metric: MetricEvaluation,
  config: TalkTypeConfig
): CoachingTip {
  switch (metric.id) {
    case 'fillers':
      return {
        metricId: 'fillers',
        issue: 'Reduce filler words',
        tip: 'Whenever you feel an "um", "uh", or "like" coming, close your lips and take a silent half-second breath instead.',
        goal: 'Stay within 0–2 filler words per minute.',
      };
    case 'pace':
      return metric.rawNumericValue > 150
        ? {
            metricId: 'pace',
            issue: 'Slow down rushing transitions',
            tip: 'Insert a clear breath at the end of each key point so your audience has time to absorb your message.',
            goal: 'Maintain a steady 120–150 WPM.',
          }
        : {
            metricId: 'pace',
            issue: 'Pick up speaking momentum',
            tip: 'Your speaking pace is slightly slow. Connect clauses smoothly and speak as if explaining directly to an engaged peer.',
            goal: 'Bring pace up into 120–150 WPM.',
          };
    case 'duration':
      return metric.rawNumericValue > config.targetDurationSeconds
        ? {
            metricId: 'duration',
            issue: 'Tighten presentation timing',
            tip: 'Trim one secondary example so your closing takeaway lands cleanly within your time window.',
            goal: `Finish within ±5% of ${formatTime(config.targetDurationSeconds)}.`,
          }
        : {
            metricId: 'duration',
            issue: 'Flesh out key points to hit target time',
            tip: 'Add one concrete example or briefly explain why your findings matter to reach your target duration naturally.',
            goal: `Reach within ±5% of ${formatTime(config.targetDurationSeconds)}.`,
          };
    case 'pauses':
      return {
        metricId: 'pauses',
        issue: 'Shorten hesitant pauses over 2s',
        tip: 'Natural 0.5–2s pauses are great—keep a brief cue card of transition phrases so pauses never stretch past 3 seconds.',
        goal: 'Keep pauses within the natural 0.5–2s range.',
      };
    case 'repetition':
      return {
        metricId: 'repetition',
        issue: 'Reduce repeated words & false starts',
        tip: 'If you stumble at the start of a sentence, pause silently for half a second instead of repeating the opening words.',
        goal: 'Keep non-intentional repetition under 2% of words.',
      };
    case 'vocal_variation':
      return {
        metricId: 'vocal_variation',
        issue: 'Add natural vocal emphasis',
        tip: 'Avoid artificial voice swings—simply lean slightly into key verbs and numbers while pausing briefly before your main conclusion.',
        goal: 'Reach a Vocal Variation score of 75+.',
      };
    default:
      return {
        metricId: metric.id,
        issue: `Improve ${metric.name}`,
        tip: 'Rehearse this section once more focusing specifically on this target.',
        goal: `Meet target: ${metric.targetDisplay}.`,
      };
  }
}
