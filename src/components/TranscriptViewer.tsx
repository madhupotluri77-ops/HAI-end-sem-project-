import React, { useState } from 'react';
import { HighlightedSpan, RepeatedWordStat } from '../types/speech';
import { FileText, Filter, X, Sparkles, Info, Check, Pencil } from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface TranscriptViewerProps {
  transcript: string;
  highlightSpans: HighlightedSpan[];
  fillersCount: number;
  repetitionsCount: number;
  falseStartsCount?: number;
  activeSelectedWord?: string | null;
  onClearSelectedWord?: () => void;
  repeatedWordStats?: RepeatedWordStat[];
  isEdited?: boolean;
  onExcludeFiller?: (word: string) => void;
  onEditTranscriptSpan?: (span: HighlightedSpan, replacement: string) => void;
}

export const TranscriptViewer: React.FC<TranscriptViewerProps> = ({
  transcript,
  highlightSpans,
  fillersCount,
  repetitionsCount,
  falseStartsCount,
  activeSelectedWord,
  onClearSelectedWord,
  repeatedWordStats = [],
  isEdited = false,
  onExcludeFiller,
  onEditTranscriptSpan,
}) => {
  const [filter, setFilter] = useState<'all' | 'fillers' | 'repeats' | 'false_starts'>('all');
  const [selectedSpan, setSelectedSpan] = useState<HighlightedSpan | null>(null);
  const [isEditingSpan, setIsEditingSpan] = useState(false);
  const [editWordValue, setEditWordValue] = useState('');

  if (!transcript) {
    return (
      <div className="p-6 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 text-stone-500 text-center text-sm">
        No transcript available for this recording.
      </div>
    );
  }

  const resolvedFalseStartsCount =
    typeof falseStartsCount === 'number'
      ? falseStartsCount
      : highlightSpans.filter((s) => s.type === 'false_start').length || repetitionsCount;

  const repeatedHighlightsCount = highlightSpans.filter((s) => s.type === 'repetition').length;

  // Locate occurrences when inspecting a specific word
  const wordOccurrences = React.useMemo(() => {
    if (!activeSelectedWord) return [];
    const escaped = activeSelectedWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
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

  const getSpanStyle = (type: HighlightedSpan['type']) => {
    if (type === 'filler') {
      return {
        classes:
          'bg-orange-100 hover:bg-orange-200 text-orange-950 dark:bg-orange-950/70 dark:hover:bg-orange-900/80 dark:text-orange-200 border-b-2 border-orange-500',
        badge:
          'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 border-orange-300 dark:border-orange-800',
        label: 'Filler Word',
      };
    }
    if (type === 'false_start') {
      return {
        classes:
          'bg-yellow-100 hover:bg-yellow-200 text-yellow-950 dark:bg-yellow-950/70 dark:hover:bg-yellow-900/80 dark:text-yellow-200 border-b-2 border-yellow-500',
        badge:
          'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300 border-yellow-300 dark:border-yellow-800',
        label: 'False Start',
      };
    }
    return {
      classes:
        'bg-rose-100 hover:bg-rose-200 text-rose-950 dark:bg-rose-950/70 dark:hover:bg-rose-900/80 dark:text-rose-200 border-b-2 border-rose-500',
      badge:
        'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800',
      label: 'Repeated Word / Phrase',
    };
  };

  const renderHighlightedText = () => {
    // Mode A: Inspecting a specific word from RepeatedWordsInspector or ClarityPanel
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
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-600 text-white font-extrabold shadow-xs"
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
        elements.push(<span key="text-end-occ">{transcript.slice(lastIndex)}</span>);
      }

      return elements;
    }

    // Mode B: Standard highlights (Orange = filler, Red = repeated, Yellow = false start)
    const activeSpans = highlightSpans
      .filter((span) => {
        if (filter === 'fillers') return span.type === 'filler';
        if (filter === 'repeats') return span.type === 'repetition';
        if (filter === 'false_starts') return span.type === 'false_start';
        return true;
      })
      .sort((a, b) => a.startIdx - b.startIdx);

    const elements: React.ReactNode[] = [];
    let lastIndex = 0;

    activeSpans.forEach((span, idx) => {
      if (span.startIdx < lastIndex) return; // safety guard against overlap
      if (span.startIdx > lastIndex) {
        elements.push(
          <span key={`text-${idx}-${lastIndex}`}>
            {transcript.slice(lastIndex, span.startIdx)}
          </span>
        );
      }

      const style = getSpanStyle(span.type);
      const isSelected =
        selectedSpan?.startIdx === span.startIdx && selectedSpan?.endIdx === span.endIdx;

      elements.push(
        <button
          type="button"
          key={`span-${idx}-${span.startIdx}`}
          onClick={() => setSelectedSpan(isSelected ? null : span)}
          className={`inline-block px-1 py-0.5 rounded font-medium cursor-pointer transition-all ${style.classes} ${
            isSelected ? 'ring-2 ring-stone-900 dark:ring-white' : ''
          }`}
          title={`${style.label}: Click for explanation`}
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
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Transcript Analysis
              </h4>
              <ProvenanceLabel type="transcript" />
              {isEdited && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  Edited (original preserved)
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Click any highlighted word or phrase to inspect why it was flagged.
            </p>
          </div>
        </div>

        {/* Filter buttons */}
        {!activeSelectedWord ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Filter className="w-3 h-3 text-stone-400 mr-0.5" />
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 font-bold'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('fillers')}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === 'fillers'
                  ? 'bg-orange-500 text-white font-bold'
                  : 'bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 hover:bg-orange-100'
              }`}
            >
              Fillers ({fillersCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('repeats')}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === 'repeats'
                  ? 'bg-rose-600 text-white font-bold'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100'
              }`}
            >
              Repeated ({repeatedHighlightsCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('false_starts')}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                filter === 'false_starts'
                  ? 'bg-yellow-500 text-stone-950 font-bold'
                  : 'bg-yellow-50 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-300 hover:bg-yellow-100'
              }`}
            >
              False Starts ({resolvedFalseStartsCount})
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

      {/* Interactive Explanation Drawer when a highlighted word is clicked */}
      {selectedSpan && !activeSelectedWord && (
        <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 flex items-start justify-between gap-3">
          <div className="space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-full font-bold border text-[11px] ${
                  getSpanStyle(selectedSpan.type).badge
                }`}
              >
                {getSpanStyle(selectedSpan.type).label}
              </span>
              <span className="font-extrabold text-sm text-stone-900 dark:text-stone-100">
                "{selectedSpan.text}"
              </span>
              <ProvenanceLabel
                type="code"
                detail="Computed in code: Flagged automatically by deterministic filler, repetition, and false-start detection rules."
              />
            </div>
            <p className="text-stone-700 dark:text-stone-300 leading-relaxed">
              {selectedSpan.explanation ||
                (selectedSpan.type === 'filler'
                  ? `Detected filler word "${selectedSpan.text}" interrupting sentence momentum.`
                  : selectedSpan.type === 'false_start'
                    ? `Immediate false start / stammer detected on "${selectedSpan.text}".`
                    : `Repeated word or phrase "${selectedSpan.text}" detected across your speech.`)}
            </p>
            {selectedSpan.suggestion && (
              <p className="text-indigo-700 dark:text-indigo-300 font-medium flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{selectedSpan.suggestion}</span>
              </p>
            )}

            {(onExcludeFiller || onEditTranscriptSpan) && (
              <div className="pt-2 flex flex-wrap items-center gap-2">
                {selectedSpan.type === 'filler' && onExcludeFiller && (
                  <button
                    type="button"
                    onClick={() => {
                      onExcludeFiller(selectedSpan.text);
                      setSelectedSpan(null);
                      setIsEditingSpan(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 hover:border-indigo-300 text-[11px] font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
                  >
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span>Not a filler</span>
                  </button>
                )}

                {onEditTranscriptSpan && !isEditingSpan && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditWordValue(selectedSpan.text);
                      setIsEditingSpan(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 hover:border-indigo-300 text-[11px] font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3 text-indigo-500" />
                    <span>Edit word</span>
                  </button>
                )}

                {onEditTranscriptSpan && isEditingSpan && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onEditTranscriptSpan(selectedSpan, editWordValue);
                      setIsEditingSpan(false);
                      setSelectedSpan(null);
                    }}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={editWordValue}
                      onChange={(e) => setEditWordValue(e.target.value)}
                      placeholder="Replacement word (or empty to remove)"
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-600 text-[11px] text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingSpan(false)}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-[11px] font-semibold text-stone-600 dark:text-stone-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedSpan(null);
              setIsEditingSpan(false);
            }}
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-700/60 cursor-pointer"
            title="Close explanation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Transcript text container */}
      <div className="text-sm sm:text-base leading-relaxed text-stone-800 dark:text-stone-200 font-normal select-text whitespace-pre-wrap">
        {renderHighlightedText()}
      </div>

      {/* Footer Legend */}
      <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500 dark:text-stone-400">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
            <span>Filler words ({fillersCount})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            <span>Repeated words/phrases ({repeatedHighlightsCount})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-400" />
            <span>False starts ({resolvedFalseStartsCount})</span>
          </div>
          {repeatedWordStats.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
              <span>{repeatedWordStats.length} repeated vocabulary words</span>
            </div>
          )}
        </div>

        <ProvenanceLabel
          type="code"
          align="right"
          detail="Computed in code: Highlight counts and spans are detected deterministically from the verbatim transcript."
        />
      </div>
    </div>
  );
};
