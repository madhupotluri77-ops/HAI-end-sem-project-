import React, { useState } from 'react';
import { CoachingTip, SpeechAttempt } from '../types/speech';
import {
  Target,
  Lightbulb,
  Sparkles,
  MapPin,
  HelpCircle,
  ThumbsUp,
  ThumbsDown,
  Check,
  Undo2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface TopThingsToFixProps {
  tips: CoachingTip[];
  attempt?: SpeechAttempt;
  onPracticeAgain?: () => void;
  onShowMeWhere?: (metricId: string) => void;
  onDisagreeCue?: (metricId: string, reason: string) => void;
  committedMetricId?: string | null;
  onSelectCommitment?: (metricId: string) => void;
  suppressedRules?: Record<string, { count: number; name: string }>;
  onUndoSuppression?: (issueType: string) => void;
}

export const TopThingsToFix: React.FC<TopThingsToFixProps> = ({
  tips,
  attempt,
  onShowMeWhere,
  onDisagreeCue,
  committedMetricId,
  onSelectCommitment,
  suppressedRules,
  onUndoSuppression,
}) => {
  const [whyOpen, setWhyOpen] = useState<Record<string, boolean>>({});
  const [disagreeOpen, setDisagreeOpen] = useState<Record<string, boolean>>({});
  const [disagreedReasons, setDisagreedReasons] = useState<Record<string, string>>({});
  const [ratings, setRatings] = useState<Record<string, 'up' | 'down'>>({});
  const [downReasons, setDownReasons] = useState<Record<string, string>>({});

  if (!tips || tips.length === 0) {
    return null;
  }

  const displayTips = tips.slice(0, 2);

  const getMetricGapDetails = (metricId: string) => {
    if (!attempt || !attempt.metrics) return null;
    const metric = Object.values(attempt.metrics).find((m) => m.id === metricId);
    if (!metric) return null;
    return {
      value: metric.valueDisplay,
      target: metric.targetDisplay,
      gap: `${metric.deviationPercent > 0 ? '+' : ''}${metric.deviationPercent}% from ideal`,
    };
  };

  const disagreeOptions = [
    'Stylistic choice',
    'Topic requires it',
    'Pace felt natural',
    'Measurement error',
  ];

  const thumbsDownOptions = [
    'Too vague',
    'Unrealistic target',
    'Already know this',
    'Not helpful',
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <span>Fix These 2 Things Next Time</span>
              <ProvenanceLabel type="ai" detail="Written by AI: Coaching tweaks and goals suggested by Gemini based on your weakest computed metrics." />
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Clear, physical cues for your next run—like a cricket coach tweaking your stance.
            </p>
          </div>
        </div>
      </div>

      {/* Suppression Note (Learning from user) */}
      {suppressedRules && Object.keys(suppressedRules).length > 0 && (
        <div className="space-y-2">
          {Object.entries(suppressedRules).map(([issueKey, rule]) => (
            <div
              key={issueKey}
              className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 flex items-center justify-between gap-2 text-xs text-indigo-900 dark:text-indigo-200"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>
                  You marked <strong>{rule.name}</strong> as intentional twice, so I&apos;ve stopped flagging them.
                </span>
              </div>
              {onUndoSuppression && (
                <button
                  type="button"
                  onClick={() => onUndoSuppression(issueKey)}
                  className="px-3 py-1 rounded-full bg-white dark:bg-stone-800 text-indigo-700 dark:text-indigo-300 font-bold border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Undo2 className="w-3 h-3" />
                  <span>Undo</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Cues Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {displayTips.map((tip, index) => {
          const priority = index === 0 ? '1' : '2';
          const priorityBadge =
            index === 0
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-200 dark:border-rose-900'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-900';

          const gapInfo = getMetricGapDetails(tip.metricId);
          const isWhy = whyOpen[tip.metricId];
          const isDisagree = disagreeOpen[tip.metricId];
          const isCommitted = committedMetricId === tip.metricId;
          const currentRating = ratings[tip.metricId];

          return (
            <div
              key={tip.metricId || index}
              className={`relative flex flex-col justify-between p-5 bg-white dark:bg-stone-900 rounded-3xl border transition-all duration-200 ${
                isCommitted
                  ? 'border-indigo-500 ring-2 ring-indigo-500/30 shadow-md'
                  : 'border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md'
              }`}
            >
              <div className="space-y-3">
                {/* Priority Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-bold rounded-full border ${priorityBadge}`}
                    >
                      <span>Coach Cue #{priority}</span>
                    </span>
                    <ProvenanceLabel type="ai" />
                  </div>

                  <span className="text-[11px] font-medium text-stone-400">
                    Highest impact
                  </span>
                </div>

                {/* Issue Title */}
                <h4 className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                  {tip.issue}
                </h4>

                {/* Practical Tip */}
                <div className="flex items-start gap-2.5 text-stone-600 dark:text-stone-300 text-xs sm:text-sm leading-relaxed">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p>{tip.tip}</p>
                </div>

                {/* Cue Control Buttons: Show me where, Why?, I disagree, Thumbs Up/Down, I'll try this */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                  {onShowMeWhere && (
                    <button
                      type="button"
                      onClick={() => onShowMeWhere(tip.metricId)}
                      className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <MapPin className="w-3 h-3 text-indigo-500" />
                      <span>Show me where</span>
                    </button>
                  )}

                  {gapInfo && (
                    <button
                      type="button"
                      onClick={() => setWhyOpen({ ...whyOpen, [tip.metricId]: !isWhy })}
                      className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <HelpCircle className="w-3 h-3 text-amber-500" />
                      <span>Why?</span>
                      {isWhy ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setDisagreeOpen({ ...disagreeOpen, [tip.metricId]: !isDisagree })}
                    className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-semibold transition-colors cursor-pointer"
                  >
                    I disagree
                  </button>

                  {/* Thumbs Up / Down */}
                  <div className="flex items-center gap-0.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => setRatings({ ...ratings, [tip.metricId]: 'up' })}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        currentRating === 'up'
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600'
                          : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400'
                      }`}
                      title="Helpful tip"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRatings({ ...ratings, [tip.metricId]: 'down' })}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        currentRating === 'down'
                          ? 'bg-rose-100 dark:bg-rose-950 text-rose-600'
                          : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400'
                      }`}
                      title="Not helpful"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Why? Drawer: value, target, gap */}
                {isWhy && gapInfo && (
                  <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 space-y-1 animate-in fade-in duration-150">
                    <div className="flex justify-between">
                      <span className="text-stone-500 dark:text-stone-400">Actual Value:</span>
                      <strong className="font-mono">{gapInfo.value}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-500 dark:text-stone-400">Target Range:</span>
                      <strong className="font-mono">{gapInfo.target}</strong>
                    </div>
                    <div className="flex justify-between border-t border-amber-200 dark:border-amber-900/50 pt-1">
                      <span className="text-stone-500 dark:text-stone-400">Gap:</span>
                      <strong className="font-mono text-amber-700 dark:text-amber-300">{gapInfo.gap}</strong>
                    </div>
                  </div>
                )}

                {/* I Disagree Reason Chips */}
                {isDisagree && (
                  <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-2 text-xs">
                    <p className="font-semibold text-stone-700 dark:text-stone-300">
                      Why do you disagree?
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {disagreeOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setDisagreedReasons({ ...disagreedReasons, [tip.metricId]: opt });
                            if (onDisagreeCue) onDisagreeCue(tip.metricId, opt);
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                            disagreedReasons[tip.metricId] === opt
                              ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 font-bold'
                              : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                    {disagreedReasons[tip.metricId] && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                        Recorded: &quot;{disagreedReasons[tip.metricId]}&quot;. The coach will adapt future suggestions.
                      </p>
                    )}
                  </div>
                )}

                {/* Thumbs Down Reason Chips */}
                {currentRating === 'down' && (
                  <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 space-y-2 text-xs">
                    <p className="font-semibold text-rose-800 dark:text-rose-300">
                      Tell us why this cue didn&apos;t work:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {thumbsDownOptions.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setDownReasons({ ...downReasons, [tip.metricId]: opt })}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                            downReasons[tip.metricId] === opt
                              ? 'bg-rose-600 text-white font-bold'
                              : 'bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Goal for next attempt + "I'll try this" button */}
              <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800/80 bg-stone-50/80 dark:bg-stone-800/40 -mx-5 -mb-5 p-4 rounded-b-3xl flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 mb-0.5">
                    <Target className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                    <span>Target for next run</span>
                  </div>
                  <p className="text-sm font-bold text-indigo-700 dark:text-indigo-300">
                    {tip.goal}
                  </p>
                </div>

                {onSelectCommitment && (
                  <button
                    type="button"
                    onClick={() => onSelectCommitment(tip.metricId)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                      isCommitted
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs active:scale-95'
                    }`}
                  >
                    {isCommitted ? <Check className="w-3.5 h-3.5" /> : null}
                    <span>{isCommitted ? "I'll try this ✓" : "I'll try this"}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
