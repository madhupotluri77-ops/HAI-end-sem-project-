import React, { useState, useEffect, useMemo } from 'react';
import { SpeechAttempt } from '../types/speech';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import {
  TimelineRangeStats,
  computeTimelineRangeStats,
  computeBestSliceComparison,
} from '../utils/timelineMetrics';
import { SectionRedoModal } from './SectionRedoModal';
import {
  X,
  Play,
  Sparkles,
  Mic,
  Trophy,
  Loader2,
  AlertCircle,
  MessageSquareWarning,
  Gauge,
  PauseCircle,
  Clock,
} from 'lucide-react';

interface TimelineSectionPanelProps {
  attempt: SpeechAttempt;
  allAttempts?: SpeechAttempt[];
  talkConfig: TalkTypeConfig;
  customFillers?: string[];
  selectedRange: { start: number; end: number };
  onClose: () => void;
  onPlayRange: (start: number, end: number, label: string) => void;
}

export const TimelineSectionPanel: React.FC<TimelineSectionPanelProps> = ({
  attempt,
  allAttempts = [],
  talkConfig,
  customFillers = [],
  selectedRange,
  onClose,
  onPlayRange,
}) => {
  const stats: TimelineRangeStats = useMemo(
    () =>
      computeTimelineRangeStats(
        attempt,
        selectedRange.start,
        selectedRange.end,
        customFillers
      ),
    [attempt, selectedRange.start, selectedRange.end, customFillers]
  );

  const [insightAnswer, setInsightAnswer] = useState<string | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const [showBestComparison, setShowBestComparison] = useState(false);
  const [isRedoOpen, setIsRedoOpen] = useState(false);

  useEffect(() => {
    setInsightAnswer(null);
    setInsightError(null);
    setInsightLoading(false);
    setShowBestComparison(false);
  }, [attempt.id, selectedRange.start, selectedRange.end]);

  const bestComparison = useMemo(
    () =>
      showBestComparison
        ? computeBestSliceComparison(stats, attempt, allAttempts, customFillers)
        : null,
    [showBestComparison, stats, attempt, allAttempts, customFillers]
  );

  const handleWhatHappenedHere = async () => {
    setInsightLoading(true);
    setInsightError(null);

    try {
      const response = await fetch('/api/section-insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startSeconds: stats.start,
          endSeconds: stats.end,
          sectionTranscript: stats.transcript,
          words: stats.words.map((w) => ({
            word: w.word,
            start: w.start,
            end: w.end,
          })),
          stats: {
            durationSeconds: stats.durationSeconds,
            wordCount: stats.wordCount,
            wpm: stats.wpm,
            fillersCount: stats.fillersCount,
            fillersPerMinute: stats.fillersPerMinute,
            fillerList: stats.fillerList,
            pausesCount: stats.pausesCount,
            longestPauseSeconds: stats.longestPauseSeconds,
            pauses: stats.pauses,
          },
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Server returned ${response.status}`);
      }

      setInsightAnswer(data.answer || "I can't tell from this recording.");
    } catch (err: any) {
      setInsightError(err?.message || 'Could not analyze this section right now.');
    } finally {
      setInsightLoading(false);
    }
  };

  const redoText =
    stats.transcript ||
    '(No spoken words captured in this gap — practice delivering your next sentence cleanly.)';

  return (
    <>
      <div
        role="region"
        aria-label="Selected timeline section floating panel"
        className="sticky bottom-4 z-30 ds-card p-6 space-y-4"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-[#22D3EE]/15 border border-cyan-500/30 text-[#22D3EE]">
              Selected Section
            </span>
            <span className="font-display text-[16px] sm:text-[20px] font-bold text-[#F4F4F8] tabular-nums">
              {formatTime(stats.start)} – {formatTime(stats.end)}
            </span>
            <span className="text-[14px] text-[#A1A1B5] tabular-nums">
              ({stats.durationSeconds}s · {stats.wordCount} words)
            </span>
          </div>

          <div className="flex items-center gap-2">
            {attempt.audioUrl && (
              <button
                type="button"
                onClick={() =>
                  onPlayRange(
                    stats.start,
                    stats.end,
                    `Selection ${formatTime(stats.start)}–${formatTime(stats.end)}`
                  )
                }
                className="ds-btn-secondary gap-2 text-[14px]"
              >
                <Play className="w-4 h-4 fill-current text-[#22D3EE]" />
                <span>Play section</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close selected section panel"
              className="w-12 h-12 rounded-full bg-[#1E1E28] hover:bg-[#252535] border border-white/10 text-[#F4F4F8] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section Stats Computed in Code */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="ds-subcard p-4">
            <span className="text-[14px] text-[#A1A1B5] font-medium flex items-center gap-1.5">
              <MessageSquareWarning className="w-4 h-4 text-[#FBBF24]" />
              <span>Fillers</span>
            </span>
            <div className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums mt-1">
              {stats.fillersCount}{' '}
              <span className="text-[14px] font-normal text-[#A1A1B5]">
                ({stats.fillersPerMinute}/min)
              </span>
            </div>
          </div>

          <div className="ds-subcard p-4">
            <span className="text-[14px] text-[#A1A1B5] font-medium flex items-center gap-1.5">
              <Gauge className="w-4 h-4 text-[#22D3EE]" />
              <span>Pace (WPM)</span>
            </span>
            <div className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums mt-1">
              {stats.wpm} <span className="text-[14px] font-normal text-[#A1A1B5]">wpm</span>
            </div>
          </div>

          <div className="ds-subcard p-4">
            <span className="text-[14px] text-[#A1A1B5] font-medium flex items-center gap-1.5">
              <PauseCircle className="w-4 h-4 text-[#FBBF24]" />
              <span>Pauses (&gt;1s)</span>
            </span>
            <div className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums mt-1">
              {stats.pausesCount}
            </div>
          </div>

          <div className="ds-subcard p-4">
            <span className="text-[14px] text-[#A1A1B5] font-medium flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#34D399]" />
              <span>Longest Pause</span>
            </span>
            <div className="font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums mt-1">
              {stats.longestPauseSeconds}s
            </div>
          </div>
        </div>

        {/* Transcript for Selected Range */}
        <div className="ds-subcard p-4 max-h-28 overflow-y-auto">
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#A1A1B5] block mb-1">
            Transcript for this range
          </span>
          <p className="text-[14px] sm:text-[16px] text-[#F4F4F8] leading-relaxed">
            {stats.transcript || 'No spoken words fell inside this selected time range.'}
          </p>
        </div>

        {/* 3 Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleWhatHappenedHere}
            disabled={insightLoading}
            className="ds-btn-primary gap-2 text-[14px]"
          >
            {insightLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-white" />
            )}
            <span>What happened here?</span>
          </button>

          <button
            type="button"
            onClick={() => setIsRedoOpen(true)}
            className="ds-btn-secondary gap-2 text-[14px]"
          >
            <Mic className="w-4 h-4 text-[#22D3EE]" />
            <span>Redo this part</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBestComparison((prev) => !prev)}
            aria-pressed={showBestComparison}
            className={`inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-full text-[14px] font-semibold transition-colors cursor-pointer border ${
              showBestComparison
                ? 'bg-[#6366F1]/20 border-2 border-[#6366F1] text-[#22D3EE] shadow-sm'
                : 'ds-btn-secondary'
            }`}
          >
            <Trophy className="w-4 h-4 text-[#34D399]" />
            <span>Compare with my best</span>
          </button>
        </div>

        {/* Gemini "What happened here?" Grounded Answer (<60 words) */}
        {(insightAnswer || insightError) && (
          <div
            className={`p-4 rounded-[16px] border text-[14px] leading-relaxed ${
              insightError
                ? 'bg-[#FB7185]/10 border border-[#FB7185]/40 text-[#FB7185]'
                : 'bg-[#1E1E28] border border-white/10 text-[#F4F4F8]'
            }`}
          >
            {insightError ? (
              <div className="flex items-start gap-2 font-medium">
                <AlertCircle className="w-4 h-4 text-[#FB7185] shrink-0 mt-0.5" />
                <span>{insightError}</span>
              </div>
            ) : (
              <div className="space-y-1">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#22D3EE] block">
                  Coach Note (from this slice only)
                </span>
                <p>{insightAnswer}</p>
              </div>
            )}
          </div>
        )}


        {/* Code-Computed Comparison with Best */}
        {showBestComparison && bestComparison && (
          <div className="p-4 rounded-[16px] bg-[#E7F6EF] border border-[#1F9D6B] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-[#125E40]">
                <Trophy className="w-4 h-4" />
                <span>Comparison vs {bestComparison.referenceLabel}</span>
              </span>
              <span className="text-[14px] font-medium text-[#F4F4F8]">{bestComparison.summary}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[14px]">
              <div className="bg-[#1E1E28] border border-white/10 rounded-[16px] p-3">
                <span className="text-[12px] font-semibold text-[#A1A1B5] block">Pace</span>
                <span className="font-bold text-[#F4F4F8] tabular-nums">
                  {bestComparison.sectionWpm} vs {bestComparison.bestWpm} WPM
                </span>
                <span className="block text-[12px] font-semibold text-[#A1A1B5] tabular-nums mt-0.5">
                  {bestComparison.wpmDelta >= 0
                    ? `+${bestComparison.wpmDelta}`
                    : bestComparison.wpmDelta}{' '}
                  WPM
                </span>
              </div>

              <div className="bg-[#1E1E28] border border-white/10 rounded-[16px] p-3">
                <span className="text-[12px] font-semibold text-[#A1A1B5] block">Fillers / min</span>
                <span className="font-bold text-[#F4F4F8] tabular-nums">
                  {bestComparison.sectionFillersPerMin} vs {bestComparison.bestFillersPerMin}
                </span>
                <span
                  className={`block text-[12px] font-bold tabular-nums mt-0.5 ${
                    bestComparison.fillersPerMinDelta > 0
                      ? 'text-[#FB7185]'
                      : 'text-[#34D399]'
                  }`}
                >
                  {bestComparison.fillersPerMinDelta > 0
                    ? `+${bestComparison.fillersPerMinDelta}/min (higher)`
                    : `${bestComparison.fillersPerMinDelta}/min (lower)`}
                </span>
              </div>

              <div className="bg-[#1E1E28] border border-white/10 rounded-[16px] p-3">
                <span className="text-[12px] font-semibold text-[#A1A1B5] block">Longest pause</span>
                <span className="font-bold text-[#F4F4F8] tabular-nums">
                  {bestComparison.sectionLongestPause}s vs {bestComparison.bestLongestPause}s
                </span>
                <span
                  className={`block text-[12px] font-bold tabular-nums mt-0.5 ${
                    bestComparison.longestPauseDelta > 0
                      ? 'text-[#FBBF24]'
                      : 'text-[#34D399]'
                  }`}
                >
                  {bestComparison.longestPauseDelta > 0
                    ? `+${bestComparison.longestPauseDelta}s (longer)`
                    : `${bestComparison.longestPauseDelta}s (shorter)`}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section Redo Recorder Modal */}
      <SectionRedoModal
        isOpen={isRedoOpen}
        onClose={() => setIsRedoOpen(false)}
        sectionText={redoText}
        beforeMetrics={stats.beforeMetrics}
        talkConfig={talkConfig}
        customFillers={customFillers}
      />
    </>
  );
};
