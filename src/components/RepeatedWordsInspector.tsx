import React, { useState } from 'react';
import { RepeatedWordStat } from '../types/speech';
import { Repeat, Sparkles, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface RepeatedWordsInspectorProps {
  repeatedWords: RepeatedWordStat[];
  activeSelectedWord?: string | null;
  onSelectWord: (word: string | null) => void;
  totalWordCount: number;
}

export const RepeatedWordsInspector: React.FC<RepeatedWordsInspectorProps> = ({
  repeatedWords,
  activeSelectedWord,
  onSelectWord,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState<'all' | 'crutch' | 'frequent'>('all');

  // Filter list
  const filteredWords = repeatedWords.filter((item) => {
    if (filter === 'crutch') return item.isCrutchWord;
    if (filter === 'frequent') return item.count >= 4;
    return true;
  });

  const visibleWords = showAll ? filteredWords : filteredWords.slice(0, 5);
  const crutchCount = repeatedWords.filter((w) => w.isCrutchWord).length;

  if (!isExpanded) {
    return (
      <div className="bg-white dark:bg-stone-900 rounded-3xl px-6 py-4 border border-stone-200 dark:border-stone-800 shadow-sm flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-stone-800 dark:text-stone-100">
          <Repeat className="w-4 h-4 text-indigo-500 shrink-0" />
          <span>
            {repeatedWords.length}{' '}
            {repeatedWords.length === 1 ? 'repeated word' : 'repeated words'}.{' '}
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold cursor-pointer"
            >
              Open inspector.
            </button>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          aria-label="Open inspector"
          className="p-1.5 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 transition-colors cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-5">
      {/* Header with Coach Cue explanation */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Repeat className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 flex flex-wrap items-center gap-2">
              <span>Repeated Words Inspector</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                {repeatedWords.length} flagged
              </span>
              <ProvenanceLabel
                type="code"
                detail="Computed in code: Excludes fillers and stopwords. Flags words appearing 4+ times or >=1% of words, and crutch words appearing 3+ times."
              />
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Click any word below to highlight every occurrence in your transcript.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Filter Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-stone-100 dark:bg-stone-800/80 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setShowAll(false);
              }}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs font-bold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
              }`}
            >
              All ({repeatedWords.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setFilter('crutch');
                setShowAll(false);
              }}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                filter === 'crutch'
                  ? 'bg-white dark:bg-stone-900 text-amber-700 dark:text-amber-300 shadow-xs font-bold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
              }`}
            >
              Crutch Words ({crutchCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setFilter('frequent');
                setShowAll(false);
              }}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                filter === 'frequent'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs font-bold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
              }`}
            >
              Heavy Use (4x+)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            title="Collapse inspector"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Hide</span>
          </button>
        </div>
      </div>

      {/* Active Selection Banner if a word is being inspected */}
      {activeSelectedWord && (
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200">
          <div className="flex items-center gap-2 font-medium">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              Now highlighting all occurrences of{' '}
              <strong className="font-extrabold uppercase tracking-wide">
                &quot;{activeSelectedWord}&quot;
              </strong>{' '}
              in the transcript below.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectWord(null)}
            className="font-bold underline text-indigo-700 dark:text-indigo-300 hover:text-indigo-900 cursor-pointer ml-3 shrink-0"
          >
            Clear highlight
          </button>
        </div>
      )}

      {/* Empty State */}
      {filteredWords.length === 0 ? (
        <div className="text-center py-8 text-stone-400 dark:text-stone-500 text-sm">
          No flagged repeated words matching this filter.
        </div>
      ) : (
        <>
          {/* Grid of Top Flagged Repeated Words */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {visibleWords.map((item) => {
              const isSelected = activeSelectedWord === item.word;

              return (
                <div
                  key={item.word}
                  onClick={() => onSelectWord(isSelected ? null : item.word)}
                  className={`p-3.5 rounded-2xl border text-left cursor-pointer transition-all duration-150 select-none flex flex-col justify-between ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/70 shadow-sm ring-2 ring-indigo-500/20'
                      : item.isCrutchWord
                        ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20 hover:border-amber-300 dark:hover:border-amber-800'
                        : 'border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-extrabold text-base text-stone-900 dark:text-stone-50 tracking-tight">
                        &quot;{item.word}&quot;
                      </span>

                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          item.count >= 4
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'
                            : item.isCrutchWord
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                              : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {item.count}× ({item.percentageOfSpeech}%)
                      </span>
                    </div>

                    {item.coachingSuggestion && (
                      <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-snug line-clamp-2 mt-1">
                        {item.coachingSuggestion}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 pt-2 border-t border-stone-200/50 dark:border-stone-800/60 flex items-center justify-between text-[11px] font-semibold">
                    <span
                      className={
                        isSelected
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-stone-500 dark:text-stone-400'
                      }
                    >
                      {isSelected ? 'Click to deselect' : 'Click to highlight in text'}
                    </span>
                    <ArrowRight className="w-3 h-3 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              );
            })}
          </div>

          {filteredWords.length > 5 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="px-4 py-1.5 rounded-full text-xs font-semibold bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
              >
                {showAll ? 'Show less' : `Show more (${filteredWords.length - 5} more)`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
