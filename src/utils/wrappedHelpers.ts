import {
  HighlightedSpan,
  PauseEvent,
  SpeechAttempt,
} from '../types/speech';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { analyzeTranscriptSection, TextAnalysisResult } from './textAnalysis';
import { buildMappedTokens, MappedTranscriptToken } from './timelineMetrics';

export interface WrappedCaptions {
  guessCaption: string;
  replayCaption: string;
  cleanerCaption: string;
  missionCaption: string;
  progressCaption: string;
}

export type ReplaySegment =
  | {
      type: 'word';
      key: string;
      text: string;
      wordIndices: number[];
      startTime: number;
      endTime: number;
    }
  | {
      type: 'filler' | 'repetition';
      key: string;
      threadId: string;
      text: string;
      wordIndices: number[];
      startTime: number;
      endTime: number;
      note: string;
      precedingPauseSeconds: number | null;
      followingPauseSeconds: number | null;
    }
  | {
      type: 'pause';
      key: string;
      threadId: string;
      text: string;
      note: string;
      duration: number;
      startTime: number;
      endTime: number;
      afterWordIndex: number;
      ignored?: boolean;
    };

export interface CleanerLineCandidate {
  id: string;
  youSaidText: string;
  tryThisText: string;
  fillersCount: number;
  pausesCount: number;
  longestPauseSeconds: number;
  startWordIdx: number;
  endWordIdx: number;
  fillerSpansRelative: { startIdx: number; endIdx: number }[];
  beforeMetrics: TextAnalysisResult;
}

/**
 * Builds a concise one-line observation in code for a highlighted Replay word/phrase
 * (e.g. "um, after a 1.3 s pause").
 */
function buildHighlightOneLineNote(
  cleanText: string,
  spanType: 'filler' | 'repetition',
  startTime: number,
  precedingPauseSeconds: number | null,
  followingPauseSeconds: number | null
): string {
  const displayWord = cleanText.replace(/^["'“”]+|["'“”.,;!?]+$/g, '') || cleanText;
  if (precedingPauseSeconds !== null && precedingPauseSeconds > 1) {
    return `${displayWord}, after a ${precedingPauseSeconds.toFixed(1)} s pause`;
  }
  if (followingPauseSeconds !== null && followingPauseSeconds > 1) {
    return `${displayWord}, before a ${followingPauseSeconds.toFixed(1)} s pause`;
  }
  const timeStr = formatTime(startTime);
  return spanType === 'filler'
    ? `${displayWord}, filler word at ${timeStr}`
    : `${displayWord}, repeated phrase at ${timeStr}`;
}

/**
 * Builds an ordered list of words, tappable highlighted words (fillers & repeats), and >1s pause gaps
 * for the Screen (2) Replay large-type audio-synced transcript.
 */
export function buildReplaySequence(attempt: SpeechAttempt): ReplaySegment[] {
  const tokens = buildMappedTokens(attempt);
  if (tokens.length === 0) return [];

  const highlightSpans = (attempt.highlightSpans || [])
    .filter((s) => s.type === 'filler' || s.type === 'repetition')
    .sort((a, b) => a.startIdx - b.startIdx);

  const tokenToSpan = new Map<number, HighlightedSpan>();
  for (const span of highlightSpans) {
    for (const token of tokens) {
      if (Math.max(span.startIdx, token.startIdx) < Math.min(span.endIdx, token.endIdx)) {
        const existing = tokenToSpan.get(token.wordIndex);
        if (!existing || (existing.type !== 'filler' && span.type === 'filler')) {
          tokenToSpan.set(token.wordIndex, span);
        }
      }
    }
  }

  // Match pauses (>1s) onto exact word boundaries
  const longPauses = [...(attempt.pauses || [])]
    .filter((p) => p.duration > 1)
    .sort((a, b) => a.start - b.start);

  const ignoredAfterWordSet = new Set<number>();
  (attempt.words || []).forEach((w, idx) => {
    if (w.ignorePauseAfter) ignoredAfterWordSet.add(idx);
  });

  const pauseAfterTokenIndex = new Map<number, PauseEvent>();
  const ignoredPauseAfterTokenIndex = new Map<number, PauseEvent>();

  for (const pause of longPauses) {
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < tokens.length - 1; i++) {
      const gapStart = tokens[i].endTime;
      const gapEnd = tokens[i + 1].startTime;
      const midPause = (pause.start + pause.end) / 2;
      const midGap = (gapStart + gapEnd) / 2;
      const dist = Math.abs(midPause - midGap);
      if (dist < bestScore) {
        bestScore = dist;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && !pauseAfterTokenIndex.has(bestIdx) && !ignoredPauseAfterTokenIndex.has(bestIdx)) {
      if (ignoredAfterWordSet.has(tokens[bestIdx].wordIndex)) {
        ignoredPauseAfterTokenIndex.set(bestIdx, pause);
      } else {
        pauseAfterTokenIndex.set(bestIdx, pause);
      }
    }
  }

  // Also catch any >1s word-to-word gaps not explicitly listed in attempt.pauses (unless ignored)
  for (let i = 0; i < tokens.length - 1; i++) {
    if (pauseAfterTokenIndex.has(i) || ignoredPauseAfterTokenIndex.has(i)) continue;
    const gap = tokens[i + 1].startTime - tokens[i].endTime;
    if (gap > 1) {
      const pauseEvent: PauseEvent = {
        start: Number(tokens[i].endTime.toFixed(2)),
        end: Number(tokens[i + 1].startTime.toFixed(2)),
        duration: Number(gap.toFixed(2)),
      };
      if (ignoredAfterWordSet.has(tokens[i].wordIndex)) {
        ignoredPauseAfterTokenIndex.set(i, pauseEvent);
      } else {
        pauseAfterTokenIndex.set(i, pauseEvent);
      }
    }
  }

  const segments: ReplaySegment[] = [];
  let i = 0;

  while (i < tokens.length) {
    const token = tokens[i];
    const span = tokenToSpan.get(token.wordIndex);

    if (span) {
      const grouped: MappedTranscriptToken[] = [token];
      let j = i + 1;
      while (j < tokens.length) {
        const nextToken = tokens[j];
        if (tokenToSpan.get(nextToken.wordIndex) !== span) break;
        if (pauseAfterTokenIndex.has(j - 1)) break;
        grouped.push(nextToken);
        j++;
      }

      const firstToken = grouped[0];
      const lastToken = grouped[grouped.length - 1];
      const text = grouped.map((t) => t.text).join(' ');
      const precedingPause =
        firstToken.wordIndex > 0 ? pauseAfterTokenIndex.get(firstToken.wordIndex - 1) || null : null;
      const followingPause = pauseAfterTokenIndex.get(lastToken.wordIndex) || null;

      const precedingPauseSeconds = precedingPause
        ? Number(precedingPause.duration.toFixed(1))
        : null;
      const followingPauseSeconds = followingPause
        ? Number(followingPause.duration.toFixed(1))
        : null;

      const note = buildHighlightOneLineNote(
        text,
        span.type,
        firstToken.startTime,
        precedingPauseSeconds,
        followingPauseSeconds
      );

      segments.push({
        type: span.type,
        key: `${span.type}-${firstToken.wordIndex}-${lastToken.wordIndex}`,
        threadId: `replay-${span.type}-${firstToken.wordIndex}`,
        text,
        wordIndices: grouped.map((t) => t.wordIndex),
        startTime: firstToken.startTime,
        endTime: lastToken.endTime,
        note,
        precedingPauseSeconds,
        followingPauseSeconds,
      });

      if (followingPause) {
        const durText = `${followingPause.duration.toFixed(1)}s pause`;
        segments.push({
          type: 'pause',
          key: `pause-${lastToken.wordIndex}-${followingPause.start}`,
          threadId: `replay-pause-${lastToken.wordIndex}`,
          text: durText,
          note: `${durText} at ${formatTime(followingPause.start)} (after "${lastToken.text}")`,
          duration: followingPause.duration,
          startTime: followingPause.start,
          endTime: followingPause.end,
          afterWordIndex: lastToken.wordIndex,
          ignored: ignoredAfterWordSet.has(lastToken.wordIndex),
        });
      }
      i = j;
    } else {
      segments.push({
        type: 'word',
        key: `word-${token.wordIndex}`,
        text: token.text,
        wordIndices: [token.wordIndex],
        startTime: token.startTime,
        endTime: token.endTime,
      });

      const pauseAfter =
        pauseAfterTokenIndex.get(token.wordIndex) ||
        ignoredPauseAfterTokenIndex.get(token.wordIndex);
      if (pauseAfter) {
        const durText = `${pauseAfter.duration.toFixed(1)}s pause`;
        segments.push({
          type: 'pause',
          key: `pause-${token.wordIndex}-${pauseAfter.start}`,
          threadId: `replay-pause-${token.wordIndex}`,
          text: durText,
          note: `${durText} at ${formatTime(pauseAfter.start)} (after "${token.text}")`,
          duration: pauseAfter.duration,
          startTime: pauseAfter.start,
          endTime: pauseAfter.end,
          afterWordIndex: token.wordIndex,
          ignored: ignoredAfterWordSet.has(token.wordIndex),
        });
      }
      i++;
    }
  }

  return segments;
}

/**
 * Extracts ONLY the surrounding ±4s moment's words, timestamps, and local stats in code
 * for Replay speech bubble "Ask about this" Gemini queries.
 */
export function buildReplayMomentContext(
  attempt: SpeechAttempt,
  segment: Extract<ReplaySegment, { type: 'filler' | 'repetition' | 'pause' }>
) {
  const tokens = buildMappedTokens(attempt);
  const windowStart = Math.max(0, segment.startTime - 4);
  const windowEnd = segment.endTime + 4;
  const momentTokens = tokens.filter(
    (t) => t.endTime >= windowStart && t.startTime <= windowEnd
  );

  const spanDurationMin = Math.max(
    1 / 60,
    momentTokens.length >= 2
      ? (momentTokens[momentTokens.length - 1].endTime - momentTokens[0].startTime) / 60
      : 4 / 60
  );
  const localWpm = Math.round(momentTokens.length / spanDurationMin);

  return {
    words: momentTokens.map((t) => ({
      word: t.text,
      start: Number(t.startTime.toFixed(2)),
      end: Number(t.endTime.toFixed(2)),
    })),
    stats: {
      highlightedText: segment.text,
      highlightType: segment.type,
      timestampSeconds: Number(segment.startTime.toFixed(1)),
      endTimestampSeconds: Number(segment.endTime.toFixed(1)),
      note: segment.note,
      precedingPauseSeconds:
        segment.type === 'pause' ? null : segment.precedingPauseSeconds,
      followingPauseSeconds:
        segment.type === 'pause' ? null : segment.followingPauseSeconds,
      pauseDurationSeconds: segment.type === 'pause' ? segment.duration : undefined,
      localWordCount: momentTokens.length,
      localWpm,
    },
  };
}

/**
 * Strips filler words from a line of text and tidies punctuation & capitalization in code.
 */
function buildCleanLineWithoutFillers(
  lineTokens: MappedTranscriptToken[],
  fillerTokenIndices: Set<number>
): string {
  const kept = lineTokens
    .filter((t) => !fillerTokenIndices.has(t.wordIndex))
    .map((t) => t.text);

  if (kept.length === 0) {
    return '(Take a silent breath here)';
  }

  let joined = kept.join(' ');
  // Tidy leftover punctuation caused by removing adjacent fillers (e.g. "So , we" -> "So we", ", ," -> ",")
  joined = joined
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([,;])\s*([,.!?])/g, '$2')
    .replace(/^[,;:\s-]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (joined.length > 0) {
    joined = joined.charAt(0).toUpperCase() + joined.slice(1);
  }
  return joined;
}

/**
 * Splits transcript into natural spoken lines and selects the 2 lines with the most fillers
 * for Screen (3) "Say it cleaner".
 */
export function extractTopCleanerLines(
  attempt: SpeechAttempt,
  customFillers: string[] = []
): CleanerLineCandidate[] {
  const tokens = buildMappedTokens(attempt);
  if (tokens.length === 0) return [];

  const fillerSpans = (attempt.highlightSpans || []).filter((s) => s.type === 'filler');
  const fillerTokenIndices = new Set<number>();
  for (const span of fillerSpans) {
    for (const token of tokens) {
      if (Math.max(span.startIdx, token.startIdx) < Math.min(span.endIdx, token.endIdx)) {
        fillerTokenIndices.add(token.wordIndex);
      }
    }
  }

  // Group tokens into sentence lines, splitting extra-long run-on sentences (>22 words) on commas or >1s pauses
  const rawChunks: MappedTranscriptToken[][] = [];
  let current: MappedTranscriptToken[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    current.push(token);

    const endsSentence = /[.!?]["']?$/.test(token.text);
    const nextToken = tokens[i + 1];
    const hasLongGapAfter = nextToken ? nextToken.startTime - token.endTime > 1.2 : false;
    const isCommaBreak = current.length >= 16 && /[,;]$/.test(token.text);

    if (endsSentence || (current.length >= 10 && hasLongGapAfter) || isCommaBreak || current.length >= 26) {
      rawChunks.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    if (current.length < 4 && rawChunks.length > 0) {
      rawChunks[rawChunks.length - 1].push(...current);
    } else {
      rawChunks.push(current);
    }
  }

  const candidates: CleanerLineCandidate[] = rawChunks.map((lineTokens, idx) => {
    const first = lineTokens[0];
    const last = lineTokens[lineTokens.length - 1];
    const youSaidText = attempt.transcript.slice(first.startIdx, last.endIdx);

    const overlappingSpans = fillerSpans.filter(
      (s) => Math.max(s.startIdx, first.startIdx) < Math.min(s.endIdx, last.endIdx)
    );
    const fillerSpansRelative = overlappingSpans.map((s) => ({
      startIdx: Math.max(0, s.startIdx - first.startIdx),
      endIdx: Math.min(youSaidText.length, s.endIdx - first.startIdx),
    }));

    const tryThisText = buildCleanLineWithoutFillers(lineTokens, fillerTokenIndices);
    const beforeMetrics = analyzeTranscriptSection(
      attempt,
      first.wordIndex,
      last.wordIndex,
      youSaidText,
      customFillers
    );

    const fillersCount = Math.max(overlappingSpans.length, beforeMetrics.fillersCount);

    return {
      id: `cleaner-line-${idx}-${first.wordIndex}`,
      youSaidText,
      tryThisText,
      fillersCount,
      pausesCount: beforeMetrics.totalLongPauses,
      longestPauseSeconds: beforeMetrics.longestPauseSeconds,
      startWordIdx: first.wordIndex,
      endWordIdx: last.wordIndex,
      fillerSpansRelative,
      beforeMetrics,
    };
  });

  // Sort descending by fillersCount, then pausesCount, then length
  const ranked = [...candidates].sort((a, b) => {
    if (b.fillersCount !== a.fillersCount) return b.fillersCount - a.fillersCount;
    if (b.pausesCount !== a.pausesCount) return b.pausesCount - a.pausesCount;
    return b.youSaidText.length - a.youSaidText.length;
  });

  return ranked.slice(0, 2);
}

/**
 * Computes clean fallback one-line captions strictly in code while Gemini loads or if unavailable.
 */
export function buildWrappedFallbackCaptions(
  attempt: SpeechAttempt,
  talkConfig: TalkTypeConfig,
  allAttempts: SpeechAttempt[]
): WrappedCaptions {
  const fillersCount = attempt.fillersCount;
  const fillersRate = attempt.fillersPerMinute;
  const topFiller = attempt.fillerList?.[0]?.word;

  const sorted = [...(allAttempts.length > 0 ? allAttempts : [attempt])].sort(
    (a, b) => a.timestamp - b.timestamp
  );
  const comparable = sorted.filter((att) => {
    const dur = att.metrics.duration.rawNumericValue || att.audioDuration || 0;
    return dur >= 0.5 * talkConfig.targetDurationSeconds;
  });

  let progressCaption = `Your baseline sits at ${fillersRate}/min across ${formatTime(
    attempt.metrics.duration.rawNumericValue || attempt.audioDuration
  )}.`;
  if (comparable.length >= 2) {
    const first = comparable[0];
    const latest = comparable[comparable.length - 1];
    const diff = Number((latest.fillersPerMinute - first.fillersPerMinute).toFixed(1));
    progressCaption =
      diff < 0
        ? `Comparable runs dropped ${Math.abs(diff)}/min in filler rate from Run #${first.attemptNumber} to #${latest.attemptNumber}.`
        : `Tracked ${comparable.length} comparable runs up to ${latest.fillersPerMinute}/min.`;
  }

  return {
    guessCaption:
      fillersCount === 0
        ? 'Zero filler words spotted across this run.'
        : `You used ${fillersCount} filler ${fillersCount === 1 ? 'word' : 'words'} (${fillersRate}/min)${
            topFiller ? `, led by "${topFiller}"` : ''
          }.`,
    replayCaption:
      attempt.totalLongPauses > 0
        ? `Follow every word live and spot ${attempt.totalLongPauses} pause${
            attempt.totalLongPauses === 1 ? '' : 's'
          } over 1s.`
        : 'Follow every spoken word and colored filler bubble in time.',
    cleanerCaption: 'Trim the highlighted fillers and practise both lines aloud.',
    missionCaption: `Focus Run #${attempt.attemptNumber + 1} on one metric furthest from your ${talkConfig.name} target.`,
    progressCaption,
  };
}
