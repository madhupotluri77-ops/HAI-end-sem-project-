import React, { useState } from 'react';
import { CoachingTip, CueFeedbackReason, SpeechAttempt } from '../types/speech';
import { getCoachingMetricBreakdown } from '../utils/scoreCalculator';
import { STATUS_TOKENS } from '../theme/designSystem';
import {
  Target,
  Lightbulb,
  Sparkles,
  HelpCircle,
  EyeOff,
  RotateCcw,
  MapPin,
  ThumbsUp,
  ThumbsDown,
  Check,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react';

const DOWN_REASONS: CueFeedbackReason[] = [
  'Not relevant',
  'Too vague',
  'Already know this',
  'Unfair',
];

const METRIC_LABELS: Record<string, string> = {
  duration: 'Duration',
  pace: 'Pace',
  fillers: 'Filler words',
  repetition: 'Repeated words',
  pauses: 'Pauses (>1s)',
  vocal_variation: 'Vocal variation',
};

interface TopThingsToFixProps {
  tips: CoachingTip[];
  attempt?: SpeechAttempt;
  onPracticeAgain?: () => void;
  onShowMeWhere?: (metricId: string, cueIndex: number) => void;
  onTryThisGoal?: (metricId: string, tip: CoachingTip) => void;
  onRateCue?: (
    cueIndex: number,
    metricId: string,
    issue: string,
    rating: 'up' | 'down' | null,
    reason?: CueFeedbackReason
  ) => void;
  onShowHiddenCue?: (metricId: string) => void;
  layout?: 'grid' | 'stack';
}

export const TopThingsToFix: React.FC<TopThingsToFixProps> = ({
  tips,
  attempt,
  onShowMeWhere,
  onTryThisGoal,
  onRateCue,
  onShowHiddenCue,
  layout = 'grid',
}) => {
  const [expandedCards, setExpandedCards] = useState<Record<number, boolean>>({});
  const [localDisagreeOpen, setLocalDisagreeOpen] = useState<Record<number, boolean>>({});

  if (!tips || tips.length === 0) {
    return null;
  }

  const displayTips = tips.slice(0, 2);
  const shownMetricIds = new Set(
    displayTips.map((t, idx) => t.metricId || attempt?.weakestMetricIds?.[idx] || '')
  );
  const hiddenCueTypes = (attempt?.hiddenCueTypes || []).filter(
    (id) => id && !shownMetricIds.has(id)
  );

  const toggleWhy = (index: number) => {
    setExpandedCards((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#22D3EE]/15 border border-cyan-500/30 text-[#22D3EE] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#F4F4F8]">
              Fix These 2 Things Next Time
            </h3>
            <p className="text-[14px] text-[#A1A1B5]">
              Clear, physical cues for your next run—like a cricket coach tweaking your stance.
            </p>
          </div>
        </div>
      </div>

      <div
        className={
          layout === 'stack'
            ? 'grid grid-cols-1 gap-4'
            : 'grid grid-cols-1 md:grid-cols-2 gap-6'
        }
      >
        {displayTips.map((tip, index) => {
          const priority = index === 0 ? '1' : '2';
          const priorityToken = index === 0 ? STATUS_TOKENS.red : STATUS_TOKENS.amber;
          const PriorityIcon = index === 0 ? AlertCircle : AlertTriangle;

          const resolvedMetricId = tip.metricId || attempt?.weakestMetricIds?.[index] || '';
          const breakdown = attempt ? getCoachingMetricBreakdown(attempt, resolvedMetricId) : null;
          const isWhyOpen = !!expandedCards[index];

          const feedback = (attempt?.cueFeedback || []).find((entry) =>
            resolvedMetricId ? entry.metricId === resolvedMetricId : entry.cueIndex === index
          );
          const isDisagreed = feedback?.rating === 'down' || !!localDisagreeOpen[index];
          const isFallback = Boolean(
            resolvedMetricId && attempt?.fallbackCueTypes?.includes(resolvedMetricId)
          );
          const isGoalActive = Boolean(
            attempt?.nextRunGoal &&
              !attempt.nextRunGoal.isCustomText &&
              resolvedMetricId &&
              attempt.nextRunGoal.metricId === resolvedMetricId
          );

          return (
            <div
              key={tip.metricId || index}
              className="ds-card relative flex flex-col justify-between p-6 overflow-hidden"
            >
              <div>
                {/* Priority Header + Quick Thumbs Up */}
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-bold rounded-full border ${priorityToken.badgeClass}`}
                  >
                    <PriorityIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Coach Cue #{priority}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-semibold text-[#A1A1B5]">
                      Highest impact
                    </span>
                    {onRateCue && (
                      <button
                        type="button"
                        aria-label="Helpful cue"
                        aria-pressed={feedback?.rating === 'up'}
                        onClick={() => {
                          setLocalDisagreeOpen((prev) => ({ ...prev, [index]: false }));
                          onRateCue(
                            index,
                            resolvedMetricId,
                            tip.issue,
                            feedback?.rating === 'up' ? null : 'up'
                          );
                        }}
                        className={`min-h-[48px] inline-flex items-center gap-1.5 px-3 rounded-full text-[14px] font-bold border transition-colors cursor-pointer ${
                          feedback?.rating === 'up'
                            ? STATUS_TOKENS.green.badgeClass
                            : 'bg-[#1E1E28] border-white/10 text-[#A1A1B5] hover:text-[#F4F4F8] hover:bg-[#252535]'
                        }`}
                      >
                        <ThumbsUp className="w-4 h-4" />
                        <span className="sr-only">Helpful</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Fallback notice if shown only because no other cue was available */}
                {isFallback && (
                  <div className={`mb-4 p-3 rounded-[16px] border text-[14px] flex flex-wrap items-center justify-between gap-2 ${STATUS_TOKENS.amber.badgeClass}`}>
                    <span>
                      {attempt?.intentionalSuppressedTypes?.includes(resolvedMetricId)
                        ? 'Stopped flagging after you marked it intentional twice. '
                        : 'Hidden because you marked it unhelpful. '}
                      <span className="text-[#A1A1B5]">(No other cue available)</span>
                    </span>
                    {onShowHiddenCue && (
                      <button
                        type="button"
                        onClick={() => onShowHiddenCue(resolvedMetricId)}
                        className="font-bold text-[#22D3EE] underline underline-offset-2 cursor-pointer"
                      >
                        {attempt?.intentionalSuppressedTypes?.includes(resolvedMetricId)
                          ? 'Undo'
                          : 'Show again'}
                      </button>
                    )}
                  </div>
                )}

                {/* Issue Title */}
                <h4 className="font-display text-[20px] font-bold text-[#F4F4F8] mb-2">
                  {tip.issue}
                </h4>

                {/* Practical Tip */}
                <div className="flex items-start gap-2 mb-4 text-[#A1A1B5] text-[14px] leading-relaxed">
                  <Lightbulb className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
                  <p>{tip.tip}</p>
                </div>

                {/* 3 Cue Buttons: "Show me where", "Why?", "I disagree" */}
                <div className="flex flex-wrap items-center gap-2 mb-4 pt-4 border-t border-white/10">
                  {onShowMeWhere && resolvedMetricId && (
                    <button
                      type="button"
                      onClick={() => onShowMeWhere(resolvedMetricId, index)}
                      className="ds-btn-secondary gap-1.5 px-4 text-[14px]"
                    >
                      <MapPin className="w-4 h-4 text-[#22D3EE]" />
                      <span>Show me where</span>
                    </button>
                  )}

                  {breakdown && (
                    <button
                      type="button"
                      aria-expanded={isWhyOpen}
                      onClick={() => toggleWhy(index)}
                      className={
                        isWhyOpen
                          ? 'ds-btn-primary gap-1.5 px-4 text-[14px]'
                          : 'ds-btn-secondary gap-1.5 px-4 text-[14px]'
                      }
                    >
                      <HelpCircle className="w-4 h-4" />
                      <span>Why?</span>
                    </button>
                  )}

                  <button
                    type="button"
                    aria-expanded={isDisagreed}
                    aria-pressed={feedback?.rating === 'down'}
                    onClick={() => {
                      if (onRateCue) {
                        const turningOff = feedback?.rating === 'down';
                        setLocalDisagreeOpen((prev) => ({
                          ...prev,
                          [index]: !turningOff,
                        }));
                        onRateCue(
                          index,
                          resolvedMetricId,
                          tip.issue,
                          turningOff ? null : 'down',
                          turningOff ? undefined : feedback?.reason
                        );
                      } else {
                        setLocalDisagreeOpen((prev) => ({
                          ...prev,
                          [index]: !prev[index],
                        }));
                      }
                    }}
                    className={`min-h-[48px] inline-flex items-center gap-1.5 px-4 rounded-full text-[14px] font-semibold border transition-colors cursor-pointer ${
                      isDisagreed
                        ? STATUS_TOKENS.red.badgeClass
                        : 'ds-btn-secondary'
                    }`}
                  >
                    <ThumbsDown className="w-4 h-4" />
                    <span>I disagree</span>
                  </button>
                </div>

                {/* "Why?" value, target and gap panel */}
                {isWhyOpen && breakdown && (
                  <div className="mb-4 p-4 rounded-[16px] bg-[#1E1E28] border border-white/10 text-[14px] space-y-2">
                    <p className="font-bold text-[#F4F4F8]">{breakdown.comparisonLine}</p>
                    <div className="grid grid-cols-1 gap-2 pt-2 border-t border-white/10">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#A1A1B5] font-medium">Value:</span>
                        <span className="font-bold text-[#F4F4F8] text-right tabular-nums">
                          {breakdown.measured}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#A1A1B5] font-medium">Target:</span>
                        <span className="font-bold text-[#F4F4F8] text-right tabular-nums">
                          {breakdown.target}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[#A1A1B5] font-medium">Gap:</span>
                        <span className="font-bold text-[#FB7185] text-right tabular-nums">
                          {breakdown.gap}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* "I disagree" reason chips */}
                {isDisagreed && onRateCue && (
                  <div className="mb-4 p-4 rounded-[16px] bg-[#1E1E28] border border-white/10 space-y-2">
                    <p className="text-[14px] font-semibold text-[#F4F4F8]">
                      Why do you disagree?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {DOWN_REASONS.map((reason) => {
                        const isSelected = feedback?.reason === reason;
                        return (
                          <button
                            key={reason}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() =>
                              onRateCue(
                                index,
                                resolvedMetricId,
                                tip.issue,
                                'down',
                                isSelected ? undefined : reason
                              )
                            }
                            className={`min-h-[48px] px-4 rounded-full text-[14px] font-semibold border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#6366F1]/20 border-2 border-[#6366F1] text-[#22D3EE] shadow-sm'
                                : 'bg-[#15151C] border-white/10 text-[#F4F4F8] hover:bg-[#252535]'
                            }`}
                          >
                            {reason}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Goal for next attempt + "I'll try this" */}
              <div className="pt-4 border-t border-white/10 bg-[#1E1E28] -mx-6 -mb-6 px-6 py-4 rounded-b-[16px] flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#A1A1B5] mb-1">
                    <Target className="w-4 h-4 text-[#22D3EE]" />
                    <span>Target for your next run</span>
                  </div>
                  <p className="font-display text-[16px] font-bold text-[#F4F4F8]">
                    {tip.goal}
                  </p>
                </div>

                {onTryThisGoal && resolvedMetricId && (
                  <button
                    type="button"
                    onClick={() => onTryThisGoal(resolvedMetricId, tip)}
                    className={
                      isGoalActive
                        ? `min-h-[48px] inline-flex items-center gap-1.5 px-5 rounded-full text-[14px] font-bold border transition-colors cursor-pointer shrink-0 ${STATUS_TOKENS.green.badgeClass}`
                        : 'ds-btn-primary px-5 text-[14px] shrink-0'
                    }
                  >
                    {isGoalActive && <Check className="w-4 h-4" />}
                    <span>{isGoalActive ? 'Next goal set' : "I'll try this"}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Hidden Cue Types Notice with Show again / Undo */}
      {hiddenCueTypes.length > 0 && (
        <div className="space-y-2">
          {hiddenCueTypes.map((metricId) => {
            const cueLabel = METRIC_LABELS[metricId] || metricId;
            const isIntentionalRule = Boolean(
              attempt?.intentionalSuppressedTypes?.includes(metricId)
            );
            return (
              <div
                key={metricId}
                className="ds-card px-4 py-3 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-2 text-[14px] text-[#4A463F]">
                  <EyeOff className="w-4 h-4 text-[#14141A] shrink-0" />
                  <span>
                    <strong className="text-[#14141A]">{cueLabel}</strong> cue:{' '}
                    {isIntentionalRule
                      ? 'Stopped flagging after you marked it intentional twice.'
                      : 'Hidden because you marked it unhelpful.'}
                  </span>
                </div>
                {onShowHiddenCue && (
                  <button
                    type="button"
                    onClick={() => onShowHiddenCue(metricId)}
                    className="ds-btn-secondary gap-1.5 px-4 text-[14px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isIntentionalRule ? 'Undo' : 'Show again'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

