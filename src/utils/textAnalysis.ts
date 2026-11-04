import { HighlightedSpan, RepeatedWordStat } from '../types/speech';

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
];

// Common crutch words that speakers lean on excessively
export const CRUTCH_WORDS_MAP: Record<string, string> = {
  basically: 'Coach suggestion: Drop this word. Your point is already authoritative without it.',
  actually: 'Coach suggestion: Often used defensively. State your point directly without qualification.',
  like: 'Coach suggestion: Insert a silent 1-second breath instead of "like".',
  literally: 'Coach suggestion: Seldom literal; trimming it eliminates verbal clutter.',
  stuff: 'Coach suggestion: Too vague. Replace with specific nouns (e.g. "evidence", "findings", "materials").',
  things: 'Coach suggestion: Replace with concrete nouns to make your message vivid.',
  very: 'Coach suggestion: Use stronger specific adjectives (e.g. "crucial" instead of "very important").',
  really: 'Coach suggestion: Remove "really" to sound more confident and decisive.',
  obviously: 'Coach suggestion: Can alienate listeners who do not already know.',
  honestly: 'Coach suggestion: Unintentionally implies preceding statements were doubtful.',
  just: 'Coach suggestion: Minimizes your credibility. State your recommendations assertively.',
  so: 'Coach suggestion: Avoid opening every new thought with "so". Pause instead.',
  right: 'Coach suggestion: Avoid checking for audience approval repeatedly.',
};

// Common functional stop words to exclude from general content word repetition
const STOP_WORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are',
  'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but',
  'by', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for', 'from',
  'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him',
  'himself', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'me', 'more',
  'most', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or', 'other',
  'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should',
  'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then',
  'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up',
  'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom',
  'why', 'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves',
]);

export interface TextAnalysisResult {
  wordCount: number;
  wordsPerMinute: number;
  fillersCount: number;
  fillersPerMinute: number;
  fillerList: { word: string; count: number }[];
  repetitionsCount: number;
  repetitionList: string[];
  repeatedWordStats: RepeatedWordStat[]; // Detailed breakdown of repeatedly used words
  highlightSpans: HighlightedSpan[];
}

/**
 * Analyzes transcript strictly in code for repeatable metrics:
 * word count, WPM, fillers, immediate repetitions, repeated words breakdown, and highlight spans.
 */
export function analyzeTranscriptText(
  transcript: string,
  durationSeconds: number
): TextAnalysisResult {
  const cleanTranscript = (transcript || '').trim();
  const durationMinutes = Math.max(0.1, durationSeconds / 60);

  // 1. Extract words (tokenized)
  const wordsMatch = cleanTranscript.match(/\b[a-zA-Z0-9']+\b/g);
  const wordCount = wordsMatch ? wordsMatch.length : 0;
  const wordsPerMinute = Math.round(wordCount / durationMinutes);

  const highlightSpans: HighlightedSpan[] = [];

  // 2. Identify Fillers
  const fillerCountMap: Record<string, number> = {};

  // Sort fillers by length descending so multi-word fillers like "you know" match before "you"
  const sortedFillers = [...FILLER_DICTIONARY].sort((a, b) => b.length - a.length);

  sortedFillers.forEach((filler) => {
    const escaped = filler.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');

    let match: RegExpExecArray | null;
    while ((match = regex.exec(cleanTranscript)) !== null) {
      const startIdx = match.index;
      const endIdx = startIdx + match[0].length;

      // Ensure no overlap with already matched spans
      const overlaps = highlightSpans.some(
        (span) => Math.max(span.startIdx, startIdx) < Math.min(span.endIdx, endIdx)
      );

      if (!overlaps) {
        highlightSpans.push({
          startIdx,
          endIdx,
          type: 'filler',
          text: match[0],
          suggestion: `Filler sound/word: "${match[0]}"`,
        });

        const key = filler.toLowerCase();
        fillerCountMap[key] = (fillerCountMap[key] || 0) + 1;
      }
    }
  });

  // 3. Identify Immediately Repeated Words or Phrases
  const repetitionOccurrences: string[] = [];

  // 3a. Single repeated word: \b(\w+)\s+\1\b
  const singleRepeatRegex = /\b([a-zA-Z]{1,20})\s+([a-zA-Z]{1,20})\b/gi;
  let singleMatch: RegExpExecArray | null;

  while ((singleMatch = singleRepeatRegex.exec(cleanTranscript)) !== null) {
    const firstWord = singleMatch[1].toLowerCase();
    const secondWord = singleMatch[2].toLowerCase();

    if (firstWord === secondWord && firstWord.length > 0) {
      const startIdx = singleMatch.index;
      const endIdx = startIdx + singleMatch[0].length;

      const alreadyCovered = highlightSpans.some(
        (span) => Math.max(span.startIdx, startIdx) < Math.min(span.endIdx, endIdx)
      );

      if (!alreadyCovered) {
        highlightSpans.push({
          startIdx,
          endIdx,
          type: 'repetition',
          text: singleMatch[0],
          suggestion: `Immediate repetition: "${singleMatch[0]}"`,
        });
        repetitionOccurrences.push(`"${firstWord} ${secondWord}"`);
      }
    }
  }

  // 3b. 2-word phrase repetition: \b(\w+\s+\w+)\s+\1\b
  const phraseRepeatRegex = /\b([a-zA-Z]+\s+[a-zA-Z]+)\s+([a-zA-Z]+\s+[a-zA-Z]+)\b/gi;
  let phraseMatch: RegExpExecArray | null;

  while ((phraseMatch = phraseRepeatRegex.exec(cleanTranscript)) !== null) {
    const phrase1 = phraseMatch[1].toLowerCase().replace(/\s+/g, ' ');
    const phrase2 = phraseMatch[2].toLowerCase().replace(/\s+/g, ' ');

    if (phrase1 === phrase2) {
      const startIdx = phraseMatch.index;
      const endIdx = startIdx + phraseMatch[0].length;

      const alreadyCovered = highlightSpans.some(
        (span) => Math.max(span.startIdx, startIdx) < Math.min(span.endIdx, endIdx)
      );

      if (!alreadyCovered) {
        highlightSpans.push({
          startIdx,
          endIdx,
          type: 'repetition',
          text: phraseMatch[0],
          suggestion: `Repeated phrase: "${phraseMatch[0]}"`,
        });
        repetitionOccurrences.push(`"${phraseMatch[0]}"`);
      }
    }
  }

  // 4. Detailed Repeated Words Inspector (Frequency of words used repeatedly throughout the speech)
  const wordFrequencyMap: Record<
    string,
    { count: number; occurrences: { startIdx: number; endIdx: number }[] }
  > = {};

  const wordRegex = /\b[a-zA-Z]{2,30}\b/g;
  let tokenMatch: RegExpExecArray | null;

  while ((tokenMatch = wordRegex.exec(cleanTranscript)) !== null) {
    const rawWord = tokenMatch[0];
    const lowerWord = rawWord.toLowerCase();

    // Check if it's a crutch word or a content word repeated
    const isCrutch = lowerWord in CRUTCH_WORDS_MAP;
    const isStopWord = STOP_WORDS.has(lowerWord);

    // We include all crutch words, and any non-stop content words
    if (isCrutch || !isStopWord) {
      if (!wordFrequencyMap[lowerWord]) {
        wordFrequencyMap[lowerWord] = { count: 0, occurrences: [] };
      }
      wordFrequencyMap[lowerWord].count += 1;
      wordFrequencyMap[lowerWord].occurrences.push({
        startIdx: tokenMatch.index,
        endIdx: tokenMatch.index + rawWord.length,
      });
    }
  }

  // Filter words that are used >= 2 times
  const repeatedWordStats: RepeatedWordStat[] = Object.entries(wordFrequencyMap)
    .filter(([word, data]) => {
      // Include if crutch word and count >= 2, or regular word and count >= 2
      return data.count >= 2;
    })
    .map(([word, data]) => {
      const isCrutch = word in CRUTCH_WORDS_MAP;
      let suggestion = CRUTCH_WORDS_MAP[word];
      if (!suggestion) {
        if (data.count >= 4) {
          suggestion = `Used ${data.count} times. Consider synonyms to bring variety to your presentation.`;
        } else {
          suggestion = `Repeated ${data.count} times across your speech.`;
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
    // Sort descending by count, with crutch words prioritized
    .sort((a, b) => {
      if (a.isCrutchWord !== b.isCrutchWord) {
        return a.isCrutchWord ? -1 : 1;
      }
      return b.count - a.count;
    });

  // Sort highlight spans in ascending order of startIdx
  highlightSpans.sort((a, b) => a.startIdx - b.startIdx);

  const fillersCount = Object.values(fillerCountMap).reduce((a, b) => a + b, 0);
  const fillersPerMinute = Number((fillersCount / durationMinutes).toFixed(1));

  const fillerList = Object.entries(fillerCountMap)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count);

  const repetitionsCount = repetitionOccurrences.length;

  return {
    wordCount,
    wordsPerMinute,
    fillersCount,
    fillersPerMinute,
    fillerList,
    repetitionsCount,
    repetitionList: Array.from(new Set(repetitionOccurrences)),
    repeatedWordStats,
    highlightSpans,
  };
}
