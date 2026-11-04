import React, { useState } from 'react';
import { HighlightedSpan, RepeatedWordStat } from '../types/speech';
import { FileText, Filter, X, Sparkles } from 'lucide-react';

interface TranscriptViewerProps {
  transcript: string;
  highlightSpans: HighlightedSpan[];
  fillersCount: number;
  repetitionsCount: number;
  activeSelectedWord?: string | null;
  onClearSelectedWord?: () => void;
  repeatedWordStats?: RepeatedWordStat[];
}

export const TranscriptViewer: React.FC<TranscriptViewerProps> = ({
  transcript,
  highlightSpans,
  fillersCount,
  repetitionsCount,
  activeSelectedWord,
  onClearSelectedWord,
  repeatedWordStats = [],
}) => {
  const [filter, setFilter] = useState<'all' | 'fillers' | 'repeats'>('all');
  const [selectedSpan, setSelectedSpan] = useState<HighlightedSpan | null>(null);

  if (!transcript) {
    return (
      <div className="p-6 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 text-stone-500 text-center text-sm">
        No transcript available for this recording.
      </div>
    );
  }

  // If a specific repeated word is being inspected, locate all its occurrences
  const wordOccurrences = React.useMemo(() => {
    if (!activeSelectedWord) return [];
    const lowerWord = activeSelectedWord.toLowerCase();
    const regex = new RegExp(`\\b${lowerWord}\\b`, 'gi');
    const matches: { startIdx: number; endIdx: number; text: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = regex.exec(transcript)) !== null) {
      matches.push({
        startIdx: m.index,
        endIdx: m.index + m[0].length,
        text: m[0],
      });
    }
    return matches;
  }, [transcript, activeSelectedWord]);

  // Split transcript into highlighted segments
  const renderHighlightedText = () => {
    // Mode A: Highlighting a specific chosen repeated word
    if (activeSelectedWord && wordOccurrences.length > 0) {
      const elements: React.ReactNode[] = [];
      let lastIndex = 0;

      wordOccurrences.forEach((occ, idx) => {
        if (occ.startIdx > lastIndex) {
          elements.push(
            <span key={`text-before-${idx}`}>
              {transcript.slice(lastIndex, occ.startIdx)}
            </span>
          );
        }

        elements.push(
          <mark
            key={`word-occ-${idx}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-500 text-white font-extrabold shadow-xs transition-transform"
            title={`Occurrence #${idx + 1} of "${activeSelectedWord}"`}
          >
            <span>{transcript.slice(occ.startIdx, occ.endIdx)}</span>
            <span className="text-[9px] bg-white/30 px-1 rounded-sm font-mono">
              #{idx + 1}
            </span>
          </mark>
        );

        lastIndex = occ.endIdx;
      });

      if (lastIndex < transcript.length) {
        elements.push(
          <span key="text-end-occ">{transcript.slice(lastIndex)}</span>
        );
      }

      return elements;
    }

    // Mode B: Standard general highlights (fillers & immediate repetitions)
    const activeSpans = highlightSpans.filter((span) => {
      if (filter === 'fillers') return span.type === 'filler';
      if (filter === 'repeats') return span.type === 'repetition';
      return true;
    });

    const elements: React.ReactNode[] = [];
    let lastIndex = 0;

    activeSpans.forEach((span, idx) => {
      if (span.startIdx > lastIndex) {
        elements.push(
          <span key={`text-${idx}-${lastIndex}`}>
            {transcript.slice(lastIndex, span.startIdx)}
          </span>
        );
      }

      const isFiller = span.type === 'filler';
      const highlightClasses = isFiller
        ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 dark:bg-amber-950/70 dark:hover:bg-amber-900/80 dark:text-amber-200 border-b-2 border-amber-500 font-medium'
        : 'bg-purple-100 hover:bg-purple-200 text-purple-900 dark:bg-purple-950/70 dark:hover:bg-purple-900/80 dark:text-purple-200 border-b-2 border-purple-500 font-medium';

      elements.push(
        <button
          type="button"
          key={`span-${idx}-${span.startIdx}`}
          onClick={() => setSelectedSpan(span)}
          className={`inline-block px-1 py-0.5 rounded cursor-pointer transition-colors ${highlightClasses}`}
          title={`${isFiller ? 'Filler word' : 'Repeated phrase'}: "${span.text}"`}
        >
          {transcript.slice(span.startIdx, span.endIdx)}
        </button>
      );

      lastIndex = span.endIdx;
    });

    if (lastIndex < transcript.length) {
      elements.push(
        <span key={`text-end-${lastIndex}`}>{transcript.slice(lastIndex)}</span>
      );
    }

    return elements;
  };

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
      {/* Header & filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-stone-500" />
          <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
            Verbatim Transcript
          </h4>
        </div>

        {/* Filter buttons */}
        {!activeSelectedWord ? (
          <div className="flex items-center gap-1.5 text-xs">
            <Filter className="w-3 h-3 text-stone-400 mr-1" />
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 font-bold'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
              }`}
            >
              All Highlights
            </button>
            <button
              type="button"
              onClick={() => setFilter('fillers')}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === 'fillers'
                  ? 'bg-amber-500 text-white font-bold'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
              }`}
            >
              Fillers ({fillersCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('repeats')}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === 'repeats'
                  ? 'bg-purple-600 text-white font-bold'
                  : 'bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 hover:bg-purple-100'
              }`}
            >
              Repeated Stammers ({repetitionsCount})
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-indigo-500" />
              <span>
                "{activeSelectedWord}" ({wordOccurrences.length} found)
              </span>
            </span>

            {onClearSelectedWord && (
              <button
                type="button"
                onClick={onClearSelectedWord}
                className="flex items-center gap-1 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 px-2 py-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Transcript text container */}
      <div className="text-sm sm:text-base leading-relaxed text-stone-800 dark:text-stone-200 font-normal select-text whitespace-pre-wrap">
        {renderHighlightedText()}
      </div>

      {/* Footer Legend */}
      <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500 dark:text-stone-400">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>Filler words ({fillersCount})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
            <span>Repeated phrases ({repetitionsCount})</span>
          </div>
          {repeatedWordStats.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
              <span>{repeatedWordStats.length} repeated vocabulary words</span>
            </div>
          )}
        </div>

        {selectedSpan && (
          <div className="text-stone-700 dark:text-stone-300 font-medium">
            Selected: <strong className="font-bold">"{selectedSpan.text}"</strong> (
            {selectedSpan.type === 'filler' ? 'Filler word' : 'Repeated phrase'})
          </div>
        )}
      </div>
    </div>
  );
};
