import React from 'react';
import { SpeechAttempt, MetricEvaluation } from '../types/speech';
import { ScoreRing, getPerformanceLabel } from './ScoreRing';
import { Award, CheckCircle2, AlertTriangle, AlertCircle } from 'lucide-react';

interface PerformanceSummaryProps {
  attempt: SpeechAttempt;
  talkTypeName: string;
}

export const PerformanceSummary: React.FC<PerformanceSummaryProps> = ({
  attempt,
  talkTypeName,
}) => {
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

  const performanceLabel = getPerformanceLabel(attempt.overallScore);

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-sm transition-all duration-200">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-50">
              Overall Presentation Performance
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Dynamically calculated from your 6 evaluation metrics for {talkTypeName}.
            </p>
          </div>
        </div>

        {/* Status summary counts */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3" />
            <span>{onTargetCount} On Target</span>
          </span>
          {needsAdjustmentCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              <AlertTriangle className="w-3 h-3" />
              <span>{needsAdjustmentCount} Needs Adjustment</span>
            </span>
          )}
          {needsAttentionCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              <AlertCircle className="w-3 h-3" />
              <span>{needsAttentionCount} Needs Attention</span>
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Circular Progress Indicator */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center text-center p-4 rounded-2xl bg-stone-50/70 dark:bg-stone-950/40 border border-stone-100 dark:border-stone-800/80">
          <ScoreRing
            score={attempt.overallScore}
            size={156}
            strokeWidth={12}
            label="Overall Presentation Score"
            subtitle={`Performance: ${performanceLabel}`}
          />
        </div>

        {/* Right: Individual Feature Score Breakdown */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
            <span>Individual Feature Breakdown</span>
            <span>Score / 100</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {featureList.map((metric) => {
              const barColor =
                metric.status === 'green'
                  ? 'bg-emerald-500'
                  : metric.status === 'amber'
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
              const textColor =
                metric.status === 'green'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : metric.status === 'amber'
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
    </section>
  );
};
