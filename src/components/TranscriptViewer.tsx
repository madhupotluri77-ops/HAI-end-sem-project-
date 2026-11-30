import React, { useState, useMemo, useEffect, useRef } from 'react';
import { HighlightedSpan, RepeatedWordStat, SpeechAttempt } from '../types/speech';
import { TalkTypeConfig } from '../config/talkTypes';
import { analyzeTranscriptSection } from '../utils/textAnalysis';
import { SectionRedoModal } from './SectionRedoModal';
import { FileText, Filter, X, Sparkles, Mic, Check, Pencil, Ban } from 'lucide-react';

interface TranscriptViewerProps {
  transcript: string;
  highlightSpans: HighlightedSpan[];
  fillersCount: number;
  repetitionsCount: number;
  correctionCount?: number;
  activeSelectedWord?: string | null;
  onClearSelectedWord?: () => void;
  repeatedWordStats?: RepeatedWordStat[];
  attempt?: SpeechAttempt;
  talkConfig?: TalkTypeConfig;
  customFillers?: string[];
  highlightedMarkerWordIndices?: number[] | null;
  highlightedMarkerKey?: number;
  onWordSeek?: (timeSeconds: number, wordIndex: number) => void;
  onDismissHighlight?: (wordIndices: number[], spanType: 'filler' | 'repetition') => void;
  onEditWord?: (wordIndex: number, newText: string) => void;
}

interface WordToken {
  wordIndex: number;
  text: string;
  startIdx: number;
  endIdx: number;
  trailingSpace: string;
}

export const TranscriptViewer: React.FC<TranscriptViewerProps> = ({
  transcript,
  highlightSpans,
  fillersCount,
  repetitionsCount,
  correctionCount = 0,
  activeSelectedWord,
  onClearSelectedWord,
  repeatedWordStats = [],
  attempt,
  talkConfig,
  customFillers = [],
  highlightedMarkerWordIndices,
  highlightedMarkerKey,
  onWordSeek,
  onDismissHighlight,
  onEditWord,
}) => {
  const [filter, setFilter] = useState<'all' | 'fillers' | 'repeats'>('all');
  const [selectedSpan, setSelectedSpan] = useState<HighlightedSpan | null>(null);
  const [rangeStartIdx, setRangeStartIdx] = useState<number | null>(null);
  const [rangeEndIdx, setRangeEndIdx] = useState<number | null>(null);
  const [isRedoOpen, setIsRedoOpen] = useState(false);

  const [activeTokenIndex, setActiveTokenIndex] = useState<number | null>(null);
  const [activeTokenSpan, setActiveTokenSpan] = useState<HighlightedSpan | null>(null);
  const [isEditingWord, setIsEditingWord] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRangeStartIdx(null);
    setRangeEndIdx(null);
    setSelectedSpan(null);
    setIsRedoOpen(false);
    setActiveTokenIndex(null);
    setActiveTokenSpan(null);
    setIsEditingWord(false);
    setEditDraft('');
    setPopoverCoords(null);
  }, [transcript, attempt?.id, highlightSpans.length]);

  useEffect(() => {
    if (isEditingWord) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [isEditingWord]);

  useEffect(() => {
    if (
      !highlightedMarkerWordIndices ||
      highlightedMarkerWordIndices.length === 0 ||
      !transcriptContainerRef.current
    ) {
      return;
    }
    const targetIdx = highlightedMarkerWordIndices[0];
    const targetEl = transcriptContainerRef.current.querySelector(
      `[data-word-index="${targetIdx}"]`
    ) as HTMLElement | null;
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedMarkerKey, highlightedMarkerWordIndices]);

  const { leadingSpace, tokens } = useMemo(() => {
    if (!transcript) return { leadingSpace: '', tokens: [] as WordToken[] };
    const leadingMatch = transcript.match(/^\s*/);
    const leading = leadingMatch ? leadingMatch[0] : '';
    const result: WordToken[] = [];
    const regex = /(\S+)(\s*)/g;
    regex.lastIndex = leading.length;
    let match: RegExpExecArray | null;
    let wordIndex = 0;

    while ((match = regex.exec(transcript)) !== null) {
      const wordText = match[1];
      const trailingSpace = match[2] || '';
      const startIdx = match.index;
      const endIdx = startIdx + wordText.length;
      result.push({
        wordIndex,
        text: wordText,
        startIdx,
        endIdx,
        trailingSpace,
      });
      wordIndex += 1;
    }

    return { leadingSpace: leading, tokens: result };
  }, [transcript]);

  const wordOccurrences = useMemo(() => {
    if (!activeSelectedWord || !transcript) return [];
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

  const activeSpans = highlightSpans.filter((span) => {
    if (filter === 'fillers') return span.type === 'filler';
    if (filter === 'repeats') return span.type === 'repetition';
    return true;
  });

  const hasRangeSelection = rangeStartIdx !== null && rangeEndIdx !== null;
  const selectionMin =
    rangeStartIdx !== null
      ? rangeEndIdx !== null
        ? Math.min(rangeStartIdx, rangeEndIdx)
        : rangeStartIdx
      : null;
  const selectionMax =
    rangeStartIdx !== null
      ? rangeEndIdx !== null
        ? Math.max(rangeStartIdx, rangeEndIdx)
        : rangeStartIdx
      : null;

  const selectedSectionText =
    selectionMin !== null && selectionMax !== null && tokens[selectionMin] && tokens[selectionMax]
      ? transcript.slice(tokens[selectionMin].startIdx, tokens[selectionMax].endIdx)
      : '';

  const beforeSectionMetrics = useMemo(() => {
    if (
      !transcript ||
      !hasRangeSelection ||
      selectionMin === null ||
      selectionMax === null ||
      !attempt ||
      !selectedSectionText
    ) {
      return null;
    }
    return analyzeTranscriptSection(
      attempt,
      selectionMin,
      selectionMax,
      selectedSectionText,
      customFillers
    );
  }, [transcript, hasRangeSelection, selectionMin, selectionMax, attempt, selectedSectionText, customFillers]);

  if (!transcript) {
    return (
      <div className="ds-card p-6 text-[#4A463F] text-center text-[14px]">
        No transcript available for this recording.
      </div>
    );
  }

  const activeToken =
    activeTokenIndex !== null && tokens[activeTokenIndex]
      ? tokens[activeTokenIndex]
      : null;

  const handleWordClick = (
    token: WordToken,
    overlappingSpan: HighlightedSpan | null,
    targetEl: HTMLButtonElement
  ) => {
    // Seek audio playhead to this word's timestamp
    if (onWordSeek) {
      const wordTiming = attempt?.words?.[token.wordIndex];
      const totalDuration = Math.max(1, attempt?.audioDuration || 1);
      const seekSec =
        wordTiming && Number.isFinite(wordTiming.start)
          ? wordTiming.start
          : (token.wordIndex / Math.max(1, tokens.length)) * totalDuration;
      onWordSeek(seekSec, token.wordIndex);
    }

    setActiveTokenIndex(token.wordIndex);
    setActiveTokenSpan(overlappingSpan);
    setIsEditingWord(false);
    setEditDraft(token.text);

    const container = transcriptContainerRef.current;
    if (container) {
      const btnRect = targetEl.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const popoverWidth = Math.min(320, containerRect.width);
      const top = btnRect.bottom - containerRect.top + 8;
      const rawLeft = btnRect.left - containerRect.left;
      const maxLeft = Math.max(0, containerRect.width - popoverWidth);
      const left = Math.max(0, Math.min(maxLeft, rawLeft));
      setPopoverCoords({ top, left });
    } else {
      setPopoverCoords(null);
    }

    if (overlappingSpan) {
      setSelectedSpan(overlappingSpan);
    }

    if (rangeStartIdx === null) {
      setRangeStartIdx(token.wordIndex);
      setRangeEndIdx(null);
    } else if (rangeEndIdx === null) {
      setRangeEndIdx(token.wordIndex);
    } else {
      setRangeStartIdx(token.wordIndex);
      setRangeEndIdx(null);
    }
  };

  const handleClearSelection = () => {
    setRangeStartIdx(null);
    setRangeEndIdx(null);
  };

  const handleCloseWordMenu = () => {
    setActiveTokenIndex(null);
    setActiveTokenSpan(null);
    setIsEditingWord(false);
    setEditDraft('');
    setPopoverCoords(null);
  };

  const handleDismissAsNotFiller = () => {
    if (!activeTokenSpan || !onDismissHighlight) return;
    const spanWordIndices = tokens
      .filter(
        (t) =>
          Math.max(activeTokenSpan.startIdx, t.startIdx) <
          Math.min(activeTokenSpan.endIdx, t.endIdx)
      )
      .map((t) => t.wordIndex);

    if (spanWordIndices.length === 0 && activeTokenIndex !== null) {
      spanWordIndices.push(activeTokenIndex);
    }

    onDismissHighlight(spanWordIndices, activeTokenSpan.type);
    handleCloseWordMenu();
    handleClearSelection();
  };

  const handleSaveEditedWord = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (activeTokenIndex === null || !activeToken || !onEditWord) return;
    const trimmed = editDraft.trim();
    if (!trimmed || trimmed === activeToken.text) {
      setIsEditingWord(false);
      return;
    }
    onEditWord(activeTokenIndex, trimmed);
    handleCloseWordMenu();
    handleClearSelection();
  };

  const renderInteractiveWords = () => {
    const nodes: React.ReactNode[] = [];
    if (leadingSpace) {
      nodes.push(<span key="leading-space">{leadingSpace}</span>);
    }

    tokens.forEach((token) => {
      const isInRange =
        selectionMin !== null &&
        selectionMax !== null &&
        token.wordIndex >= selectionMin &&
        token.wordIndex <= selectionMax;
      const isBoundary =
        token.wordIndex === selectionMin || token.wordIndex === selectionMax;
      const isActiveWord = token.wordIndex === activeTokenIndex;

      const occIndex = activeSelectedWord
        ? wordOccurrences.findIndex(
            (occ) => Math.max(occ.startIdx, token.startIdx) < Math.min(occ.endIdx, token.endIdx)
          )
        : -1;

      const overlappingSpan =
        activeSpans.find(
          (span) => Math.max(span.startIdx, token.startIdx) < Math.min(span.endIdx, token.endIdx)
        ) || null;

      const isMarkerHighlighted = Boolean(
        highlightedMarkerWordIndices &&
          highlightedMarkerWordIndices.includes(token.wordIndex)
      );

      let wordClasses =
        'inline rounded px-0.5 py-0.2 transition-colors cursor-pointer hover:bg-white/10 text-[#F4F4F8]';

      if (isMarkerHighlighted) {
        wordClasses =
          'inline rounded px-1.5 py-0.5 bg-[#22D3EE]/25 text-[#22D3EE] font-bold border border-cyan-500/40 cursor-pointer';
      } else if (occIndex !== -1) {
        wordClasses =
          'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#22D3EE]/25 text-[#22D3EE] font-bold border border-cyan-500/40 cursor-pointer';
      } else if (isInRange) {
        wordClasses = isBoundary
          ? 'inline rounded px-1 py-0.5 bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white font-bold cursor-pointer'
          : 'inline rounded px-0.5 py-0.5 bg-[#6366F1]/20 text-[#F4F4F8] border-b border-[#6366F1] font-medium cursor-pointer';
      } else if (overlappingSpan) {
        const isFiller = overlappingSpan.type === 'filler';
        wordClasses = isFiller
          ? 'inline rounded px-1.5 py-0.5 bg-[#FBBF24]/20 hover:bg-[#FBBF24]/30 text-[#FBBF24] border border-[#FBBF24]/50 font-semibold cursor-pointer'
          : 'inline rounded px-1.5 py-0.5 bg-[#A855F7]/20 hover:bg-[#A855F7]/30 text-[#A855F7] border border-[#A855F7]/50 font-semibold cursor-pointer';
      }

      if (isActiveWord && !isMarkerHighlighted) {
        wordClasses += ' outline outline-2 outline-[#22D3EE]';
      }

      nodes.push(
        <button
          key={`word-${token.wordIndex}`}
          type="button"
          data-word-index={token.wordIndex}
          onClick={(e) => handleWordClick(token, overlappingSpan, e.currentTarget)}
          className={wordClasses}
          title={
            overlappingSpan
              ? `${overlappingSpan.type === 'filler' ? 'Filler word' : 'Repeated phrase'}: "${overlappingSpan.text}" — click to seek audio, mark not a filler, or edit word`
              : 'Click to seek audio, edit word, or select section'
          }
        >
          <span>{token.text}</span>
          {occIndex !== -1 && (
            <span className="text-[10px] bg-[#1E1E28] text-[#22D3EE] px-1 rounded-sm font-mono border border-white/10">
              #{occIndex + 1}
            </span>
          )}
        </button>
      );

      if (token.trailingSpace) {
        const spaceInRange =
          hasRangeSelection &&
          selectionMin !== null &&
          selectionMax !== null &&
          token.wordIndex >= selectionMin &&
          token.wordIndex < selectionMax;

        nodes.push(
          <span
            key={`space-${token.wordIndex}`}
            className={spaceInRange ? 'bg-[#6366F1]/20' : undefined}
          >
            {token.trailingSpace}
          </span>
        );
      }
    });

    return nodes;
  };

  return (
    <div className="ds-card p-6 space-y-6">
      {/* Header & filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex flex-wrap items-center gap-2.5">
          <FileText className="w-5 h-5 text-[#22D3EE]" />
          <h4 className="font-display text-[20px] font-bold text-[#F4F4F8]">
            Verbatim Transcript
          </h4>
          {correctionCount > 0 && (
            <span className="text-[12px] font-bold px-3 py-1 rounded-full bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/40 tabular-nums">
              Corrected by you: {correctionCount} {correctionCount === 1 ? 'change' : 'changes'}
            </span>
          )}
        </div>

        {/* Filter buttons */}
        {!activeSelectedWord ? (
          <div className="flex flex-wrap items-center gap-2 text-[14px]">
            <Filter className="w-4 h-4 text-[#A1A1B5] mr-0.5" />
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={filter === 'all' ? 'ds-btn-primary text-[14px]' : 'ds-btn-secondary text-[14px]'}
            >
              All Highlights
            </button>
            <button
              type="button"
              onClick={() => setFilter('fillers')}
              className={`inline-flex items-center justify-center min-h-[48px] px-5 rounded-full text-[14px] font-bold transition-colors cursor-pointer border ${
                filter === 'fillers'
                  ? 'bg-[#6366F1]/20 border-2 border-[#6366F1] text-[#22D3EE] shadow-sm'
                  : 'bg-[#1E1E28] text-[#F4F4F8] border-white/10 hover:bg-[#252535]'
              }`}
            >
              Fillers ({fillersCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('repeats')}
              className={`inline-flex items-center justify-center min-h-[48px] px-5 rounded-full text-[14px] font-bold transition-colors cursor-pointer border ${
                filter === 'repeats'
                  ? 'bg-[#6366F1]/20 border-2 border-[#6366F1] text-[#22D3EE] shadow-sm'
                  : 'bg-[#1E1E28] text-[#F4F4F8] border-white/10 hover:bg-[#252535]'
              }`}
            >
              Repeated Stammers ({repetitionsCount})
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-bold px-4 py-2 rounded-full bg-[#22D3EE]/15 text-[#22D3EE] border border-cyan-500/30 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#22D3EE]" />
              <span>
                "{activeSelectedWord}" ({wordOccurrences.length} found)
              </span>
            </span>

            {onClearSelectedWord && (
              <button
                type="button"
                onClick={onClearSelectedWord}
                className="ds-btn-secondary gap-1.5 text-[14px]"
              >
                <X className="w-4 h-4" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Section Selection Bar */}
      <div className="ds-subcard flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[14px]">
        {rangeStartIdx === null ? (
          <p className="text-[#A1A1B5]">
            Click any highlighted filler or word to mark <strong className="text-[#F4F4F8]">Not a filler</strong> or <strong className="text-[#F4F4F8]">Edit word</strong>, or click a <strong className="text-[#F4F4F8]">first</strong> and <strong className="text-[#F4F4F8]">last word</strong> to practice a section.
          </p>
        ) : rangeEndIdx === null ? (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <p className="text-[#34D399] font-semibold">
              First word selected: <strong className="text-[#F4F4F8]">"{tokens[rangeStartIdx]?.text}"</strong> — click another word to select a section, or use the editor below.
            </p>
            <button
              type="button"
              onClick={handleClearSelection}
              className="ds-btn-secondary text-[14px]"
            >
              Clear
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <div className="min-w-0 flex-1">
              <span className="font-bold text-[#34D399]">
                Selected {selectionMax! - selectionMin! + 1} words:
              </span>{' '}
              <span className="text-[#A1A1B5] italic truncate inline-block max-w-md align-bottom">
                "{selectedSectionText}"
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClearSelection}
                className="ds-btn-secondary text-[14px]"
              >
                Clear
              </button>

              {attempt && talkConfig && beforeSectionMetrics && (
                <button
                  type="button"
                  onClick={() => setIsRedoOpen(true)}
                  className="ds-btn-primary gap-2 text-[14px]"
                >
                  <Mic className="w-4 h-4 text-white" />
                  <span>Redo this section</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Transcript text container with anchored word popover */}
      <div
        ref={transcriptContainerRef}
        className="relative text-[16px] leading-[1.75] text-[#F4F4F8] font-normal whitespace-pre-wrap"
      >
        {renderInteractiveWords()}

        {activeToken && (onEditWord || onDismissHighlight) && (
          <div
            role="dialog"
            aria-label="Transcript word actions"
            style={
              popoverCoords
                ? { top: `${popoverCoords.top}px`, left: `${popoverCoords.left}px` }
                : undefined
            }
            className={`${
              popoverCoords ? 'absolute z-30 w-[min(320px,100%)]' : 'mt-4 w-full'
            } ds-card p-4 space-y-3 bg-[#15151C] border border-white/10 shadow-xl`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {activeTokenSpan ? (
                  <span
                    className={`text-[12px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                      activeTokenSpan.type === 'filler'
                        ? 'bg-[#FBBF24]/20 text-[#FBBF24] border-[#FBBF24]/50'
                        : 'bg-[#A855F7]/20 text-[#A855F7] border-[#A855F7]/50'
                    }`}
                  >
                    {activeTokenSpan.type === 'filler' ? 'Filler' : 'Repeat'}
                  </span>
                ) : (
                  <span className="text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-[#1E1E28] text-[#F4F4F8] border border-white/10 shrink-0">
                    Word
                  </span>
                )}
                <span className="text-[14px] font-bold text-[#F4F4F8] truncate">
                  &ldquo;{activeTokenSpan ? activeTokenSpan.text : activeToken.text}&rdquo;
                </span>
              </div>

              <button
                type="button"
                onClick={handleCloseWordMenu}
                aria-label="Close word actions"
                className="w-12 h-12 rounded-full bg-[#1E1E28] hover:bg-[#252535] border border-white/10 text-[#F4F4F8] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isEditingWord ? (
              <div className="flex flex-wrap items-center gap-2">
                {activeTokenSpan && onDismissHighlight && (
                  <button
                    type="button"
                    onClick={handleDismissAsNotFiller}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-full text-[14px] font-bold bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/40 hover:bg-[#34D399]/25 transition-colors cursor-pointer"
                  >
                    <Ban className="w-4 h-4" />
                    <span>Not a filler</span>
                  </button>
                )}

                {onEditWord && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditDraft(activeToken.text);
                      setIsEditingWord(true);
                    }}
                    className="ds-btn-secondary gap-1.5 text-[14px]"
                  >
                    <Pencil className="w-4 h-4 text-[#F4F4F8]" />
                    <span>Edit word</span>
                  </button>
                )}
              </div>
            ) : (
              <form
                onSubmit={handleSaveEditedWord}
                className="space-y-3"
              >
                <input
                  ref={editInputRef}
                  type="text"
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setIsEditingWord(false);
                    }
                  }}
                  aria-label="Edit word text"
                  className="ds-input w-full px-4 py-2 text-[14px] font-semibold"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingWord(false)}
                    className="ds-btn-secondary text-[14px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!editDraft.trim() || editDraft.trim() === activeToken.text}
                    className="ds-btn-primary gap-1.5 text-[14px]"
                  >
                    <Check className="w-4 h-4" />
                    <span>Save</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Footer Legend */}
      <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-[14px] text-[#A1A1B5]">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#FBBF24] border border-white/20" />
            <span>Filler words ({fillersCount})</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-[#A855F7] border border-white/20" />
            <span>Repeated phrases ({repetitionsCount})</span>
          </div>
          {repeatedWordStats.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#22D3EE] border border-white/20" />
              <span>{repeatedWordStats.length} repeated vocabulary words</span>
            </div>
          )}
        </div>

        {selectedSpan && (
          <div className="text-[#F4F4F8] font-medium">
            Selected: <strong className="font-bold text-[#F4F4F8]">"{selectedSpan.text}"</strong> (
            {selectedSpan.type === 'filler' ? 'Filler word' : 'Repeated phrase'})
          </div>
        )}
      </div>

      {/* Section Redo Mini Recorder Modal */}
      {beforeSectionMetrics && talkConfig && (
        <SectionRedoModal
          isOpen={isRedoOpen}
          onClose={() => setIsRedoOpen(false)}
          sectionText={selectedSectionText}
          beforeMetrics={beforeSectionMetrics}
          talkConfig={talkConfig}
          customFillers={customFillers}
        />
      )}
    </div>
  );
};

