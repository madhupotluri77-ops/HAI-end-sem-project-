import React, { useState, useEffect, useMemo } from 'react';
import { RepeatedWordStat } from '../types/speech';
import { getFlaggedRepeatedWords } from '../utils/textAnalysis';
import { Repeat, Sparkles, ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';

interface RepeatedWordsInspectorProps {
  repeatedWords: RepeatedWordStat[];
  activeSelectedWord?: string | null;
  onSelectWord: (word: string | null) => void;
  totalWordCount: number;
  customFillers?: string[];
}

export const RepeatedWordsInspector: React.FC<RepeatedWordsInspectorProps> = ({
  repeatedWords,
  activeSelectedWord,
  onSelectWord,
  totalWordCount,
  customFillers = [],
}) => {
  const [filter, setFilter] = useState<'all' | 'crutch' | 'heavy'>('all');
  const [showAll, setShowAll] = useState(false);

  // Enforce flagging rules in code (excludes fillers & stopwords, >=4 or >=1%, crutch words >=3, sorted by count)
  const flaggedWords = useMemo(
    () => getFlaggedRepeatedWords(repeatedWords, totalWordCount, customFillers),
    [repeatedWords, totalWordCount, customFillers]
  );

  // Collapse back to top 5 when filter or flagged list changes
  useEffect(() => {
    setShowAll(false);
  }, [filter, flaggedWords.length]);

  const isHeavyUse = (item: RepeatedWordStat) =>
    item.count >= 4 || (!item.isCrutchWord && item.percentageOfSpeech >= 1);

  const filteredWords = flaggedWords.filter((item) => {
    if (filter === 'crutch') return item.isCrutchWord;
    if (filter === 'heavy') return isHeavyUse(item);
    return true;
  });

  const visibleWords = showAll ? filteredWords : filteredWords.slice(0, 5);
  const hiddenCount = Math.max(0, filteredWords.length - 5);

  const crutchCount = flaggedWords.filter((w) => w.isCrutchWord).length;
  const heavyUseCount = flaggedWords.filter(isHeavyUse).length;

  return (
    <div className="ds-card p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#D6CCBA]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#FFF4E0] border border-[#14141A] text-[#14141A] inline-flex items-center justify-center shrink-0">
            <Repeat className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#14141A] flex flex-wrap items-center gap-2">
              <span>Repeated Words Inspector</span>
              <span className="text-[12px] font-bold px-3 py-0.5 rounded-full bg-[#FFF9EE] border border-[#14141A] text-[#14141A] tabular-nums">
                {flaggedWords.length} flagged
              </span>
            </h3>
            <p className="text-[14px] text-[#4A463F] mt-1">
              Words repeated 4+ times (or ≥1% of speech) and crutch words used 3+ times. Fillers and common stopwords are excluded.
            </p>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 text-[14px]">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={filter === 'all' ? 'ds-btn-primary text-[14px]' : 'ds-btn-secondary text-[14px]'}
          >
            All ({flaggedWords.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('crutch')}
            className={`inline-flex items-center justify-center min-h-[48px] px-5 rounded-full text-[14px] font-bold border border-[#14141A] transition-colors cursor-pointer ${
              filter === 'crutch'
                ? 'bg-[#FFD23F] text-[#14141A]'
                : 'bg-[#FFF9EE] text-[#14141A] hover:bg-[#FFD23F]/40'
            }`}
          >
            Crutch words ({crutchCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('heavy')}
            className={filter === 'heavy' ? 'ds-btn-primary text-[14px]' : 'ds-btn-secondary text-[14px]'}
          >
            Heavy use ({heavyUseCount})
          </button>
        </div>
      </div>

      {/* Active Selection Banner */}
      {activeSelectedWord && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-[16px] bg-[#FFD23F] border border-[#14141A] text-[14px] text-[#14141A]">
          <div className="flex items-center gap-2 font-medium">
            <Sparkles className="w-4 h-4 text-[#14141A] shrink-0" />
            <span>
              Now highlighting all occurrences of <strong className="font-bold uppercase tracking-wide text-[#14141A]">"{activeSelectedWord}"</strong> in the transcript below.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectWord(null)}
            className="ds-btn-secondary text-[14px] shrink-0"
          >
            Clear highlight
          </button>
        </div>
      )}

      {/* Empty State */}
      {visibleWords.length === 0 ? (
        <div className="text-center py-8 text-[#4A463F] text-[14px]">
          {flaggedWords.length === 0
            ? 'Great vocabulary variety—no repeated words or crutch words crossed the flagging thresholds.'
            : 'No flagged words matching this filter.'}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {visibleWords.map((item) => {
              const isSelected = activeSelectedWord === item.word;

              return (
                <button
                  key={item.word}
                  type="button"
                  onClick={() => onSelectWord(isSelected ? null : item.word)}
                  className={`p-4 rounded-[16px] border text-left cursor-pointer transition-colors flex flex-col justify-between ${
                    isSelected
                      ? 'border-[#14141A] bg-[#FFD23F] text-[#14141A]'
                      : item.isCrutchWord
                      ? 'border-[#E8A317] bg-[#FFF4D6] hover:bg-[#FFF9EE] text-[#14141A]'
                      : 'border-[#14141A] bg-[#FFF9EE] hover:bg-[#FFF4E0] text-[#14141A]'
                  }`}
                >
                  <div className="w-full">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-display font-bold text-[18px] text-[#14141A] tracking-tight">
                        "{item.word}"
                      </span>

                      <span
                        className={`text-[12px] font-bold px-2.5 py-0.5 rounded-full border tabular-nums ${
                          item.count >= 4
                            ? 'bg-[#FDECEC] text-[#9B1C20] border-[#E5484D]'
                            : item.isCrutchWord
                            ? 'bg-[#FFF4D6] text-[#7A4F00] border-[#E8A317]'
                            : 'bg-[#FFFFFF] text-[#14141A] border-[#14141A]'
                        }`}
                      >
                        {item.count}× ({item.percentageOfSpeech}%)
                      </span>
                    </div>

                    {item.coachingSuggestion && (
                      <p className="text-[14px] text-[#4A463F] leading-snug line-clamp-2 mt-1">
                        {item.coachingSuggestion}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#D6CCBA] w-full flex items-center justify-between text-[12px] font-bold">
                    <span className={isSelected ? 'text-[#14141A]' : 'text-[#4A463F]'}>
                      {isSelected ? 'Click to deselect' : 'Click to highlight in text'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#14141A]" />
                  </div>
                </button>
              );
            })}
          </div>

          {hiddenCount > 0 && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="ds-btn-secondary gap-2 text-[14px]"
              >
                {showAll ? (
                  <>
                    <ChevronUp className="w-4 h-4 text-[#14141A]" />
                    <span>Show less</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4 text-[#14141A]" />
                    <span>Show more ({hiddenCount} more)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
