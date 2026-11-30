import {
  PitchPoint,
  SpeechAttempt,
  TranscriptWord,
} from '../types/speech';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import {
  TextAnalysisResult,
  analyzeTranscriptWords,
  buildWordsFromTranscript,
  getFlaggedRepeatedWords,
} from './textAnalysis';

export type TimelineMetricKey =
  | 'pace'
  | 'fillers'
  | 'pauses'
  | 'repetition'
  | 'vocal_variation'
  | 'duration';

export interface MappedTranscriptToken {
  wordIndex: number;
  text: string;
  clean: string;
  startIdx: number;
  endIdx: number;
  startTime: number;
  endTime: number;
}

export interface TimelineMarker {
  id: string;
  kind: 'fillers' | 'repetition' | 'pauses';
  time: number;
  endTime: number;
  label: string;
  detail: string;
  wordIndices: number[];
}

export interface PaceWindowPoint {
  index: number;
  start: number;
  end: number;
  midTime: number;
  wordCount: number;
  wpm: number;
  status: 'green' | 'amber' | 'red';
  anchorWordIndex: number;
}

/**
 * Aligns TranscriptViewer whitespace-delimited tokens with word timestamps.
 */
export function buildMappedTokens(attempt: SpeechAttempt): MappedTranscriptToken[] {
  const transcript = attempt.transcript || '';
  if (!transcript.trim()) return [];

  const totalDuration = Math.max(1, attempt.audioDuration || attempt.metrics?.duration?.rawNumericValue || 1);
  const sourceWords: TranscriptWord[] =
    attempt.words && attempt.words.length > 0
      ? attempt.words
      : buildWordsFromTranscript(transcript, totalDuration);

  const leadingMatch = transcript.match(/^\s*/);
  const leadingLen = leadingMatch ? leadingMatch[0].length : 0;
  const regex = /(\S+)(\s*)/g;
  regex.lastIndex = leadingLen;

  const tokens: MappedTranscriptToken[] = [];
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(transcript)) !== null) {
    const text = match[1];
    const startIdx = match.index;
    const endIdx = startIdx + text.length;
    const clean = text.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, '');
    const wordTiming = sourceWords[idx];

    const fallbackStart =
      sourceWords.length > 0
        ? (idx / Math.max(1, sourceWords.length)) * totalDuration
        : 0;
    const startTime =
      wordTiming && Number.isFinite(wordTiming.start)
        ? wordTiming.start
        : Number(fallbackStart.toFixed(2));
    const endTime =
      wordTiming && Number.isFinite(wordTiming.end)
        ? Math.max(startTime + 0.08, wordTiming.end)
        : Number((startTime + 0.35).toFixed(2));

    tokens.push({
      wordIndex: idx,
      text,
      clean,
      startIdx,
      endIdx,
      startTime,
      endTime,
    });
    idx += 1;
  }

  return tokens;
}

export function findNearestWordIndexAtTime(
  tokens: MappedTranscriptToken[],
  timeSeconds: number
): number | null {
  if (!tokens || tokens.length === 0) return null;

  let bestIdx = tokens[0].wordIndex;
  let bestDist = Infinity;

  for (const token of tokens) {
    const mid = (token.startTime + token.endTime) / 2;
    const dist = Math.abs(mid - timeSeconds);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = token.wordIndex;
    }
  }

  return bestIdx;
}

/**
 * Computes WPM for each 10-second window across the recording in code.
 */
export function computePaceWindows(
  attempt: SpeechAttempt,
  talkConfig: TalkTypeConfig,
  tokens: MappedTranscriptToken[],
  windowSeconds = 10
): PaceWindowPoint[] {
  const totalDuration = Math.max(
    1,
    attempt.audioDuration || attempt.metrics?.duration?.rawNumericValue || 1
  );
  if (tokens.length === 0) return [];

  const [minPace, maxPace] = talkConfig.idealPaceRange;
  const numWindows = Math.max(1, Math.ceil(totalDuration / windowSeconds));
  const windows: PaceWindowPoint[] = [];

  for (let i = 0; i < numWindows; i++) {
    const start = i * windowSeconds;
    const end = Math.min(totalDuration, (i + 1) * windowSeconds);
    const actualSpan = end - start;
    // Merge tiny trailing slice (< 2.5s) into previous window when multiple windows exist
    if (i > 0 && actualSpan < 2.5) {
      const prev = windows[windows.length - 1];
      const extraWords = tokens.filter((t) => {
        const mid = (t.startTime + t.endTime) / 2;
        return mid >= start && mid <= end + 0.05;
      });
      const mergedCount = prev.wordCount + extraWords.length;
      const mergedDur = Math.max(2, end - prev.start);
      const mergedWpm = Math.round((mergedCount / mergedDur) * 60);
      prev.end = Number(end.toFixed(1));
      prev.midTime = Number(((prev.start + prev.end) / 2).toFixed(2));
      prev.wordCount = mergedCount;
      prev.wpm = mergedWpm;
      prev.status = classifyPaceStatus(mergedWpm, minPace, maxPace);
      continue;
    }

    const inWindow = tokens.filter((t) => {
      const mid = (t.startTime + t.endTime) / 2;
      const isLast = i === numWindows - 1;
      return isLast ? mid >= start && mid <= end + 0.05 : mid >= start && mid < end;
    });

    const effectiveSpan = Math.max(2, actualSpan);
    const wpm = Math.round((inWindow.length / effectiveSpan) * 60);
    const midTime = Number(((start + end) / 2).toFixed(2));
    const anchorWordIndex =
      inWindow.length > 0
        ? inWindow[Math.floor(inWindow.length / 2)].wordIndex
        : findNearestWordIndexAtTime(tokens, midTime) ?? 0;

    windows.push({
      index: i,
      start: Number(start.toFixed(1)),
      end: Number(end.toFixed(1)),
      midTime,
      wordCount: inWindow.length,
      wpm,
      status: classifyPaceStatus(wpm, minPace, maxPace),
      anchorWordIndex,
    });
  }

  return windows;
}

function classifyPaceStatus(
  wpm: number,
  minPace: number,
  maxPace: number
): 'green' | 'amber' | 'red' {
  if (wpm >= minPace && wpm <= maxPace) return 'green';
  const diff = wpm < minPace ? minPace - wpm : wpm - maxPace;
  return diff <= 22 ? 'amber' : 'red';
}

export function extractFillerMarkers(
  attempt: SpeechAttempt,
  tokens: MappedTranscriptToken[]
): TimelineMarker[] {
  const spans = (attempt.highlightSpans || []).filter((s) => s.type === 'filler');
  return spans.map((span, idx) => {
    const overlapping = tokens.filter(
      (t) => Math.max(span.startIdx, t.startIdx) < Math.min(span.endIdx, t.endIdx)
    );
    const first = overlapping[0];
    const last = overlapping[overlapping.length - 1];
    const fallbackTime =
      attempt.transcript.length > 0
        ? (span.startIdx / attempt.transcript.length) * (attempt.audioDuration || 1)
        : 0;
    const time = first ? first.startTime : Number(fallbackTime.toFixed(2));
    const endTime = last ? last.endTime : Number((time + 0.35).toFixed(2));

    return {
      id: `filler-${idx}-${span.startIdx}`,
      kind: 'fillers',
      time,
      endTime,
      label: span.text,
      detail: 'Filler word',
      wordIndices: overlapping.map((t) => t.wordIndex),
    };
  });
}

export function extractRepeatMarkers(
  attempt: SpeechAttempt,
  tokens: MappedTranscriptToken[],
  customFillers: string[] = []
): TimelineMarker[] {
  const markers: TimelineMarker[] = [];
  const coveredWordIndices = new Set<number>();

  // 1. Immediate repetition / stammer spans
  const stammerSpans = (attempt.highlightSpans || []).filter((s) => s.type === 'repetition');
  stammerSpans.forEach((span, idx) => {
    const overlapping = tokens.filter(
      (t) => Math.max(span.startIdx, t.startIdx) < Math.min(span.endIdx, t.endIdx)
    );
    overlapping.forEach((t) => coveredWordIndices.add(t.wordIndex));
    const first = overlapping[0];
    const last = overlapping[overlapping.length - 1];
    const fallbackTime =
      attempt.transcript.length > 0
        ? (span.startIdx / attempt.transcript.length) * (attempt.audioDuration || 1)
        : 0;
    const time = first ? first.startTime : Number(fallbackTime.toFixed(2));
    const endTime = last ? last.endTime : Number((time + 0.5).toFixed(2));

    markers.push({
      id: `stammer-${idx}-${span.startIdx}`,
      kind: 'repetition',
      time,
      endTime,
      label: span.text,
      detail: 'Immediate repeat',
      wordIndices: overlapping.map((t) => t.wordIndex),
    });
  });

  // 2. Flagged vocabulary / crutch repeated words
  const flaggedWords = getFlaggedRepeatedWords(
    attempt.repeatedWordStats || [],
    attempt.wordCount,
    customFillers
  );

  for (const stat of flaggedWords) {
    const targetLower = stat.word.toLowerCase();
    tokens.forEach((token) => {
      if (token.clean !== targetLower) return;
      if (coveredWordIndices.has(token.wordIndex)) return;
      coveredWordIndices.add(token.wordIndex);
      markers.push({
        id: `repeat-${stat.word}-${token.wordIndex}`,
        kind: 'repetition',
        time: token.startTime,
        endTime: token.endTime,
        label: token.text,
        detail: stat.isCrutchWord
          ? `Crutch word (${stat.count}×)`
          : `Repeated word (${stat.count}×)`,
        wordIndices: [token.wordIndex],
      });
    });
  }

  return markers.sort((a, b) => a.time - b.time);
}

export function extractPauseMarkers(
  attempt: SpeechAttempt,
  tokens: MappedTranscriptToken[]
): TimelineMarker[] {
  return (attempt.pauses || []).map((pause, idx) => {
    const beforeIdx = findNearestWordIndexAtTime(tokens, pause.start);
    const afterIdx = findNearestWordIndexAtTime(tokens, pause.end);
    const indices: number[] = [];
    if (beforeIdx !== null) indices.push(beforeIdx);
    if (afterIdx !== null && !indices.includes(afterIdx)) indices.push(afterIdx);
    return {
      id: `pause-${idx}-${pause.start}`,
      kind: 'pauses',
      time: pause.start,
      endTime: pause.end,
      label: `${pause.duration}s pause`,
      detail: `Silence > 1s`,
      wordIndices: indices,
    };
  });
}

/**
 * Returns the pitch contour points for Vocal variation view.
 * Uses real autocorrelation contour captured during audio analysis.
 */
export function resolvePitchContour(attempt: SpeechAttempt): PitchPoint[] {
  if (attempt.hasEnoughVoicedAudio === false) return [];
  if (attempt.pitchContour && attempt.pitchContour.length > 0) {
    return attempt.pitchContour;
  }
  return [];
}

export interface TimelineRangeStats {
  start: number;
  end: number;
  durationSeconds: number;
  wordCount: number;
  wpm: number;
  fillersCount: number;
  fillersPerMinute: number;
  fillerList: { word: string; count: number }[];
  pausesCount: number;
  longestPauseSeconds: number;
  pauses: { start: number; end: number; duration: number }[];
  transcript: string;
  words: TranscriptWord[];
  wordIndices: number[];
  beforeMetrics: TextAnalysisResult;
}

/**
 * Computes verbatim stats (fillers, WPM, pauses >1s, longest pause, transcript)
 * strictly for a dragged [startSeconds, endSeconds] range on the timeline.
 */
export function computeTimelineRangeStats(
  attempt: SpeechAttempt,
  startSeconds: number,
  endSeconds: number,
  customFillers: string[] = []
): TimelineRangeStats {
  const totalDuration = Math.max(
    1,
    attempt.audioDuration || attempt.metrics?.duration?.rawNumericValue || 1
  );
  const start = Math.max(0, Math.min(startSeconds, endSeconds));
  const end = Math.min(totalDuration, Math.max(startSeconds, endSeconds));
  const durationSeconds = Number(Math.max(0.5, end - start).toFixed(1));

  const tokens = buildMappedTokens(attempt);
  const sourceWords: TranscriptWord[] =
    attempt.words && attempt.words.length > 0
      ? attempt.words
      : buildWordsFromTranscript(attempt.transcript, totalDuration);

  const selectedTokens = tokens.filter((t) => {
    const mid = (t.startTime + t.endTime) / 2;
    return mid >= start && mid <= end;
  });

  const wordIndices = selectedTokens.map((t) => t.wordIndex);
  const sliceWords: TranscriptWord[] = selectedTokens.map((t) => {
    const orig = sourceWords[t.wordIndex];
    return {
      word: t.text,
      start: t.startTime,
      end: t.endTime,
      ...(orig?.confidence !== undefined ? { confidence: orig.confidence } : {}),
      ...(orig?.ignoreFiller ? { ignoreFiller: true } : {}),
      ...(orig?.ignoreRepetition ? { ignoreRepetition: true } : {}),
    };
  });

  const shiftedWords: TranscriptWord[] = sliceWords.map((w) => {
    const s = Math.max(0, Number((w.start - start).toFixed(3)));
    const e = Math.max(s + 0.05, Number((w.end - start).toFixed(3)));
    return {
      ...w,
      start: s,
      end: e,
    };
  });

  const rawTextAnalysis = analyzeTranscriptWords(shiftedWords, durationSeconds, customFillers);

  // Pauses > 1s overlapping or contained inside [start, end]
  const slicePauses = (attempt.pauses || []).filter((p) => {
    const pMid = (p.start + p.end) / 2;
    return pMid >= start && pMid <= end;
  });
  const pausesToUse = slicePauses.length > 0 ? slicePauses : rawTextAnalysis.pauses;
  const pausesCount = pausesToUse.length;
  const longestPauseSeconds = Number(
    pausesToUse.reduce((max, p) => Math.max(max, p.duration), 0).toFixed(2)
  );

  const wordCount = rawTextAnalysis.wordCount;
  const wpm =
    wordCount > 0 ? Math.round((wordCount / Math.max(0.5, durationSeconds)) * 60) : 0;
  const fillersPerMinute = Number(
    (rawTextAnalysis.fillersCount / Math.max(0.1, durationSeconds / 60)).toFixed(1)
  );

  const transcript = sliceWords.map((w) => w.word).join(' ').trim();

  const beforeMetrics: TextAnalysisResult = {
    ...rawTextAnalysis,
    durationSeconds,
    wordsPerMinute: wpm,
    fillersPerMinute,
    pauses: pausesToUse,
    totalLongPauses: pausesCount,
    longestPauseSeconds,
    transcript: transcript || rawTextAnalysis.transcript,
  };

  return {
    start: Number(start.toFixed(1)),
    end: Number(end.toFixed(1)),
    durationSeconds,
    wordCount,
    wpm,
    fillersCount: rawTextAnalysis.fillersCount,
    fillersPerMinute,
    fillerList: rawTextAnalysis.fillerList,
    pausesCount,
    longestPauseSeconds,
    pauses: pausesToUse,
    transcript,
    words: sliceWords,
    wordIndices,
    beforeMetrics,
  };
}

export interface BestSliceComparison {
  referenceLabel: string;
  referenceRunNumber: number;
  referenceOverallScore: number;
  bestSliceStart?: number;
  bestSliceEnd?: number;
  sectionWpm: number;
  bestWpm: number;
  wpmDelta: number;
  sectionFillersPerMin: number;
  bestFillersPerMin: number;
  fillersPerMinDelta: number;
  sectionLongestPause: number;
  bestLongestPause: number;
  longestPauseDelta: number;
  summary: string;
}

/**
 * Compares a dragged timeline section against the user's highest-scoring run
 * (and, when available, the cleanest matching-length slice inside that best run).
 */
export function computeBestSliceComparison(
  sectionStats: TimelineRangeStats,
  currentAttempt: SpeechAttempt,
  allAttempts: SpeechAttempt[] = [],
  customFillers: string[] = []
): BestSliceComparison {
  const pool = allAttempts.length > 0 ? allAttempts : [currentAttempt];
  const otherRuns = pool.filter((a) => a.id !== currentAttempt.id);
  const candidates = otherRuns.length > 0 ? otherRuns : pool;
  const bestRun = candidates.reduce((best, curr) =>
    curr.overallScore > best.overallScore ? curr : best
  );

  const isSameRun = bestRun.id === currentAttempt.id;
  const targetWindowDur = Math.max(5, Math.min(bestRun.audioDuration || 10, sectionStats.durationSeconds));

  let bestWpm = bestRun.metrics.pace.rawNumericValue;
  let bestFillersPerMin = bestRun.fillersPerMinute;
  let bestLongestPause = bestRun.longestPauseSeconds;
  let bestSliceStart: number | undefined;
  let bestSliceEnd: number | undefined;

  if ((bestRun.audioDuration || 0) > targetWindowDur + 2 && (bestRun.words?.length || 0) >= 6) {
    const step = Math.max(2, Math.round(targetWindowDur / 2));
    const maxStart = Math.max(0, bestRun.audioDuration - targetWindowDur);
    let bestWindowScore = -Infinity;

    for (let s = 0; s <= maxStart; s += step) {
      const e = Math.min(bestRun.audioDuration, s + targetWindowDur);
      const cand = computeTimelineRangeStats(bestRun, s, e, customFillers);
      if (cand.wordCount < 4) continue;
      // Score candidate window by low fillers/min, low longest pause, and steady pace near bestRun average
      const candidateQuality =
        100 -
        cand.fillersPerMinute * 12 -
        cand.longestPauseSeconds * 10 -
        Math.abs(cand.wpm - 140) * 0.25;
      if (candidateQuality > bestWindowScore) {
        bestWindowScore = candidateQuality;
        bestWpm = cand.wpm;
        bestFillersPerMin = cand.fillersPerMinute;
        bestLongestPause = cand.longestPauseSeconds;
        bestSliceStart = cand.start;
        bestSliceEnd = cand.end;
      }
    }
  }

  const wpmDelta = sectionStats.wpm - bestWpm;
  const fillersPerMinDelta = Number((sectionStats.fillersPerMinute - bestFillersPerMin).toFixed(1));
  const longestPauseDelta = Number((sectionStats.longestPauseSeconds - bestLongestPause).toFixed(1));

  const referenceLabel =
    bestSliceStart !== undefined && bestSliceEnd !== undefined
      ? `${isSameRun ? 'Your cleanest slice in this run' : `Best Run #${bestRun.attemptNumber}`} (${formatTime(bestSliceStart)}–${formatTime(bestSliceEnd)})`
      : isSameRun
      ? `Overall Run #${bestRun.attemptNumber} average`
      : `Best Run #${bestRun.attemptNumber} (${bestRun.overallScore}/100)`;

  const summaryParts: string[] = [];
  if (fillersPerMinDelta > 0.3) {
    summaryParts.push(`${fillersPerMinDelta}/min more fillers`);
  } else if (fillersPerMinDelta < -0.3) {
    summaryParts.push(`${Math.abs(fillersPerMinDelta)}/min fewer fillers`);
  }
  if (longestPauseDelta > 0.3) {
    summaryParts.push(`${longestPauseDelta}s longer max pause`);
  }
  if (Math.abs(wpmDelta) >= 12) {
    summaryParts.push(`${wpmDelta > 0 ? `+${wpmDelta}` : wpmDelta} WPM pace difference`);
  }

  const summary =
    summaryParts.length > 0
      ? `Compared with ${referenceLabel}: ${summaryParts.join(', ')}.`
      : `This section matches ${referenceLabel} closely across pace, fillers, and pauses.`;

  return {
    referenceLabel,
    referenceRunNumber: bestRun.attemptNumber,
    referenceOverallScore: bestRun.overallScore,
    bestSliceStart,
    bestSliceEnd,
    sectionWpm: sectionStats.wpm,
    bestWpm,
    wpmDelta,
    sectionFillersPerMin: sectionStats.fillersPerMinute,
    bestFillersPerMin,
    fillersPerMinDelta,
    sectionLongestPause: sectionStats.longestPauseSeconds,
    bestLongestPause,
    longestPauseDelta,
    summary,
  };
}

export interface ProblemMoment {
  id: string;
  metricId: TimelineMetricKey;
  time: number;
  startClip: number;
  endClip: number;
  label: string;
  caption: string;
  wordIndices: number[];
}

function buildClipWindow(centerTime: number, totalDuration: number): { startClip: number; endClip: number } {
  const clipDuration = Math.min(5, Math.max(1, totalDuration));
  let startClip = Math.max(0, centerTime - 2.5);
  let endClip = Math.min(totalDuration, startClip + clipDuration);
  if (endClip - startClip < clipDuration) {
    startClip = Math.max(0, endClip - clipDuration);
  }
  return {
    startClip: Number(startClip.toFixed(2)),
    endClip: Number(endClip.toFixed(2)),
  };
}

function buildContextWordIndices(
  tokens: MappedTranscriptToken[],
  centerIdx: number | null,
  radius = 1
): number[] {
  if (centerIdx === null || tokens.length === 0) return [];
  const start = Math.max(0, centerIdx - radius);
  const end = Math.min(tokens.length - 1, centerIdx + radius);
  const indices: number[] = [];
  for (let i = start; i <= end; i++) {
    indices.push(tokens[i].wordIndex);
  }
  return indices;
}

/**
 * Returns timestamped problem moments for a specific metric so "Show me where"
 * on Coach Cues and Guided Walk jump directly to concrete examples on the timeline.
 */
export function extractProblemMomentsForMetric(
  attempt: SpeechAttempt,
  talkConfig: TalkTypeConfig,
  metricId: TimelineMetricKey,
  customFillers: string[] = []
): ProblemMoment[] {
  const totalDuration = Math.max(
    1,
    attempt.audioDuration || attempt.metrics?.duration?.rawNumericValue || 1
  );
  const tokens = buildMappedTokens(attempt);

  switch (metricId) {
    case 'fillers': {
      const fillers = extractFillerMarkers(attempt, tokens);
      return fillers.map((m) => {
        const clip = buildClipWindow(m.time, totalDuration);
        const fallbackIdx = findNearestWordIndexAtTime(tokens, m.time);
        return {
          id: m.id,
          metricId: 'fillers',
          time: m.time,
          ...clip,
          label: `"${m.label}" at ${formatTime(m.time)}`,
          caption: `Filler "${m.label}" at ${formatTime(m.time)} — pause silently instead of filling the gap.`,
          wordIndices: m.wordIndices.length > 0 ? m.wordIndices : buildContextWordIndices(tokens, fallbackIdx, 0),
        };
      });
    }

    case 'pauses': {
      const pauses = extractPauseMarkers(attempt, tokens).sort(
        (a, b) => b.endTime - b.time - (a.endTime - a.time)
      );
      return pauses.map((m) => {
        const mid = (m.time + m.endTime) / 2;
        const clip = buildClipWindow(mid, totalDuration);
        const fallbackIdx = findNearestWordIndexAtTime(tokens, mid);
        return {
          id: m.id,
          metricId: 'pauses',
          time: mid,
          ...clip,
          label: `${m.label} at ${formatTime(m.time)}`,
          caption: `${m.label} (${formatTime(m.time)}–${formatTime(m.endTime)}) — keep transition cues handy to shorten silences.`,
          wordIndices: m.wordIndices.length > 0 ? m.wordIndices : buildContextWordIndices(tokens, fallbackIdx, 1),
        };
      });
    }

    case 'repetition': {
      const repeats = extractRepeatMarkers(attempt, tokens, customFillers);
      return repeats.map((m) => {
        const clip = buildClipWindow(m.time, totalDuration);
        const fallbackIdx = findNearestWordIndexAtTime(tokens, m.time);
        return {
          id: m.id,
          metricId: 'repetition',
          time: m.time,
          ...clip,
          label: `"${m.label}" at ${formatTime(m.time)}`,
          caption: `${m.detail} "${m.label}" at ${formatTime(m.time)} — swap with a fresh word or crisp breath.`,
          wordIndices: m.wordIndices.length > 0 ? m.wordIndices : buildContextWordIndices(tokens, fallbackIdx, 0),
        };
      });
    }

    case 'pace': {
      const windows = computePaceWindows(attempt, talkConfig, tokens, 10);
      const [minPace, maxPace] = talkConfig.idealPaceRange;
      const sorted = [...windows].sort((a, b) => {
        const distA = a.wpm < minPace ? minPace - a.wpm : a.wpm > maxPace ? a.wpm - maxPace : 0;
        const distB = b.wpm < minPace ? minPace - b.wpm : b.wpm > maxPace ? b.wpm - maxPace : 0;
        return distB - distA;
      });
      return sorted.map((w) => {
        const clip = buildClipWindow(w.midTime, totalDuration);
        const relation =
          w.wpm > maxPace
            ? `${w.wpm - maxPace} WPM above target`
            : w.wpm < minPace
            ? `${minPace - w.wpm} WPM below target`
            : 'near target pace';
        return {
          id: `pace-window-${w.index}`,
          metricId: 'pace',
          time: w.midTime,
          ...clip,
          label: `${w.wpm} WPM (${formatTime(w.start)}–${formatTime(w.end)})`,
          caption: `Pace hit ${w.wpm} WPM from ${formatTime(w.start)} to ${formatTime(w.end)} (${relation}).`,
          wordIndices: buildContextWordIndices(tokens, w.anchorWordIndex, 1),
        };
      });
    }

    case 'vocal_variation': {
      const contour = resolvePitchContour(attempt);
      if (contour.length === 0) {
        const mid = totalDuration / 2;
        const clip = buildClipWindow(mid, totalDuration);
        const nearest = findNearestWordIndexAtTime(tokens, mid);
        return [
          {
            id: 'vocal-mid',
            metricId: 'vocal_variation',
            time: mid,
            ...clip,
            label: `Vocal range check at ${formatTime(mid)}`,
            caption: `Mid-speech vocal sample around ${formatTime(mid)} — lean into pitch contrast on key points.`,
            wordIndices: buildContextWordIndices(tokens, nearest, 1),
          },
        ];
      }
      const medianHz =
        attempt.medianPitchHz ||
        Math.round(contour.reduce((s, p) => s + p.hz, 0) / contour.length);
      // Pick points closest to median (flat/monotone stretches)
      const flatSorted = [...contour].sort(
        (a, b) => Math.abs(a.hz - medianHz) - Math.abs(b.hz - medianHz)
      );
      const picked: ProblemMoment[] = [];
      for (const pt of flatSorted) {
        if (picked.some((p) => Math.abs(p.time - pt.time) < 6)) continue;
        const clip = buildClipWindow(pt.time, totalDuration);
        const nearest = findNearestWordIndexAtTime(tokens, pt.time);
        picked.push({
          id: `vocal-${pt.time}`,
          metricId: 'vocal_variation',
          time: pt.time,
          ...clip,
          label: `${pt.hz} Hz around ${formatTime(pt.time)}`,
          caption: `Pitch stayed near your ${medianHz} Hz baseline at ${formatTime(pt.time)} — emphasize key verbs here.`,
          wordIndices: buildContextWordIndices(tokens, nearest, 1),
        });
        if (picked.length >= 4) break;
      }
      return picked;
    }

    case 'duration':
    default: {
      const targetTime = Math.min(totalDuration, talkConfig.targetDurationSeconds);
      const focusTime =
        totalDuration > talkConfig.durationRange[1]
          ? Math.max(1, talkConfig.durationRange[1])
          : Math.max(1, totalDuration - 2);
      const clip = buildClipWindow(focusTime, totalDuration);
      const nearest = findNearestWordIndexAtTime(tokens, focusTime);
      return [
        {
          id: 'duration-end',
          metricId: 'duration',
          time: focusTime,
          ...clip,
          label: `Ending at ${formatTime(totalDuration)}`,
          caption:
            totalDuration > talkConfig.durationRange[1]
              ? `Speech ran past the ${formatTime(talkConfig.durationRange[1])} window near ${formatTime(focusTime)}.`
              : `Speech wrapped up at ${formatTime(totalDuration)} vs ${formatTime(targetTime)} target.`,
          wordIndices: buildContextWordIndices(tokens, nearest, 1),
        },
      ];
    }
  }
}

/**
 * Selects the top 3 to 4 distinct timestamped problem moments across weakest metrics for the Guided Walk.
 */
export function extractTopProblemMoments(
  attempt: SpeechAttempt,
  talkConfig: TalkTypeConfig,
  customFillers: string[] = [],
  maxMoments = 4
): ProblemMoment[] {
  const orderedMetrics: TimelineMetricKey[] = [];
  for (const id of attempt.weakestMetricIds || []) {
    if (
      id === 'pace' ||
      id === 'fillers' ||
      id === 'pauses' ||
      id === 'repetition' ||
      id === 'vocal_variation' ||
      id === 'duration'
    ) {
      if (!orderedMetrics.includes(id)) orderedMetrics.push(id);
    }
  }
  for (const fallback of ['fillers', 'pauses', 'pace', 'repetition', 'vocal_variation', 'duration'] as TimelineMetricKey[]) {
    if (!orderedMetrics.includes(fallback)) orderedMetrics.push(fallback);
  }

  const candidatesByMetric = new Map<TimelineMetricKey, ProblemMoment[]>();
  for (const metricId of orderedMetrics) {
    candidatesByMetric.set(
      metricId,
      extractProblemMomentsForMetric(attempt, talkConfig, metricId, customFillers)
    );
  }

  const chosen: ProblemMoment[] = [];
  const chosenIds = new Set<string>();

  const tryAddCandidate = (cand: ProblemMoment, minSpacingSeconds: number): boolean => {
    if (chosenIds.has(cand.id)) return false;
    const tooClose = chosen.some(
      (existing) => Math.abs(existing.time - cand.time) < minSpacingSeconds
    );
    if (tooClose) return false;
    chosen.push(cand);
    chosenIds.add(cand.id);
    return true;
  };

  // Pass 1: pick 1 top spaced moment from each metric in weakest-first order
  for (const metricId of orderedMetrics) {
    const candidates = candidatesByMetric.get(metricId) || [];
    for (const cand of candidates) {
      if (tryAddCandidate(cand, 3.5)) break;
    }
    if (chosen.length >= maxMoments) break;
  }

  // Pass 2: fill remaining slots (targeting 3-4 moments) from weakest metrics with >= 3s spacing
  if (chosen.length < maxMoments) {
    for (const metricId of orderedMetrics) {
      const candidates = candidatesByMetric.get(metricId) || [];
      for (const cand of candidates) {
        if (tryAddCandidate(cand, 3)) {
          if (chosen.length >= maxMoments) break;
        }
      }
      if (chosen.length >= maxMoments) break;
    }
  }

  // Pass 3: fallback without spacing restriction if the recording is short
  if (chosen.length < maxMoments) {
    for (const metricId of orderedMetrics) {
      const candidates = candidatesByMetric.get(metricId) || [];
      for (const cand of candidates) {
        if (!chosenIds.has(cand.id)) {
          chosen.push(cand);
          chosenIds.add(cand.id);
          if (chosen.length >= maxMoments) break;
        }
      }
      if (chosen.length >= maxMoments) break;
    }
  }

  return chosen.slice(0, maxMoments);
}

/**
 * Selects the 2 biggest distinct timestamped problem moments for Guided Debrief Step 2.
 */
export function extractTopTwoProblemMoments(
  attempt: SpeechAttempt,
  talkConfig: TalkTypeConfig,
  customFillers: string[] = []
): ProblemMoment[] {
  return extractTopProblemMoments(attempt, talkConfig, customFillers, 2);
}
