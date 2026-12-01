import React, { useState } from 'react';
import {
  CoachingTip,
  SpeechAttempt,
  CoachingLevel,
  NegotiatedGoal,
} from '../types/speech';
import { TALK_TYPE_CONFIGS } from '../config/talkTypes';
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
  onMarkIntentional?: (metricId: string, issueName: string) => void;
  onRateCue?: (metricId: string, rating: 'up' | 'down', reason?: string) => void;
  committedMetricId?: string | null;
  onSelectCommitment?: (metricId: string) => void;
  onSaveNegotiatedGoal?: (goal: NegotiatedGoal) => void;
  suppressedRules?: Record<string, { count: number; name: string }>;
  onUndoSuppression?: (issueType: string) => void;
  coachingLevel?: CoachingLevel;
}

interface ProposalMeta {
  metricId: NegotiatedGoal['metricId'];
  raw: number;
  unit: string;
  direction: 'lower' | 'higher' | 'match';
  step: number;
  min: number;
  max: number;
}

function getProposalMeta(
  metricId: string,
  attempt?: SpeechAttempt
): ProposalMeta {
  const cfg = attempt ? TALK_TYPE_CONFIGS[attempt.talkTypeId] : TALK_TYPE_CONFIGS.pitch;
  switch (metricId) {
    case 'fillers':
      return {
        metricId: 'fillers',
        raw: cfg.targetFillersPerMin,
        unit: '/min',
        direction: 'lower',
        step: 0.5,
        min: 0,
        max: 20,
      };
    case 'pauses':
      return {
        metricId: 'pauses',
        raw: cfg.targetMaxPauseSeconds,
        unit: 's max',
        direction: 'lower',
        step: 0.5,
        min: 0.5,
        max: 10,
      };
    case 'repetition':
      return {
        metricId: 'repetition',
        raw: 2,
        unit: '%',
        direction: 'lower',
        step: 0.5,
        min: 0.5,
        max: 15,
      };
    case 'vocal_variation':
      return {
        metricId: 'vocal_variation',
        raw: cfg.expectedVocalDynamicMin,
        unit: '/100',
        direction: 'higher',
        step: 5,
        min: 30,
        max: 100,
      };
    case 'duration':
      return {
        metricId: 'duration',
        raw: attempt?.targetDurationSeconds || cfg.targetDurationSeconds,
        unit: 's',
        direction: 'match',
        step: 10,
        min: 30,
        max: 900,
      };
    case 'pace':
    default:
      return {
        metricId: 'pace',
        raw: Math.round((cfg.idealPaceRange[0] + cfg.idealPaceRange[1]) / 2),
        unit: ' WPM',
        direction: 'match',
        step: 5,
        min: 60,
        max: 220,
      };
  }
}

export const TopThingsToFix: React.FC<TopThingsToFixProps> = ({
  tips,
  attempt,
  onShowMeWhere,
  onDisagreeCue,
  onMarkIntentional,
  onRateCue,
  committedMetricId,
  onSelectCommitment,
  onSaveNegotiatedGoal,
  suppressedRules,
  onUndoSuppression,
  coachingLevel = 'coach_me',
}) => {
  const [whyOpen, setWhyOpen] = useState<Record<string, boolean>>({});
  const [disagreeOpen, setDisagreeOpen] = useState<Record<string, boolean>>({});
  const [disagreedReasons, setDisagreedReasons] = useState<Record<string, string>>({});
  const [ratings, setRatings] = useState<Record<string, 'up' | 'down'>>({});
  const [downReasons, setDownReasons] = useState<Record<string, string>>({});

  // Per-cue negotiated goal draft state
  const [goalModeByMetric, setGoalModeByMetric] = useState<
    Record<string, 'proposed' | 'easier' | 'harder' | 'custom'>
  >({});
  const [customValByMetric, setCustomValByMetric] = useState<Record<string, string>>({});
  const [confirmedExtremeByMetric, setConfirmedExtremeByMetric] = useState<
    Record<string, boolean>
  >({});

  const suppressedEntries = suppressedRules ? Object.entries(suppressedRules) : [];
  const filteredTips = (tips || []).filter((t) => !suppressedRules?.[t.metricId]);

  if (
    coachingLevel === 'just_data' ||
    (filteredTips.length === 0 && suppressedEntries.length === 0)
  ) {
    return null;
  }

  const showGoalsAndQuestions = coachingLevel === 'coach_me';
  const displayTips = filteredTips.slice(0, 2);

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
    'Not relevant',
    'Too vague',
    'Already know this',
    'Unfair',
  ];

  const handleChooseGoalMode = (
    tip: CoachingTip,
    mode: 'proposed' | 'easier' | 'harder' | 'custom',
    customOverride?: string
  ) => {
    const meta = getProposalMeta(tip.metricId, attempt);
    const stepDelta =
      meta.direction === 'lower'
        ? mode === 'easier'
          ? Math.max(meta.step, Number((meta.raw * 0.25).toFixed(1)))
          : mode === 'harder'
            ? -Math.max(meta.step * 0.5, Number((meta.raw * 0.2).toFixed(1)))
            : 0
        : meta.direction === 'higher'
          ? mode === 'easier'
            ? -Math.max(meta.step, Math.round(meta.raw * 0.12))
            : mode === 'harder'
              ? Math.max(meta.step, Math.round(meta.raw * 0.1))
              : 0
          : mode === 'easier'
            ? meta.step
            : mode === 'harder'
              ? -meta.step
              : 0;

    let chosenRaw = meta.raw;
    if (mode === 'easier' || mode === 'harder') {
      chosenRaw = Number(
        Math.max(meta.min, Math.min(meta.max, meta.raw + stepDelta)).toFixed(1)
      );
      setCustomValByMetric((prev) => ({ ...prev, [tip.metricId]: String(chosenRaw) }));
    } else if (mode === 'custom') {
      const parsed = parseFloat(customOverride ?? customValByMetric[tip.metricId] ?? String(meta.raw));
      if (!Number.isNaN(parsed)) {
        chosenRaw = Number(Math.max(meta.min, Math.min(meta.max, parsed)).toFixed(1));
      }
    } else {
      chosenRaw = meta.raw;
      setCustomValByMetric((prev) => ({ ...prev, [tip.metricId]: String(meta.raw) }));
    }

    setGoalModeByMetric((prev) => ({ ...prev, [tip.metricId]: mode }));
    const deviationPct =
      meta.raw > 0 ? Math.round((Math.abs(chosenRaw - meta.raw) / meta.raw) * 100) : 0;

    if (deviationPct <= 50) {
      setConfirmedExtremeByMetric((prev) => ({ ...prev, [tip.metricId]: false }));
      if (onSaveNegotiatedGoal) {
        onSaveNegotiatedGoal({
          metricId: meta.metricId,
          targetValue: `${chosenRaw}${meta.unit}`,
          rawTarget: chosenRaw,
          status: 'pending',
          originalProposal: tip.goal,
          originalRawTarget: meta.raw,
          deviationPercent: deviationPct,
          adjustmentType: mode,
        });
      }
    } else {
      // Wait for explicit confirmation before committing if > 50% away
      setConfirmedExtremeByMetric((prev) => ({ ...prev, [tip.metricId]: false }));
    }
  };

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
              <ProvenanceLabel
                type="ai"
                detail="Written by AI: Coaching tweaks and goals suggested by Gemini based on your weakest computed metrics."
              />
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Clear, physical cues for your next run—like a cricket coach tweaking your stance.
            </p>
          </div>
        </div>
      </div>

      {/* Visible AI Behavior Change Note when an issue type is marked Intentional twice */}
      {suppressedEntries.length > 0 && (
        <div className="space-y-2">
          {suppressedEntries.map(([issueKey, rule]) => (
            <div
              key={issueKey}
              className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900 dark:text-indigo-200"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>
                  You marked <strong>{rule.name}</strong> as intentional twice, so I&apos;ve stopped flagging it.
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
      {displayTips.length > 0 && (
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
            const isCommitted =
              committedMetricId === tip.metricId ||
              attempt?.negotiatedGoal?.metricId === tip.metricId;
            const currentRating =
              ratings[tip.metricId] ?? attempt?.cueFeedback?.[tip.metricId]?.rating;
            const currentDownReason =
              downReasons[tip.metricId] ?? attempt?.cueFeedback?.[tip.metricId]?.reason;
            const isMarkedIntentionalThisRun =
              attempt?.intentionalIssues?.includes(tip.metricId) ?? false;

            const proposal = getProposalMeta(tip.metricId, attempt);
            const goalMode = goalModeByMetric[tip.metricId] || 'proposed';
            const activeValStr =
              customValByMetric[tip.metricId] ?? String(proposal.raw);
            const activeValNum = Number.isNaN(parseFloat(activeValStr))
              ? proposal.raw
              : Number(Math.max(proposal.min, Math.min(proposal.max, parseFloat(activeValStr))).toFixed(1));
            const deviationPct =
              proposal.raw > 0
                ? Math.round((Math.abs(activeValNum - proposal.raw) / proposal.raw) * 100)
                : 0;
            const isExtremeDeviation = goalMode !== 'proposed' && deviationPct > 50;
            const isExtremeConfirmed = confirmedExtremeByMetric[tip.metricId] ?? false;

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

                  {/* Cue Control Buttons */}
                  {(onShowMeWhere || showGoalsAndQuestions || onRateCue || onMarkIntentional) && (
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

                      {showGoalsAndQuestions && gapInfo && (
                        <button
                          type="button"
                          onClick={() => setWhyOpen({ ...whyOpen, [tip.metricId]: !isWhy })}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <HelpCircle className="w-3 h-3 text-amber-500" />
                          <span>Why?</span>
                          {isWhy ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      )}

                      {showGoalsAndQuestions && onMarkIntentional && (
                        <button
                          type="button"
                          onClick={() => onMarkIntentional(tip.metricId, tip.issue)}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                            isMarkedIntentionalThisRun
                              ? 'bg-indigo-600 text-white'
                              : 'bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300'
                          }`}
                        >
                          {isMarkedIntentionalThisRun ? 'Intentional ✓' : 'Intentional'}
                        </button>
                      )}

                      {showGoalsAndQuestions && (
                        <button
                          type="button"
                          onClick={() =>
                            setDisagreeOpen({ ...disagreeOpen, [tip.metricId]: !isDisagree })
                          }
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-semibold transition-colors cursor-pointer"
                        >
                          I disagree
                        </button>
                      )}

                      {/* Thumbs Up / Down */}
                      <div className="flex items-center gap-0.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => {
                            setRatings({ ...ratings, [tip.metricId]: 'up' });
                            onRateCue?.(tip.metricId, 'up');
                          }}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            currentRating === 'up'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600'
                              : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400'
                          }`}
                          title="Helpful cue"
                          aria-label="Thumbs up"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRatings({ ...ratings, [tip.metricId]: 'down' });
                            onRateCue?.(tip.metricId, 'down', currentDownReason);
                          }}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            currentRating === 'down'
                              ? 'bg-rose-100 dark:bg-rose-950 text-rose-600'
                              : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400'
                          }`}
                          title="Not helpful"
                          aria-label="Thumbs down"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Why? Drawer */}
                  {showGoalsAndQuestions && isWhy && gapInfo && (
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
                        <strong className="font-mono text-amber-700 dark:text-amber-300">
                          {gapInfo.gap}
                        </strong>
                      </div>
                    </div>
                  )}

                  {/* I Disagree Reason Chips */}
                  {showGoalsAndQuestions && isDisagree && (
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
                          Recorded: &quot;{disagreedReasons[tip.metricId]}&quot;.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Thumbs Down Reason Chips */}
                  {currentRating === 'down' && (
                    <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 space-y-2 text-xs">
                      <p className="font-semibold text-rose-800 dark:text-rose-300">
                        Why wasn&apos;t this cue helpful?
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {thumbsDownOptions.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setDownReasons({ ...downReasons, [tip.metricId]: opt });
                              onRateCue?.(tip.metricId, 'down', opt);
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                              currentDownReason === opt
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

                {/* Negotiated Goal Footer (Coach me level only) */}
                {showGoalsAndQuestions && (
                  <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800/80 bg-stone-50/80 dark:bg-stone-800/40 -mx-5 -mb-5 p-4 rounded-b-3xl space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 mb-0.5">
                          <Target className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                          <span>Coach proposes for next run</span>
                        </div>
                        <p className="text-sm font-bold text-indigo-700 dark:text-indigo-300">
                          {goalMode === 'proposed'
                            ? tip.goal
                            : `Custom target: ${activeValNum}${proposal.unit}`}
                        </p>
                      </div>

                      {onSelectCommitment && (
                        <button
                          type="button"
                          disabled={isExtremeDeviation && !isExtremeConfirmed}
                          onClick={() => {
                            onSelectCommitment(tip.metricId);
                            if (onSaveNegotiatedGoal) {
                              onSaveNegotiatedGoal({
                                metricId: proposal.metricId,
                                targetValue:
                                  goalMode === 'proposed'
                                    ? tip.goal
                                    : `${activeValNum}${proposal.unit}`,
                                rawTarget:
                                  goalMode === 'proposed' ? proposal.raw : activeValNum,
                                status: 'pending',
                                originalProposal: tip.goal,
                                originalRawTarget: proposal.raw,
                                deviationPercent: deviationPct,
                                adjustmentType: goalMode,
                              });
                            }
                          }}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50 ${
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

                    {/* Negotiate: Easier / Harder / Custom */}
                    {onSaveNegotiatedGoal && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleChooseGoalMode(tip, 'easier')}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer ${
                            goalMode === 'easier'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-indigo-300'
                          }`}
                        >
                          Easier
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChooseGoalMode(tip, 'harder')}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer ${
                            goalMode === 'harder'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-indigo-300'
                          }`}
                        >
                          Harder
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChooseGoalMode(tip, 'custom')}
                          className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer ${
                            goalMode === 'custom'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-indigo-300'
                          }`}
                        >
                          Own value
                        </button>

                        {goalMode !== 'proposed' && (
                          <div className="inline-flex items-center gap-1 ml-1">
                            <input
                              type="number"
                              step={proposal.step}
                              min={proposal.min}
                              max={proposal.max}
                              value={activeValStr}
                              onChange={(e) => {
                                setCustomValByMetric({
                                  ...customValByMetric,
                                  [tip.metricId]: e.target.value,
                                });
                                handleChooseGoalMode(tip, 'custom', e.target.value);
                              }}
                              aria-label="Custom goal value"
                              className="w-16 px-2 py-0.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 font-mono font-bold text-stone-900 dark:text-stone-100 text-center"
                            />
                            <span className="text-stone-500">{proposal.unit}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* >50% Deviation Computed Note + Confirm / Revert */}
                    {isExtremeDeviation && !isExtremeConfirmed && (
                      <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-900 dark:text-amber-200 space-y-2">
                        <p>
                          <strong>Note:</strong> {activeValNum}
                          {proposal.unit} is <strong>{deviationPct}%</strong> away from the
                          coach&apos;s proposal ({proposal.raw}
                          {proposal.unit}).
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmedExtremeByMetric((prev) => ({
                                ...prev,
                                [tip.metricId]: true,
                              }));
                              onSaveNegotiatedGoal?.({
                                metricId: proposal.metricId,
                                targetValue: `${activeValNum}${proposal.unit}`,
                                rawTarget: activeValNum,
                                status: 'pending',
                                originalProposal: tip.goal,
                                originalRawTarget: proposal.raw,
                                deviationPercent: deviationPct,
                                adjustmentType: goalMode,
                              });
                              onSelectCommitment?.(tip.metricId);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                          >
                            Confirm goal
                          </button>
                          <button
                            type="button"
                            onClick={() => handleChooseGoalMode(tip, 'proposed')}
                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-stone-800 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-semibold cursor-pointer"
                          >
                            Revert to proposed
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

