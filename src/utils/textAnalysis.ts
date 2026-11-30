import {
  CommentThreadItem,
  FillerProfileEntry,
  HighlightedSpan,
  LanguageMix,
  PauseEvent,
  RepeatedWordStat,
  ScriptComparisonResult,
  ScriptDiffToken,
  SpeechAttempt,
  TranscriptWord,
} from '../types/speech';

export const LANGUAGE_MIX_OPTIONS: {
  id: LanguageMix;
  label: string;
  hint: string;
  fillers: string[];
}[] = [
  {
    id: 'english',
    label: 'English',
    hint: 'actually, basically, literally',
    fillers: ['actually', 'basically', 'literally'],
  },
  {
    id: 'hinglish',
    label: 'Hinglish',
    hint: 'matlab, toh, actually, basically, yaar, na',
    fillers: ['matlab', 'toh', 'actually', 'basically', 'yaar', 'na'],
  },
  {
    id: 'tamil_english',
    label: 'Tamil-English',
    hint: 'ennaku, actually, basically, appo, athu, seri',
    fillers: ['ennaku', 'actually', 'basically', 'appo', 'athu', 'seri'],
  },
  {
    id: 'other',
    label: 'Other',
    hint: 'actually, basically + add yours below',
    fillers: ['actually', 'basically'],
  },
];

// List of target filler words and phrases
export const FILLER_DICTIONARY = [
  'um',
  'uh',
  'er',
  'ah',
  'like',
  'you know',
  'basically',
  'actually',
  'literally',
  'kind of',
  'sort of',
  'i mean',
  'so yeah',
  'right',
  'matlab',
];

// Hesitation fillers always excluded from vocabulary repetition
const VOCAB_EXCLUDED_FILLERS = new Set([
  'um',
  'uh',
  'er',
  'ah',
  'like',
  'you know',
  'kind of',
  'sort of',
  'i mean',
  'so yeah',
  'matlab',
]);

// Crutch words always flagged if used at least 3 times
export const FLAGGED_CRUTCH_WORDS = new Set([
  'so',
  'really',
  'just',
  'okay',
  'yeah',
  'actually',
  'basically',
  'anyway',
  'right',
  'literally',
  'honestly',
]);

const TWO_WORD_FILLERS = new Set(
  FILLER_DICTIONARY.filter((f) => f.includes(' ')).map((f) => f.toLowerCase())
);
const ONE_WORD_FILLERS = new Set(
  FILLER_DICTIONARY.filter((f) => !f.includes(' ')).map((f) => f.toLowerCase())
);

/**
 * Normalizes a custom filler word or phrase entered by the user.
 */
export function normalizeCustomFillerWord(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, '')
    .replace(/\s+/g, ' ');
}

function buildFillerSets(customFillers: string[] = []) {
  const singleWordFillers = new Set(ONE_WORD_FILLERS);
  const phraseFillersByLength = new Map<number, Set<string>>();

  const addPhrase = (phrase: string) => {
    const parts = phrase.split(' ').filter(Boolean);
    if (parts.length <= 1) {
      if (parts[0]) singleWordFillers.add(parts[0]);
      return;
    }
    const existing = phraseFillersByLength.get(parts.length) || new Set<string>();
    existing.add(parts.join(' '));
    phraseFillersByLength.set(parts.length, existing);
  };

  for (const p of TWO_WORD_FILLERS) {
    addPhrase(p);
  }
  for (const raw of customFillers) {
    const normalized = normalizeCustomFillerWord(raw);
    if (normalized) {
      addPhrase(normalized);
    }
  }

  const phraseLengthsDesc = Array.from(phraseFillersByLength.keys()).sort((a, b) => b - a);
  return { singleWordFillers, phraseFillersByLength, phraseLengthsDesc };
}

/**
 * Returns true if a word/phrase is a recognized default or custom filler.
 */
export function isFillerWord(word: string, customFillers: string[] = []): boolean {
  const clean = normalizeCustomFillerWord(word);
  if (!clean) return false;
  if (ONE_WORD_FILLERS.has(clean) || TWO_WORD_FILLERS.has(clean)) {
    return true;
  }
  return customFillers.some((custom) => normalizeCustomFillerWord(custom) === clean);
}

/**
 * Returns true if a word must be excluded from Vocabulary Repetition:
 * hesitation filler words (um, uh, like, you know, matlab, etc.), user custom fillers, or common stopwords.
 * Keeps the 11 explicit crutch words eligible unless explicitly added as custom fillers.
 */
export function isVocabExcludedWord(word: string, customFillers: string[] = []): boolean {
  const clean = normalizeCustomFillerWord(word);
  if (!clean) return true;
  if (VOCAB_EXCLUDED_FILLERS.has(clean)) return true;
  if (customFillers.some((custom) => normalizeCustomFillerWord(custom) === clean)) {
    return true;
  }
  if (FLAGGED_CRUTCH_WORDS.has(clean)) return false;
  return STOP_WORDS.has(clean);
}

/**
 * Applies the Repeated Words Inspector flagging rules in code:
 * (1) Exclude filler words and stopwords
 * (2) Flag only if count >= 4 OR (>= 2 repeats and >= 1% of all words)
 * (3) Always flag crutch words (so, really, just, okay, yeah, actually, basically, anyway, right, literally, honestly) if count >= 3
 * Sorted strictly descending by count.
 */
export function getFlaggedRepeatedWords(
  stats: RepeatedWordStat[],
  totalWordCount: number,
  customFillers: string[] = []
): RepeatedWordStat[] {
  if (!Array.isArray(stats) || stats.length === 0) return [];

  return stats
    .filter((item) => {
      const clean = normalizeCustomFillerWord(item.word);
      if (!clean || isVocabExcludedWord(clean, customFillers)) return false;

      const isCrutch = FLAGGED_CRUTCH_WORDS.has(clean);
      const pct =
        totalWordCount > 0 ? (item.count / totalWordCount) * 100 : item.percentageOfSpeech;

      if (isCrutch && item.count >= 3) return true;
      return item.count >= 2 && (item.count >= 4 || pct >= 1);
    })
    .map((item) => {
      const clean = normalizeCustomFillerWord(item.word);
      const isCrutch = FLAGGED_CRUTCH_WORDS.has(clean);
      const pct =
        totalWordCount > 0
          ? Number(((item.count / totalWordCount) * 100).toFixed(1))
          : item.percentageOfSpeech;

      return {
        ...item,
        isCrutchWord: isCrutch,
        percentageOfSpeech: pct,
        coachingSuggestion:
          item.coachingSuggestion ||
          CRUTCH_WORDS_MAP[clean] ||
          (item.count >= 4
            ? `Used ${item.count} times (${pct}%). Consider synonyms to bring variety to your presentation.`
            : `Repeated ${item.count} times (${pct}% of words) across your speech.`),
      };
    })
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.percentageOfSpeech !== a.percentageOfSpeech) {
        return b.percentageOfSpeech - a.percentageOfSpeech;
      }
      return a.word.localeCompare(b.word);
    });
}

// Common crutch words that speakers lean on excessively
export const CRUTCH_WORDS_MAP: Record<string, string> = {
  so: 'Coach suggestion: Avoid opening every new thought with "so". Pause silently instead.',
  really: 'Coach suggestion: Remove "really" to sound more confident and decisive.',
  just: 'Coach suggestion: Minimizes your credibility. State your recommendations assertively.',
  okay: 'Coach suggestion: Replace "okay" transitions with a clean 1-second pause before moving on.',
  yeah: 'Coach suggestion: Avoid trailing "yeah" between sentences—finish each point firmly.',
  actually: 'Coach suggestion: Often used defensively. State your point directly without qualification.',
  basically: 'Coach suggestion: Drop this word. Your point is already authoritative without it.',
  anyway: 'Coach suggestion: Use a clear structural transition instead of "anyway".',
  right: 'Coach suggestion: Avoid checking for audience approval repeatedly.',
  literally: 'Coach suggestion: Seldom literal; trimming it eliminates verbal clutter.',
  honestly: 'Coach suggestion: Unintentionally implies preceding statements were doubtful.',
};

// Common functional stop words to exclude from general content word repetition
const STOP_WORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are',
  'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but',
  'by', 'can', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for',
  'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'herself',
  'him', 'himself', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'me',
  'more', 'most', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or',
  'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should',
  'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then',
  'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up',
  'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom',
  'why', 'will', 'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves',
]);

export interface TextAnalysisResult {
  words: TranscriptWord[];
  transcript: string;
  durationSeconds: number;
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number;
  wordCount: number;
  wordsPerMinute: number;
  fillersCount: number;
  fillersPerMinute: number;
  fillerList: { word: string; count: number }[];
  repetitionsCount: number;
  repetitionList: string[];
  repeatedWordStats: RepeatedWordStat[]; // Flagged vocabulary & crutch words sorted by count
  highlightSpans: HighlightedSpan[];
}

/**
 * Normalizes Gemini's word array so every item is a single word with valid timestamps.
 */
export function normalizeTranscriptWords(rawWords: TranscriptWord[]): TranscriptWord[] {
  const normalized: TranscriptWord[] = [];

  for (const item of rawWords) {
    if (!item || typeof item.word !== 'string') continue;
    const trimmed = item.word.trim();
    if (!trimmed) continue;

    const rawStart = Number(item.start);
    const rawEnd = Number(item.end);
    const safeStart = Number.isFinite(rawStart) ? Math.max(0, rawStart) : 0;
    const safeEnd = Number.isFinite(rawEnd) ? Math.max(safeStart, rawEnd) : safeStart;

    const validConfidence =
      typeof item.confidence === 'number' &&
      Number.isFinite(item.confidence) &&
      item.confidence >= 0
        ? item.confidence
        : undefined;

    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) {
      normalized.push({
        word: trimmed,
        start: Number(safeStart.toFixed(3)),
        end: Number(safeEnd.toFixed(3)),
        ...(validConfidence !== undefined ? { confidence: validConfidence } : {}),
        ...(item.ignoreFiller ? { ignoreFiller: true } : {}),
        ...(item.ignoreRepetition ? { ignoreRepetition: true } : {}),
      });
    } else {
      const totalSpan = Math.max(0, safeEnd - safeStart);
      const step = totalSpan / parts.length;
      parts.forEach((part, idx) => {
        const subStart = safeStart + idx * step;
        const subEnd = idx === parts.length - 1 ? safeEnd : safeStart + (idx + 1) * step;
        normalized.push({
          word: part,
          start: Number(subStart.toFixed(3)),
          end: Number(subEnd.toFixed(3)),
          ...(validConfidence !== undefined ? { confidence: validConfidence } : {}),
          ...(item.ignoreFiller ? { ignoreFiller: true } : {}),
          ...(item.ignoreRepetition ? { ignoreRepetition: true } : {}),
        });
      });
    }
  }

  return normalized;
}

export function buildWordsFromTranscript(
  transcript: string,
  durationSeconds: number
): TranscriptWord[] {
  const tokens = (transcript || '').trim().split(/\s+/).filter(Boolean);
  const safeDuration = Math.max(0.1, durationSeconds);
  const step = tokens.length > 0 ? safeDuration / tokens.length : 0;

  return tokens.map((word, idx) => ({
    word,
    start: Number((idx * step).toFixed(3)),
    end: Number(((idx + 1) * step).toFixed(3)),
  }));
}

/**
 * Computes pauses strictly as gaps > 1 second between one word's end and the next word's start.
 */
export function computePausesFromWords(words: TranscriptWord[]): {
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number;
} {
  const pauses: PauseEvent[] = [];

  for (let i = 0; i < words.length - 1; i++) {
    const currentWord = words[i];
    const nextWord = words[i + 1];
    const gap = nextWord.start - currentWord.end;

    if (gap > 1) {
      const start = Number(currentWord.end.toFixed(2));
      const end = Number(nextWord.start.toFixed(2));
      const duration = Number(gap.toFixed(2));
      pauses.push({ start, end, duration });
    }
  }

  const longestPauseSeconds = pauses.reduce((max, p) => Math.max(max, p.duration), 0);
  const totalLongPauses = pauses.length;

  return {
    pauses,
    longestPauseSeconds,
    totalLongPauses,
  };
}

interface IndexedToken {
  raw: string;
  clean: string;
  startIdx: number;
  endIdx: number;
  cleanStartIdx: number;
  cleanEndIdx: number;
  ignoreFiller?: boolean;
  ignoreRepetition?: boolean;
}

/**
 * Analyzes Gemini's { word, start, end } array in code for all word-level, timing, and pause metrics:
 * duration, WPM, pauses (> 1s gaps), fillers, immediate repetitions, flagged repeated words, and highlight spans.
 */
export function analyzeTranscriptWords(
  rawWords: TranscriptWord[],
  fallbackDurationSeconds = 0,
  customFillers: string[] = []
): TextAnalysisResult {
  const { singleWordFillers, phraseFillersByLength, phraseLengthsDesc } =
    buildFillerSets(customFillers);
  const words = normalizeTranscriptWords(rawWords);
  const { pauses, longestPauseSeconds, totalLongPauses } = computePausesFromWords(words);

  const lastWordEnd = words.length > 0 ? words[words.length - 1].end : 0;
  const durationSeconds =
    lastWordEnd > 0
      ? Number(lastWordEnd.toFixed(1))
      : Number(Math.max(0, fallbackDurationSeconds).toFixed(1));
  const durationMinutes = Math.max(0.1, durationSeconds / 60);

  // Reconstruct transcript and map each word token to exact character positions
  const indexedTokens: IndexedToken[] = [];
  let cursor = 0;
  const rawSegments: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const raw = words[i].word;
    if (i > 0) {
      rawSegments.push(' ');
      cursor += 1;
    }

    const startIdx = cursor;
    const endIdx = startIdx + raw.length;
    rawSegments.push(raw);
    cursor = endIdx;

    // Strip leading/trailing punctuation while keeping internal apostrophes
    const leadingMatch = raw.match(/^[^a-zA-Z0-9']*/);
    const trailingMatch = raw.match(/[^a-zA-Z0-9']*$/);
    const leadingLen = leadingMatch ? leadingMatch[0].length : 0;
    const trailingLen = trailingMatch ? trailingMatch[0].length : 0;

    const cleanStartIdx = Math.min(endIdx, startIdx + leadingLen);
    const cleanEndIdx = Math.max(cleanStartIdx, endIdx - trailingLen);
    const clean = raw.slice(leadingLen, raw.length - trailingLen).toLowerCase();

    indexedTokens.push({
      raw,
      clean,
      startIdx,
      endIdx,
      cleanStartIdx,
      cleanEndIdx,
      ignoreFiller: words[i].ignoreFiller,
      ignoreRepetition: words[i].ignoreRepetition,
    });
  }

  const transcript = rawSegments.join('');
  const wordTokens = indexedTokens.filter((t) => t.clean.length > 0);
  const wordCount = wordTokens.length;
  const wordsPerMinute = Math.round(wordCount / durationMinutes);

  const highlightSpans: HighlightedSpan[] = [];
  const fillerCountMap: Record<string, number> = {};
  const claimedTokenIndices = new Set<number>();
  const multiWordFillerTokenIndices = new Set<number>();

  // 1. Identify multi-word fillers longest-first (e.g., "you know", "kind of", or custom multi-word phrases)
  for (const phraseLen of phraseLengthsDesc) {
    const phraseSet = phraseFillersByLength.get(phraseLen);
    if (!phraseSet || phraseSet.size === 0) continue;

    for (let i = 0; i <= wordTokens.length - phraseLen; i++) {
      let anyClaimed = false;
      for (let k = 0; k < phraseLen; k++) {
        if (claimedTokenIndices.has(i + k) || wordTokens[i + k].ignoreFiller) {
          anyClaimed = true;
          break;
        }
      }
      if (anyClaimed) continue;

      const phrase = wordTokens
        .slice(i, i + phraseLen)
        .map((t) => t.clean)
        .join(' ');

      if (phraseSet.has(phrase)) {
        const startIdx = wordTokens[i].cleanStartIdx;
        const endIdx = wordTokens[i + phraseLen - 1].cleanEndIdx;
        const text = transcript.slice(startIdx, endIdx);

        highlightSpans.push({
          startIdx,
          endIdx,
          type: 'filler',
          text,
          suggestion: `Filler sound/word: "${text}"`,
        });

        fillerCountMap[phrase] = (fillerCountMap[phrase] || 0) + 1;
        for (let k = 0; k < phraseLen; k++) {
          claimedTokenIndices.add(i + k);
          multiWordFillerTokenIndices.add(i + k);
        }
      }
    }
  }

  // 2. Identify 1-word fillers (built-in + user's custom filler words)
  for (let i = 0; i < wordTokens.length; i++) {
    if (claimedTokenIndices.has(i) || wordTokens[i].ignoreFiller) continue;
    const word = wordTokens[i].clean;
    if (singleWordFillers.has(word)) {
      const startIdx = wordTokens[i].cleanStartIdx;
      const endIdx = wordTokens[i].cleanEndIdx;
      const text = transcript.slice(startIdx, endIdx);

      highlightSpans.push({
        startIdx,
        endIdx,
        type: 'filler',
        text,
        suggestion: `Filler sound/word: "${text}"`,
      });

      fillerCountMap[word] = (fillerCountMap[word] || 0) + 1;
      claimedTokenIndices.add(i);
    }
  }

  const overlapsExistingSpan = (startIdx: number, endIdx: number) =>
    highlightSpans.some(
      (span) => Math.max(span.startIdx, startIdx) < Math.min(span.endIdx, endIdx)
    );

  // 3. Identify Immediately Repeated Words or Phrases (excluding fillers)
  const repetitionOccurrences: string[] = [];

  // 3a. Single repeated word (e.g. "and and")
  for (let i = 0; i < wordTokens.length - 1; i++) {
    if (claimedTokenIndices.has(i) || claimedTokenIndices.has(i + 1)) continue;
    const first = wordTokens[i];
    const second = wordTokens[i + 1];
    if (first.ignoreRepetition || second.ignoreRepetition) continue;
    if (singleWordFillers.has(first.clean) || singleWordFillers.has(second.clean)) continue;
    if (
      /^[a-z]{1,20}$/.test(first.clean) &&
      first.clean === second.clean &&
      !overlapsExistingSpan(first.cleanStartIdx, second.cleanEndIdx)
    ) {
      const text = transcript.slice(first.cleanStartIdx, second.cleanEndIdx);
      highlightSpans.push({
        startIdx: first.cleanStartIdx,
        endIdx: second.cleanEndIdx,
        type: 'repetition',
        text,
        suggestion: `Immediate repetition: "${text}"`,
      });
      repetitionOccurrences.push(`"${first.clean} ${second.clean}"`);
    }
  }

  // 3b. 2-word phrase repetition (e.g. "we need we need")
  for (let i = 0; i < wordTokens.length - 3; i++) {
    if (
      claimedTokenIndices.has(i) ||
      claimedTokenIndices.has(i + 1) ||
      claimedTokenIndices.has(i + 2) ||
      claimedTokenIndices.has(i + 3)
    ) {
      continue;
    }
    const w1 = wordTokens[i];
    const w2 = wordTokens[i + 1];
    const w3 = wordTokens[i + 2];
    const w4 = wordTokens[i + 3];
    if (
      w1.ignoreRepetition ||
      w2.ignoreRepetition ||
      w3.ignoreRepetition ||
      w4.ignoreRepetition
    ) {
      continue;
    }

    if (
      /^[a-z]+$/.test(w1.clean) &&
      /^[a-z]+$/.test(w2.clean) &&
      w1.clean === w3.clean &&
      w2.clean === w4.clean &&
      !overlapsExistingSpan(w1.cleanStartIdx, w4.cleanEndIdx)
    ) {
      const text = transcript.slice(w1.cleanStartIdx, w4.cleanEndIdx);
      highlightSpans.push({
        startIdx: w1.cleanStartIdx,
        endIdx: w4.cleanEndIdx,
        type: 'repetition',
        text,
        suggestion: `Repeated phrase: "${text}"`,
      });
      repetitionOccurrences.push(`"${w1.clean} ${w2.clean} ${w3.clean} ${w4.clean}"`);
    }
  }

  // 4. Repeated Words Inspector (strictly filtered & flagged in code)
  const wordFrequencyMap: Record<
    string,
    { count: number; occurrences: { startIdx: number; endIdx: number }[] }
  > = {};

  for (let i = 0; i < wordTokens.length; i++) {
    if (multiWordFillerTokenIndices.has(i)) continue;
    const token = wordTokens[i];
    if (!/^[a-z]{2,30}$/.test(token.clean)) continue;
    if (isVocabExcludedWord(token.clean, customFillers)) continue;

    if (!wordFrequencyMap[token.clean]) {
      wordFrequencyMap[token.clean] = { count: 0, occurrences: [] };
    }
    wordFrequencyMap[token.clean].count += 1;
    wordFrequencyMap[token.clean].occurrences.push({
      startIdx: token.cleanStartIdx,
      endIdx: token.cleanEndIdx,
    });
  }

  const rawWordStats: RepeatedWordStat[] = Object.entries(wordFrequencyMap).map(
    ([word, data]) => {
      const isCrutch = FLAGGED_CRUTCH_WORDS.has(word);
      const percentageOfSpeech =
        wordCount > 0 ? Number(((data.count / wordCount) * 100).toFixed(1)) : 0;

      let suggestion = CRUTCH_WORDS_MAP[word];
      if (!suggestion) {
        if (data.count >= 4) {
          suggestion = `Used ${data.count} times (${percentageOfSpeech}%). Consider synonyms to bring variety to your presentation.`;
        } else {
          suggestion = `Repeated ${data.count} times (${percentageOfSpeech}% of words) across your speech.`;
        }
      }

      return {
        word,
        count: data.count,
        percentageOfSpeech,
        isCrutchWord: isCrutch,
        occurrences: data.occurrences,
        coachingSuggestion: suggestion,
      };
    }
  );

  const repeatedWordStats = getFlaggedRepeatedWords(rawWordStats, wordCount, customFillers);

  highlightSpans.sort((a, b) => a.startIdx - b.startIdx);

  const fillersCount = Object.values(fillerCountMap).reduce((a, b) => a + b, 0);
  const fillersPerMinute = Number((fillersCount / durationMinutes).toFixed(1));

  const fillerList = Object.entries(fillerCountMap)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count);

  return {
    words,
    transcript,
    durationSeconds,
    pauses,
    longestPauseSeconds,
    totalLongPauses,
    wordCount,
    wordsPerMinute,
    fillersCount,
    fillersPerMinute,
    fillerList,
    repetitionsCount: repetitionOccurrences.length,
    repetitionList: Array.from(new Set(repetitionOccurrences)),
    repeatedWordStats,
    highlightSpans,
  };
}

/**
 * Legacy helper retained for compatibility: converts plain text into synthetic evenly spaced words
 * and delegates to analyzeTranscriptWords.
 */
export function analyzeTranscriptText(
  transcript: string,
  durationSeconds: number,
  customFillers: string[] = []
): TextAnalysisResult {
  const tokens = (transcript || '').trim().split(/\s+/).filter(Boolean);
  const safeDuration = Math.max(0.1, durationSeconds);
  const step = tokens.length > 0 ? safeDuration / tokens.length : 0;

  const syntheticWords: TranscriptWord[] = tokens.map((word, idx) => ({
    word,
    start: Number((idx * step).toFixed(3)),
    end: Number(((idx + 1) * step).toFixed(3)),
  }));

  return analyzeTranscriptWords(syntheticWords, durationSeconds, customFillers);
}

/**
 * Computes the user's top 3 fillers across all runs in code, along with rising/falling trend vs the previous run.
 */
export function computeFillerProfile(
  attempts: SpeechAttempt[],
  currentAttempt: SpeechAttempt,
  previousAttempt?: SpeechAttempt | null
): FillerProfileEntry[] {
  const sourceAttempts = attempts.some((a) => a.id === currentAttempt.id)
    ? attempts
    : [...attempts, currentAttempt];

  const rateSums: Record<string, number> = {};
  const rateCounts: Record<string, number> = {};

  for (const att of sourceAttempts) {
    const durMin = Math.max(0.1, (att.metrics.duration.rawNumericValue || att.audioDuration || 60) / 60);
    for (const entry of att.fillerList || []) {
      const key = (entry.word || '').trim().toLowerCase();
      if (!key || entry.count <= 0) continue;
      const rate = entry.count / durMin;
      rateSums[key] = (rateSums[key] || 0) + rate;
      rateCounts[key] = (rateCounts[key] || 0) + 1;
    }
  }

  const currentDurMin = Math.max(0.1, (currentAttempt.metrics.duration.rawNumericValue || currentAttempt.audioDuration || 60) / 60);
  const currentRates: Record<string, number> = {};
  for (const entry of currentAttempt.fillerList || []) {
    const key = (entry.word || '').trim().toLowerCase();
    if (key) {
      currentRates[key] = (currentRates[key] || 0) + entry.count / currentDurMin;
    }
  }

  const prevDurMin = previousAttempt ? Math.max(0.1, (previousAttempt.metrics.duration.rawNumericValue || previousAttempt.audioDuration || 60) / 60) : 1;
  const prevRates: Record<string, number> = {};
  if (previousAttempt) {
    for (const entry of previousAttempt.fillerList || []) {
      const key = (entry.word || '').trim().toLowerCase();
      if (key) {
        prevRates[key] = (prevRates[key] || 0) + entry.count / prevDurMin;
      }
    }
  }

  const avgRates: Record<string, number> = {};
  for (const [key, sum] of Object.entries(rateSums)) {
    avgRates[key] = sum / (rateCounts[key] || 1);
  }

  return Object.entries(avgRates)
    .sort(([wordA, rateA], [wordB, rateB]) => {
      if (rateB !== rateA) return rateB - rateA;
      const currDiff = (currentRates[wordB] || 0) - (currentRates[wordA] || 0);
      if (currDiff !== 0) return currDiff;
      return wordA.localeCompare(wordB);
    })
    .slice(0, 3)
    .map(([word, totalRatePerMinute]) => {
      const currentRatePerMinute = Number((currentRates[word] || 0).toFixed(1));
      const avgRateRounded = Number(totalRatePerMinute.toFixed(1));
      if (!previousAttempt) {
        return {
          word,
          totalRatePerMinute: avgRateRounded,
          currentRatePerMinute,
          previousRatePerMinute: null,
          trend: 'first_run',
          trendNote: `${currentRatePerMinute}/min in this run (first run baseline)`,
        };
      }

      const previousRatePerMinute = Number((prevRates[word] || 0).toFixed(1));
      const diff = Number((currentRatePerMinute - previousRatePerMinute).toFixed(1));
      if (diff > 0.05) {
        return {
          word,
          totalRatePerMinute: avgRateRounded,
          currentRatePerMinute,
          previousRatePerMinute,
          trend: 'rising',
          trendNote: `Rising rate vs prev (${previousRatePerMinute}/min → ${currentRatePerMinute}/min)`,
        };
      }
      if (diff < -0.05) {
        return {
          word,
          totalRatePerMinute: avgRateRounded,
          currentRatePerMinute,
          previousRatePerMinute,
          trend: 'falling',
          trendNote: `Falling rate vs prev (${previousRatePerMinute}/min → ${currentRatePerMinute}/min)`,
        };
      }
      return {
        word,
        totalRatePerMinute: avgRateRounded,
        currentRatePerMinute,
        previousRatePerMinute,
        trend: 'steady',
        trendNote: `Steady rate vs prev (${previousRatePerMinute}/min → ${currentRatePerMinute}/min)`,
      };
    });
}

/**
 * Computes verbatim metrics (fillers, pace, pauses >1s) strictly for a selected slice of words
 * by shifting word timestamps relative to the start of the slice.
 */
export function analyzeTranscriptSection(
  attempt: SpeechAttempt,
  firstWordIdx: number,
  lastWordIdx: number,
  sectionText: string,
  customFillers: string[] = []
): TextAnalysisResult {
  const startIdx = Math.max(0, Math.min(firstWordIdx, lastWordIdx));
  const endIdx = Math.max(firstWordIdx, lastWordIdx);

  if (attempt.words && attempt.words.length > endIdx) {
    const slicedWords = attempt.words.slice(startIdx, endIdx + 1);
    const offset = slicedWords[0]?.start ?? 0;
    const shiftedWords: TranscriptWord[] = slicedWords.map((w) => {
      const shiftedStart = Math.max(0, Number((w.start - offset).toFixed(3)));
      const shiftedEnd = Math.max(shiftedStart, Number((w.end - offset).toFixed(3)));
      return {
        word: w.word,
        start: shiftedStart,
        end: shiftedEnd,
      };
    });

    const rawSpan =
      slicedWords.length > 0
        ? Math.max(0.5, slicedWords[slicedWords.length - 1].end - offset)
        : 0.5;

    return analyzeTranscriptWords(shiftedWords, rawSpan, customFillers);
  }

  const sliceTokens = (sectionText || '').trim().split(/\s+/).filter(Boolean);
  const ratio =
    attempt.wordCount > 0 ? sliceTokens.length / attempt.wordCount : 0.25;
  const estimatedDuration = Math.max(1, attempt.audioDuration * ratio);
  return analyzeTranscriptText(sectionText, estimatedDuration, customFillers);
}

interface ComparisonToken {
  raw: string;
  clean: string;
}

function tokenizeForScriptComparison(text: string): ComparisonToken[] {
  const rawMatches = (text || '').trim().match(/\S+/g) || [];
  const tokens: ComparisonToken[] = [];

  for (const raw of rawMatches) {
    const clean = raw
      .toLowerCase()
      .replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, '');
    if (clean.length > 0) {
      tokens.push({ raw, clean });
    }
  }

  return tokens;
}

/**
 * Compares a pasted script against the spoken transcript strictly in code using LCS word alignment.
 * Identifies matched words, skipped script words (red), extra/improvised spoken words (blue),
 * and % of script words covered.
 */
export function compareScriptToTranscript(
  scriptText: string,
  transcript: string
): ScriptComparisonResult {
  const scriptTokens = tokenizeForScriptComparison(scriptText);
  const spokenTokens = tokenizeForScriptComparison(transcript);

  const m = scriptTokens.length;
  const n = spokenTokens.length;

  if (m === 0) {
    return {
      coveragePercent: 0,
      totalScriptWords: 0,
      matchedCount: 0,
      skippedCount: 0,
      extraCount: n,
      items: spokenTokens.map((t) => ({ text: t.raw, status: 'extra' })),
    };
  }

  if (n === 0) {
    return {
      coveragePercent: 0,
      totalScriptWords: m,
      matchedCount: 0,
      skippedCount: m,
      extraCount: 0,
      items: scriptTokens.map((t) => ({ text: t.raw, status: 'skipped' })),
    };
  }

  const items: ScriptDiffToken[] = [];
  let matchedCount = 0;
  let skippedCount = 0;
  let extraCount = 0;

  if (m * n <= 2_500_000) {
    const cols = n + 1;
    const dp = new Uint32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i--) {
      const sWord = scriptTokens[i].clean;
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;

      for (let j = n - 1; j >= 0; j--) {
        if (sWord === spokenTokens[j].clean) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const skipScript = dp[nextRowOffset + j];
          const skipSpoken = dp[rowOffset + j + 1];
          dp[rowOffset + j] = skipScript >= skipSpoken ? skipScript : skipSpoken;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (scriptTokens[i].clean === spokenTokens[j].clean) {
        items.push({ text: spokenTokens[j].raw, status: 'matched' });
        matchedCount += 1;
        i += 1;
        j += 1;
      } else {
        const skipScriptScore = dp[(i + 1) * cols + j];
        const skipSpokenScore = dp[i * cols + (j + 1)];
        if (skipScriptScore >= skipSpokenScore) {
          items.push({ text: scriptTokens[i].raw, status: 'skipped' });
          skippedCount += 1;
          i += 1;
        } else {
          items.push({ text: spokenTokens[j].raw, status: 'extra' });
          extraCount += 1;
          j += 1;
        }
      }
    }

    while (i < m) {
      items.push({ text: scriptTokens[i].raw, status: 'skipped' });
      skippedCount += 1;
      i += 1;
    }

    while (j < n) {
      items.push({ text: spokenTokens[j].raw, status: 'extra' });
      extraCount += 1;
      j += 1;
    }
  } else {
    const LOOKAHEAD = 30;
    let i = 0;
    let j = 0;

    while (i < m && j < n) {
      if (scriptTokens[i].clean === spokenTokens[j].clean) {
        items.push({ text: spokenTokens[j].raw, status: 'matched' });
        matchedCount += 1;
        i += 1;
        j += 1;
        continue;
      }

      let bestShiftI = -1;
      let bestShiftJ = -1;
      let bestCost = Infinity;

      const maxDi = Math.min(LOOKAHEAD, m - i);
      const maxDj = Math.min(LOOKAHEAD, n - j);
      for (let di = 0; di < maxDi; di++) {
        for (let dj = 0; dj < maxDj; dj++) {
          if (di + dj >= bestCost) break;
          if (scriptTokens[i + di].clean === spokenTokens[j + dj].clean) {
            bestCost = di + dj;
            bestShiftI = di;
            bestShiftJ = dj;
            break;
          }
        }
      }

      if (bestShiftI === -1) {
        items.push({ text: scriptTokens[i].raw, status: 'skipped' });
        skippedCount += 1;
        i += 1;
      } else {
        for (let di = 0; di < bestShiftI; di++) {
          items.push({ text: scriptTokens[i + di].raw, status: 'skipped' });
          skippedCount += 1;
        }
        for (let dj = 0; dj < bestShiftJ; dj++) {
          items.push({ text: spokenTokens[j + dj].raw, status: 'extra' });
          extraCount += 1;
        }
        i += bestShiftI;
        j += bestShiftJ;
      }
    }

    while (i < m) {
      items.push({ text: scriptTokens[i].raw, status: 'skipped' });
      skippedCount += 1;
      i += 1;
    }

    while (j < n) {
      items.push({ text: spokenTokens[j].raw, status: 'extra' });
      extraCount += 1;
      j += 1;
    }
  }

  const coveragePercent = Math.round((matchedCount / m) * 100);

  return {
    coveragePercent,
    totalScriptWords: m,
    matchedCount,
    skippedCount,
    extraCount,
    items,
  };
}

export function generateCommentThreadsForAttempt(attempt: SpeechAttempt): CommentThreadItem[] {
  if (attempt.commentThreads && attempt.commentThreads.length > 0) {
    return attempt.commentThreads;
  }

  const threads: CommentThreadItem[] = [];
  let idCounter = 1;

  for (const span of attempt.highlightSpans || []) {
    if (span.type === 'filler') {
      const matchWord = (attempt.words || []).find(
        (w) => w.word.toLowerCase() === span.text.toLowerCase() || span.text.toLowerCase().includes(w.word.toLowerCase())
      );
      const startTime = matchWord ? matchWord.start : 0;
      const m = Math.floor(startTime / 60);
      const s = Math.floor(startTime % 60);
      const timeStr = `${m}:${s < 10 ? '0' : ''}${s}`;
      threads.push({
        id: `thread-filler-${idCounter++}`,
        metricId: 'fillers',
        timestampSeconds: startTime,
        observation: `${timeStr}: '${span.text}' filler word`,
        status: 'open',
        action: 'normal',
        replies: [],
      });
    } else if (span.type === 'repetition') {
      const matchWord = (attempt.words || []).find(
        (w) => w.word.toLowerCase() === span.text.toLowerCase() || span.text.toLowerCase().includes(w.word.toLowerCase())
      );
      const startTime = matchWord ? matchWord.start : 0;
      const m = Math.floor(startTime / 60);
      const s = Math.floor(startTime % 60);
      const timeStr = `${m}:${s < 10 ? '0' : ''}${s}`;
      threads.push({
        id: `thread-repeat-${idCounter++}`,
        metricId: 'repetition',
        timestampSeconds: startTime,
        observation: `${timeStr}: repeated word '${span.text}'`,
        status: 'open',
        action: 'normal',
        replies: [],
      });
    }
  }

  for (const pause of attempt.pauses || []) {
    if (pause.duration > 1) {
      const m = Math.floor(pause.start / 60);
      const s = Math.floor(pause.start % 60);
      const timeStr = `${m}:${s < 10 ? '0' : ''}${s}`;
      threads.push({
        id: `thread-pause-${idCounter++}`,
        metricId: 'pauses',
        timestampSeconds: pause.start,
        observation: `${timeStr}: ${pause.duration.toFixed(1)}s pause`,
        status: 'open',
        action: 'normal',
        replies: [],
      });
    }
  }

  return threads.sort((a, b) => a.timestampSeconds - b.timestampSeconds);
}
