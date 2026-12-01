import React, { useState, useEffect } from 'react';
import { SpeechAttempt, MetricEvaluation } from '../types/speech';
import { ScoreRing, getPerformanceLabel } from './ScoreRing';
import { computeDataQuality, computeWhatIfScore } from '../utils/scoreCalculator';
import { TALK_TYPE_CONFIGS, buildEffectiveTalkConfig } from '../config/talkTypes';
import { ProvenanceLabel } from './ProvenanceLabel';
import {
  Award,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  Undo2,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';

interface PerformanceSummaryProps {
  attempt: SpeechAttempt;
  talkTypeName: string;
  onUndoAdaptiveTargets?: () => void;
}

export const PerformanceSummary: React.FC<PerformanceSummaryProps> = ({
  attempt,
  talkTypeName,
  onUndoAdaptiveTargets,
}) => {
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [fillersRemoved, setFillersRemoved] = useState(0);
  const [simLongestPause, setSimLongestPause] = useState(attempt.longestPauseSeconds);
  const [simWpm, setSimWpm] = useState(attempt.metrics.pace.rawNumericValue);

  useEffect(() => {
    setFillersRemoved(0);
    setSimLongestPause(attempt.longestPauseSeconds);
    setSimWpm(attempt.metrics.pace.rawNumericValue);
  }, [attempt.id, attempt.longestPauseSeconds, attempt.metrics.pace.rawNumericValue]);

  const featureList: MetricEvaluation[] = [
    attempt.metrics.duration,
    attempt.metrics.pace,
    attempt.metrics.fillers,
    attempt.metrics.repetition,
    attempt.metrics.pauses,
    attempt.metrics.vocalVariation,
  ];

  const onTargetCount = featureList.filter((m) => m.status === 'green').length;
  const needsAdjustmentCount = featureList.filter((m) => m.status === 'amber').length;
  const needsAttentionCount = featureList.filter((m) => m.status === 'red').length;

  const targetSeconds =
    attempt.targetDurationSeconds ||
    TALK_TYPE_CONFIGS[attempt.talkTypeId]?.targetDurationSeconds ||
    180;
  const dataQuality = computeDataQuality(attempt.audioDuration, targetSeconds);
  const isSoftened = dataQuality.level !== 'High';

  const baseConfig = buildEffectiveTalkConfig(attempt.talkTypeId, targetSeconds);
  const whatIfResult = computeWhatIfScore(attempt, baseConfig, {
    fillersRemovedCount: fillersRemoved,
    simulatedLongestPauseSeconds: simLongestPause,
    simulatedWpm: simWpm,
  });
  const scoreDelta = whatIfResult.overallScore - attempt.overallScore;

  const performanceLabel = getPerformanceLabel(attempt.overallScore, dataQuality.level);

  const qualityBadgeStyle =
    dataQuality.level === 'High'
      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
      : dataQuality.level === 'Medium'
        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-sm transition-all duration-200">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-50">
                Overall Presentation Performance
              </h3>
              <ProvenanceLabel
                type="code"
                detail="Computed in code: Overall score and feature scores are weighted directly from your audio duration, WPM pace, filler rate, repetition rate, pause timings, and pitch variation."
              />
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Dynamically calculated from your 6 evaluation metrics for {talkTypeName}.
            </p>
          </div>
        </div>

        {/* Status summary counts + Data Quality indicator */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${qualityBadgeStyle}`}
            title={dataQuality.explanation}
          >
            {dataQuality.level === 'High' ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertTriangle className="w-3 h-3" />
            )}
            <span>Data Quality: {dataQuality.level}</span>
          </span>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3" />
            <span>{onTargetCount} On Target</span>
          </span>
          {needsAdjustmentCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              <AlertTriangle className="w-3 h-3" />
              <span>
                {needsAdjustmentCount} {isSoftened ? 'Preliminary' : 'Needs Adjustment'}
              </span>
            </span>
          )}
          {needsAttentionCount > 0 && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border ${
                isSoftened
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
              }`}
            >
              <AlertCircle className="w-3 h-3" />
              <span>
                {needsAttentionCount} {isSoftened ? 'Early Signal' : 'Needs Attention'}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Explanation note when Adaptive Targets updated a target (with Undo) */}
      {attempt.adaptiveTargetNotice && (
        <div className="mb-4 p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/70 flex flex-wrap items-center justify-between gap-3 text-xs text-indigo-900 dark:text-indigo-200">
          <div className="flex items-start gap-2.5 flex-1 min-w-[220px]">
            <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="font-bold">Targets updated:</strong>{' '}
              {attempt.adaptiveTargetNotice.message}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ProvenanceLabel
              type="code"
              align="right"
              detail="Computed in code: Adaptive targets step halfway from your previous run toward the standard target after 2+ runs."
            />
            {onUndoAdaptiveTargets && (
              <button
                type="button"
                onClick={onUndoAdaptiveTargets}
                className="px-3 py-1 rounded-full bg-white dark:bg-stone-800 text-indigo-700 dark:text-indigo-300 font-bold border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                <span>Undo</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Explanation note when Data Quality is Low or Medium */}
      {isSoftened && (
        <div className="mb-5 p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 flex items-start justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="font-bold">Data Quality: {dataQuality.level}</strong> —{' '}
              {dataQuality.explanation}
            </p>
          </div>
          <ProvenanceLabel
            type="code"
            align="right"
            detail="Computed in code: Data Quality is Low when under 30s or under 50% of target duration, Medium when under 75%, and High otherwise."
            className="shrink-0"
          />
        </div>
      )}

      {/* Predict then Reveal filler gap summary */}
      {typeof attempt.predictedFillers === 'number' && (() => {
        const predicted = attempt.predictedFillers;
        const actual = attempt.fillersCount;
        const gap = predicted - actual;
        const gapText =
          gap === 0
            ? 'Exact match!'
            : gap > 0
              ? `guessed ${gap} more than actual (+${gap})`
              : `guessed ${Math.abs(gap)} fewer than actual (${gap})`;

        return (
          <div className="mb-5 p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/70 flex flex-wrap items-center justify-between gap-3 text-xs text-indigo-900 dark:text-indigo-200">
            <div className="flex items-center gap-2.5">
              <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <p className="leading-relaxed">
                <strong className="font-bold">Filler prediction vs actual:</strong> You guessed{' '}
                <strong className="font-mono">{predicted}</strong>, actual counted{' '}
                <strong className="font-mono">{actual}</strong> — {gapText}.
              </p>
            </div>
            <ProvenanceLabel
              type="code"
              align="right"
              detail="Computed in code: Compares your pre-reveal guess against the deterministic filler count."
            />
          </div>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Circular Progress Indicator */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center text-center p-4 rounded-2xl bg-stone-50/70 dark:bg-stone-950/40 border border-stone-100 dark:border-stone-800/80 gap-2">
          <ScoreRing
            score={attempt.overallScore}
            size={156}
            strokeWidth={12}
            label="Overall Presentation Score"
            subtitle={
              isSoftened
                ? `Preliminary read: ${performanceLabel}`
                : `Performance: ${performanceLabel}`
            }
            dataQuality={dataQuality.level}
          />
          <ProvenanceLabel
            type="code"
            detail="Computed in code: Weighted composite of Pace (20%), Fillers (20%), Duration (18%), Pauses (16%), Vocal Variation (14%), and Repetition (12%)."
          />
        </div>

        {/* Right: Individual Feature Score Breakdown */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
            <div className="flex items-center gap-2">
              <span>Individual Feature Breakdown</span>
              <ProvenanceLabel
                type="code"
                detail="Computed in code: Each sub-score is calculated deterministically against target thresholds."
              />
            </div>
            <span>Score / 100</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {featureList.map((metric) => {
              const effectiveStatus =
                isSoftened && metric.status === 'red' ? 'amber' : metric.status;
              const barColor =
                effectiveStatus === 'green'
                  ? 'bg-emerald-500'
                  : effectiveStatus === 'amber'
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
              const textColor =
                effectiveStatus === 'green'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : effectiveStatus === 'amber'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400';

              return (
                <div
                  key={metric.id}
                  className="p-3 rounded-2xl bg-stone-50/80 dark:bg-stone-800/40 border border-stone-200/70 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200 truncate">
                      {metric.name}
                    </span>
                    <span className={`text-xs font-extrabold font-mono ${textColor}`}>
                      {metric.score}/100
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-stone-200/80 dark:bg-stone-700/60 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, Math.min(100, metric.score))}%` }}
                      className={`h-full rounded-full transition-all duration-700 ease-out ${barColor}`}
                    />
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                    <span className="truncate">{metric.valueDisplay}</span>
                    <span className="font-medium shrink-0 ml-2">
                      {metric.status === 'green'
                        ? 'On Target'
                        : isSoftened
                          ? metric.status === 'amber'
                            ? 'Preliminary'
                            : 'Early Signal'
                          : metric.status === 'amber'
                            ? 'Needs Adjustment'
                            : 'Needs Attention'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* What-if Score Sliders Drawer (inside existing PerformanceSummary card) */}
      <div className="mt-5 pt-4 border-t border-stone-100 dark:border-stone-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setWhatIfOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
            <span>{whatIfOpen ? 'Hide what-if sliders' : 'What-if score explorer'}</span>
          </button>

          <span className="text-[11px] text-stone-500 dark:text-stone-400">
            Estimated from our scoring rules, not a prediction.
          </span>
        </div>

        {whatIfOpen && (
          <div className="mt-3 p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/80 dark:border-stone-700/80 space-y-4 animate-in fade-in duration-150">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-bold text-stone-500 dark:text-stone-400">
                    Simulated Score
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold font-mono text-stone-900 dark:text-stone-50">
                      {whatIfResult.overallScore}/100
                    </span>
                    <span
                      className={`text-xs font-bold font-mono ${
                        scoreDelta > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : scoreDelta < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-stone-500'
                      }`}
                    >
                      ({scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta} pts)
                    </span>
                  </div>
                </div>
                <ProvenanceLabel
                  type="code"
                  detail="Computed in code using the exact Pace, Fillers, and Pauses scoring rules."
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setFillersRemoved(0);
                  setSimLongestPause(attempt.longestPauseSeconds);
                  setSimWpm(attempt.metrics.pace.rawNumericValue);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-stone-700 dark:text-stone-300">
                    Remove fillers
                  </span>
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    -{fillersRemoved} ({whatIfResult.simulatedFillersCount} left • {whatIfResult.fillerScore}/100)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, attempt.fillersCount)}
                  step={1}
                  value={fillersRemoved}
                  disabled={attempt.fillersCount === 0}
                  onChange={(e) => setFillersRemoved(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                  aria-label="Remove fillers"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-stone-700 dark:text-stone-300">
                    Shorten longest pause
                  </span>
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {simLongestPause.toFixed(1)}s ({whatIfResult.pauseScore}/100)
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={Math.max(0.5, Number(attempt.longestPauseSeconds.toFixed(1)))}
                  step={0.1}
                  value={simLongestPause}
                  onChange={(e) => setSimLongestPause(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                  aria-label="Shorten longest pause"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-stone-700 dark:text-stone-300">
                    Change pace
                  </span>
                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {simWpm} WPM ({whatIfResult.paceScore}/100)
                  </span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={190}
                  step={2}
                  value={simWpm}
                  onChange={(e) => setSimWpm(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                  aria-label="Change pace"
                />
              </div>
            </div>

            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Estimated from our scoring rules, not a prediction.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
