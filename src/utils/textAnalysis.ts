import { HighlightedSpan, RepeatedWordStat } from '../types/speech';

// Target filler words and phrases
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
];

const FILLER_EXPLANATIONS: Record<string, { explanation: string; suggestion: string }> = {
  um: {
    explanation: 'Hesitation sound used while searching for the next word.',
    suggestion: 'Close your mouth and take a silent half-second breath instead of saying "um".',
  },
  uh: {
    explanation: 'Vocalized pause that interrupts sentence flow.',
    suggestion: 'Pause silently for a beat—audiences perceive silent pauses as confidence.',
  },
  like: {
    explanation: 'Conversational filler that weakens precision in formal presentations.',
    suggestion: 'Drop "like" or replace with "for example" or "such as" when giving examples.',
  },
  'you know': {
    explanation: 'Verbal check-in phrase that adds clutter without new meaning.',
    suggestion: 'State your point directly and let the audience absorb it.',
  },
  actually: {
    explanation: 'Qualifying filler word often used out of habit.',
    suggestion: 'Remove "actually" to make your statement sound more authoritative.',
  },
  basically: {
    explanation: 'Crutch word that can make complex points sound overly casual.',
    suggestion: 'Start directly with the core takeaway instead of "basically".',
  },
};

// Common crutch words that speakers lean on excessively (flagged at >= 3 occurrences)
export const CRUTCH_WORDS_MAP: Record<string, string> = {
  so: 'Coach suggestion: Avoid opening every new thought with "so". Pause silently instead.',
  really: 'Coach suggestion: Remove "really" to sound more confident and decisive.',
  just: 'Coach suggestion: Minimizes your credibility. State your points assertively.',
  okay: 'Coach suggestion: Replace transition "okay" with a brief silent pause.',
  yeah: 'Coach suggestion: Drop conversational "yeah" and deliver your next point cleanly.',
  anyway: 'Coach suggestion: Use a clear transition phrase instead of "anyway".',
  right: 'Coach suggestion: Avoid checking for audience approval repeatedly.',
  literally: 'Coach suggestion: Seldom literal; trimming it eliminates verbal clutter.',
  honestly: 'Coach suggestion: Unintentionally implies preceding statements were doubtful.',
  stuff: 'Coach suggestion: Too vague. Replace with specific nouns (e.g. "evidence", "findings", "materials").',
  thing: 'Coach suggestion: Replace with a concrete noun to make your message vivid.',
};

// Core filler phrases always excluded from Repeated Words Inspector & Repeated words metric
const CORE_REPEATED_EXCLUDED_FILLERS = [
  'um',
  'uh',
  'er',
  'ah',
  'like',
  'you know',
  'basically',
  'actually',
  'matlab',
  'toh',
];

// Intentional rhetorical emphasis phrases/patterns (never penalized)
const EMPHATIC_DOUBLING_WORDS = new Set([
  'never',
  'always',
  'far',
  'much',
  'more',
  'long',
  'many',
  'deep',
  'hard',
  'slow',
  'fast',
]);

// Common functional stop words to exclude from repeated words analysis
const STOP_WORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are',
  'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but',
  'by', 'can', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for', 'from',
  'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him',
  'himself', 'his', 'how', 'i', "i'm", 'if', 'in', 'into', 'is', 'it', "it's", 'its', 'itself', 'me', 'more',
  'most', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or', 'other',
  'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should',
  'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then',
  'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up',
  'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom',
  'why', 'will', 'with', 'would', 'you', "you're", 'your', 'yours', 'yourself', 'yourselves',
]);

export interface TextAnalysisResult {
  wordCount: number;
  wordsPerMinute: number;
  fillersCount: number;
  fillersPerMinute: number;
  fillerList: { word: string; count: number }[];
  repetitionsCount: number; // false starts count (kept for compatibility)
  repetitionList: string[];
  falseStartsCount: number;
  falseStartList: string[];
  repeatedPhrasesCount: number;
  repeatedPhraseList: { phrase: string; count: number }[];
  intentionalRepetitionsCount: number;
  repetitionPercentage: number; // % of total spoken words (excluding intentional emphasis)
  repeatedWordStats: RepeatedWordStat[];
  highlightSpans: HighlightedSpan[];
}

function hasOverlap(spans: HighlightedSpan[], startIdx: number, endIdx: number): boolean {
  return spans.some((span) => Math.max(span.startIdx, startIdx) < Math.min(span.endIdx, endIdx));
}

export const LANGUAGE_FILLER_PACKS: Record<string, string[]> = {
  en: ['basically', 'actually', 'you know'],
  en_hi: ['matlab', 'yaani', 'toh', 'na', 'arrey'],
  en_ta: ['vandhu', 'appo', 'enna', 'illa', 'aprom'],
  other: ['euh', 'este', 'also', 'bueno'],
};

export function analyzeScriptAlignment(
  transcript: string,
  scriptText: string
): {
  coveragePercent: number;
  matchedWords: number;
  skippedWords: string[];
  improvisedWords: string[];
} {
  const normWords = (s: string) =>
    (s.toLowerCase().match(/\b[a-z0-9']+\b/g) || []);

  const scriptTokens = normWords(scriptText);
  const speechTokens = normWords(transcript);

  if (scriptTokens.length === 0) {
    return {
      coveragePercent: 100,
      matchedWords: speechTokens.length,
      skippedWords: [],
      improvisedWords: [],
    };
  }

  const scriptSet = new Set(scriptTokens);
  const speechSet = new Set(speechTokens);

  let matched = 0;
  const skippedWords: string[] = [];
  const improvisedWords: string[] = [];

  scriptTokens.forEach((w) => {
    if (speechSet.has(w)) {
      matched++;
    } else if (!skippedWords.includes(w) && skippedWords.length < 10) {
      skippedWords.push(w);
    }
  });

  speechTokens.forEach((w) => {
    if (!scriptSet.has(w) && !improvisedWords.includes(w) && improvisedWords.length < 10) {
      improvisedWords.push(w);
    }
  });

  const coveragePercent = Math.min(
    100,
    Math.round((matched / Math.max(1, scriptTokens.length)) * 100)
  );

  return {
    coveragePercent,
    matchedWords: matched,
    skippedWords,
    improvisedWords,
  };
}

/**
 * Analyzes transcript strictly in code for repeatable metrics:
 * word count, WPM, fillers, false starts, repeated phrases, repeated words,
 * intentional rhetorical repetition detection, and clickable highlight spans.
 */
export function analyzeTranscriptText(
  transcript: string,
  durationSeconds: number,
  customFillers: string[] = [],
  excludedFillers: string[] = []
): TextAnalysisResult {
  const cleanTranscript = (transcript || '').trim();
  const durationMinutes = Math.max(0.1, durationSeconds / 60);

  // 1. Extract words
  const wordsMatch = cleanTranscript.match(/\b[a-zA-Z0-9']+\b/g);
  const wordCount = wordsMatch ? wordsMatch.length : 0;
  const wordsPerMinute = Math.round(wordCount / durationMinutes);

  const highlightSpans: HighlightedSpan[] = [];

  // 2. Detect Intentional Rhetorical Repetition (Anaphora at sentence starts & emphatic triads)
  const sentences = cleanTranscript
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const anaphoraOpeners = new Set<string>();
  for (let i = 1; i < sentences.length; i++) {
    const prevWords = sentences[i - 1].toLowerCase().match(/\b[a-z]+\b/g) || [];
    const currWords = sentences[i].toLowerCase().match(/\b[a-z]+\b/g) || [];
    if (prevWords.length >= 2 && currWords.length >= 2) {
      const prevTwo = `${prevWords[0]} ${prevWords[1]}`;
      const currTwo = `${currWords[0]} ${currWords[1]}`;
      if (prevTwo === currTwo) {
        anaphoraOpeners.add(currTwo);
      }
    }
  }

  let intentionalRepetitionsCount = anaphoraOpeners.size;

  // 3. Identify Fillers (highlighted in Orange in UI)
  const fillerCountMap: Record<string, number> = {};
  const normalizedExcluded = new Set(excludedFillers.map((f) => f.toLowerCase().trim()));
  const combinedFillers = Array.from(new Set([...FILLER_DICTIONARY, ...customFillers]))
    .map((f) => f.trim())
    .filter((f) => f.length > 0 && !normalizedExcluded.has(f.toLowerCase()));

  const sortedFillers = combinedFillers.sort((a, b) => b.length - a.length);

  sortedFillers.forEach((filler) => {
    const escaped = filler.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');

    let match: RegExpExecArray | null;
    while ((match = regex.exec(cleanTranscript)) !== null) {
      const startIdx = match.index;
      const endIdx = startIdx + match[0].length;

      if (!hasOverlap(highlightSpans, startIdx, endIdx)) {
        const key = filler.toLowerCase();
        const info = FILLER_EXPLANATIONS[key];
        highlightSpans.push({
          startIdx,
          endIdx,
          type: 'filler',
          text: match[0],
          explanation:
            info?.explanation ||
            `Filler word/phrase ("${match[0]}") that adds verbal clutter without advancing your point.`,
          suggestion:
            info?.suggestion ||
            `Replace "${match[0]}" with a silent 0.5–1 second pause to sound more composed.`,
        });

        fillerCountMap[key] = (fillerCountMap[key] || 0) + 1;
      }
    }
  });

  // 4. Identify False Starts (immediate stammers / self-corrections -> highlighted in Yellow)
  const falseStartList: string[] = [];
  let falseStartWordTokens = 0;

  // 4a. Hyphenated word stammers like "th-that" or "w-we"
  const hyphenStammerRegex = /\b([a-zA-Z]{1,3})-[a-zA-Z]{2,20}\b/g;
  let hyphenMatch: RegExpExecArray | null;
  while ((hyphenMatch = hyphenStammerRegex.exec(cleanTranscript)) !== null) {
    const startIdx = hyphenMatch.index;
    const endIdx = startIdx + hyphenMatch[0].length;
    if (!hasOverlap(highlightSpans, startIdx, endIdx)) {
      highlightSpans.push({
        startIdx,
        endIdx,
        type: 'false_start',
        text: hyphenMatch[0],
        explanation: `False start / vocal stammer on "${hyphenMatch[0]}".`,
        suggestion: 'Slow down slightly at the start of the phrase and take a steady breath.',
      });
      falseStartList.push(`"${hyphenMatch[0]}"`);
      falseStartWordTokens += 1;
    }
  }

  // 4b. Immediate single-word false start: "and and", "the, the", "I— I"
  const singleRepeatRegex = /\b([a-zA-Z]{1,20})(?:[,\u2014—-]*\s+)([a-zA-Z]{1,20})\b/gi;
  let singleMatch: RegExpExecArray | null;
  while ((singleMatch = singleRepeatRegex.exec(cleanTranscript)) !== null) {
    const firstWord = singleMatch[1].toLowerCase();
    const secondWord = singleMatch[2].toLowerCase();

    if (firstWord === secondWord && firstWord.length > 0) {
      // Do not penalize intentional emphatic doubling like "very, very" or "never, never"
      if (EMPHATIC_DOUBLING_WORDS.has(firstWord) && singleMatch[0].includes(',')) {
        intentionalRepetitionsCount += 1;
        continue;
      }

      const startIdx = singleMatch.index;
      const endIdx = startIdx + singleMatch[0].length;

      if (!hasOverlap(highlightSpans, startIdx, endIdx)) {
        highlightSpans.push({
          startIdx,
          endIdx,
          type: 'false_start',
          text: singleMatch[0],
          explanation: `False start: immediate word repetition ("${singleMatch[0]}").`,
          suggestion:
            'If you stumble on a word, pause silently for half a second instead of repeating it.',
        });
        falseStartList.push(`"${singleMatch[0]}"`);
        falseStartWordTokens += 1;
      }
    }
  }

  // 4c. Immediate 2-word false start: "we had, we had", "I think I think"
  const immediatePhraseRegex = /\b([a-zA-Z]+\s+[a-zA-Z]+)(?:[,\u2014—-]*\s+)([a-zA-Z]+\s+[a-zA-Z]+)\b/gi;
  let immPhraseMatch: RegExpExecArray | null;
  while ((immPhraseMatch = immediatePhraseRegex.exec(cleanTranscript)) !== null) {
    const phrase1 = immPhraseMatch[1].toLowerCase().replace(/\s+/g, ' ');
    const phrase2 = immPhraseMatch[2].toLowerCase().replace(/\s+/g, ' ');

    if (phrase1 === phrase2) {
      const startIdx = immPhraseMatch.index;
      const endIdx = startIdx + immPhraseMatch[0].length;

      if (!hasOverlap(highlightSpans, startIdx, endIdx)) {
        highlightSpans.push({
          startIdx,
          endIdx,
          type: 'false_start',
          text: immPhraseMatch[0],
          explanation: `False start: repeated phrase while restarting a thought ("${immPhraseMatch[0]}").`,
          suggestion:
            'Finish your breath before starting the sentence so the full clause comes out cleanly.',
        });
        falseStartList.push(`"${immPhraseMatch[0]}"`);
        falseStartWordTokens += 2;
      }
    }
  }

  // 5. Identify Repeated Phrases across the presentation (2-3 word phrases used >= 2 times, excluding anaphora)
  const tokenPositions: { word: string; raw: string; startIdx: number; endIdx: number }[] = [];
  const tokenRegex = /\b[a-zA-Z'’]{2,30}\b/g;
  let tok: RegExpExecArray | null;
  while ((tok = tokenRegex.exec(cleanTranscript)) !== null) {
    tokenPositions.push({
      word: tok[0].toLowerCase().replace(/’/g, "'"),
      raw: tok[0],
      startIdx: tok.index,
      endIdx: tok.index + tok[0].length,
    });
  }

  const excludedFillerSet = new Set(
    [...CORE_REPEATED_EXCLUDED_FILLERS, ...customFillers]
      .map((f) => f.toLowerCase().trim())
      .filter(Boolean)
  );

  const isExcludedFillerToken = (t: { word: string; startIdx: number; endIdx: number }): boolean => {
    if (excludedFillerSet.has(t.word)) return true;
    // Also exclude tokens falling inside a multi-word excluded filler span (e.g. "you know")
    return highlightSpans.some(
      (s) =>
        s.type === 'filler' &&
        t.startIdx >= s.startIdx &&
        t.endIdx <= s.endIdx &&
        excludedFillerSet.has(s.text.toLowerCase().trim())
    );
  };

  const phraseMap: Record<
    string,
    { count: number; occurrences: { startIdx: number; endIdx: number; text: string }[] }
  > = {};

  for (let i = 0; i < tokenPositions.length - 1; i++) {
    const w1 = tokenPositions[i];
    const w2 = tokenPositions[i + 1];
    // Must be adjacent (no sentence break between them)
    const between = cleanTranscript.slice(w1.endIdx, w2.startIdx);
    if (/[.!?]/.test(between)) continue;

    // Require at least one non-stop, non-filler word
    if (
      (STOP_WORDS.has(w1.word) || isExcludedFillerToken(w1)) &&
      (STOP_WORDS.has(w2.word) || isExcludedFillerToken(w2))
    ) {
      continue;
    }

    const bigram = `${w1.word} ${w2.word}`;
    if (anaphoraOpeners.has(bigram)) continue; // intentional emphasis, do not penalize

    if (!phraseMap[bigram]) {
      phraseMap[bigram] = { count: 0, occurrences: [] };
    }
    phraseMap[bigram].count += 1;
    phraseMap[bigram].occurrences.push({
      startIdx: w1.startIdx,
      endIdx: w2.endIdx,
      text: cleanTranscript.slice(w1.startIdx, w2.endIdx),
    });
  }

  const repeatedPhraseList = Object.entries(phraseMap)
    .filter(([, data]) => data.count >= 2)
    .map(([phrase, data]) => ({ phrase, count: data.count, occurrences: data.occurrences }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  // Highlight repeated phrases (>= 3 uses) in Red
  let repeatedPhrasePenaltyTokens = 0;
  repeatedPhraseList.forEach((p) => {
    if (p.count >= 3) {
      repeatedPhrasePenaltyTokens += (p.count - 1) * 2;
    }
    p.occurrences.forEach((occ, idx) => {
      if (idx > 0 && !hasOverlap(highlightSpans, occ.startIdx, occ.endIdx)) {
        highlightSpans.push({
          startIdx: occ.startIdx,
          endIdx: occ.endIdx,
          type: 'repetition',
          text: occ.text,
          explanation: `Repeated phrase: "${p.phrase}" was used ${p.count} times in your presentation.`,
          suggestion: `Vary your phrasing or use a concise synonym instead of repeating "${p.phrase}".`,
        });
      }
    });
  });

  // 6. Detailed Repeated Words Breakdown (Crutch words >= 3 or general words >= 4 or >= 1% of all words)
  // Excludes all filler words (core + custom) and common stopwords.
  const wordFrequencyMap: Record<
    string,
    { count: number; occurrences: { startIdx: number; endIdx: number }[] }
  > = {};

  tokenPositions.forEach((t) => {
    if (isExcludedFillerToken(t) || STOP_WORDS.has(t.word)) {
      return;
    }

    if (!wordFrequencyMap[t.word]) {
      wordFrequencyMap[t.word] = { count: 0, occurrences: [] };
    }
    wordFrequencyMap[t.word].count += 1;
    wordFrequencyMap[t.word].occurrences.push({
      startIdx: t.startIdx,
      endIdx: t.endIdx,
    });
  });

  const repeatedWordStats: RepeatedWordStat[] = Object.entries(wordFrequencyMap)
    .filter(([, data]) => data.count >= 2)
    .filter(([word, data]) => {
      const isCrutch = word in CRUTCH_WORDS_MAP;
      if (isCrutch && data.count >= 3) return true;
      const pct = wordCount > 0 ? (data.count / wordCount) * 100 : 0;
      return data.count >= 4 || pct >= 1.0;
    })
    .map(([word, data]) => {
      const isCrutch = word in CRUTCH_WORDS_MAP;
      let suggestion = CRUTCH_WORDS_MAP[word];
      if (!suggestion) {
        if (data.count >= 4) {
          suggestion = `Used ${data.count} times. Consider synonyms to bring variety to your presentation.`;
        } else {
          suggestion = `Repeated ${data.count} times (${wordCount > 0 ? ((data.count / wordCount) * 100).toFixed(1) : '0'}% of words).`;
        }
      }

      const percentageOfSpeech =
        wordCount > 0 ? Number(((data.count / wordCount) * 100).toFixed(1)) : 0;

      return {
        word,
        count: data.count,
        percentageOfSpeech,
        isCrutchWord: isCrutch,
        occurrences: data.occurrences,
        coachingSuggestion: suggestion,
      };
    })
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.isCrutchWord !== b.isCrutchWord) {
        return a.isCrutchWord ? -1 : 1;
      }
      return b.percentageOfSpeech - a.percentageOfSpeech;
    });

  // Highlight and score ONLY the flagged repeated words list
  let repeatedWordPenaltyTokens = 0;
  repeatedWordStats.forEach((stat) => {
    const baseline = stat.isCrutchWord ? 1 : Math.min(2, stat.count - 1);
    repeatedWordPenaltyTokens += Math.max(1, stat.count - baseline);

    stat.occurrences.forEach((occ, idx) => {
      if (idx >= baseline && !hasOverlap(highlightSpans, occ.startIdx, occ.endIdx)) {
        highlightSpans.push({
          startIdx: occ.startIdx,
          endIdx: occ.endIdx,
          type: 'repetition',
          text: cleanTranscript.slice(occ.startIdx, occ.endIdx),
          explanation: stat.isCrutchWord
            ? `Overused crutch word: "${stat.word}" appears ${stat.count} times (${stat.percentageOfSpeech}% of words).`
            : `Flagged repeated word: "${stat.word}" appears ${stat.count} times (${stat.percentageOfSpeech}% of your presentation).`,
          suggestion:
            stat.coachingSuggestion ||
            `Try substituting a synonym for "${stat.word}" to keep your language fresh.`,
        });
      }
    });
  });

  // Sort highlight spans ascending
  highlightSpans.sort((a, b) => a.startIdx - b.startIdx);

  const fillersCount = Object.values(fillerCountMap).reduce((a, b) => a + b, 0);
  const fillersPerMinute = Number((fillersCount / durationMinutes).toFixed(1));

  const fillerList = Object.entries(fillerCountMap)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count);

  const falseStartsCount = falseStartList.length;
  const repetitionPercentage =
    wordCount > 0
      ? Number(
          Math.min(100, (repeatedWordPenaltyTokens / wordCount) * 100).toFixed(1)
        )
      : 0;

  return {
    wordCount,
    wordsPerMinute,
    fillersCount,
    fillersPerMinute,
    fillerList,
    repetitionsCount: falseStartsCount,
    repetitionList: Array.from(new Set(falseStartList)),
    falseStartsCount,
    falseStartList: Array.from(new Set(falseStartList)),
    repeatedPhrasesCount: repeatedPhraseList.length,
    repeatedPhraseList: repeatedPhraseList.map(({ phrase, count }) => ({ phrase, count })),
    intentionalRepetitionsCount,
    repetitionPercentage,
    repeatedWordStats,
    highlightSpans,
  };
}
