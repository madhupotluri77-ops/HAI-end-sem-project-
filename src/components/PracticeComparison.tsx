import React from 'react';
import { SpeechAttempt } from '../types/speech';
import { formatTime, TALK_TYPE_CONFIGS } from '../config/talkTypes';
import { evaluateNegotiatedGoal } from '../utils/scoreCalculator';
import { TrendingUp, TrendingDown, Minus, GitCompare, Target, CheckCircle2, AlertTriangle } from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface PracticeComparisonProps {
  currentAttempt: SpeechAttempt;
  previousAttempt: SpeechAttempt;
}

interface ComparisonRow {
  id: string;
  label: string;
  prevDisplay: string;
  currDisplay: string;
  prevScore: number;
  currScore: number;
  deltaText: string;
  outcome: 'improved' | 'declined' | 'same';
}

export const PracticeComparison: React.FC<PracticeComparisonProps> = ({
  currentAttempt,
  previousAttempt,
}) => {
  const scoreDelta = currentAttempt.overallScore - previousAttempt.overallScore;

  // Pace closeness to 120-150 WPM ideal range
  const paceScoreDelta =
    currentAttempt.metrics.pace.score - previousAttempt.metrics.pace.score;
  const paceRawDelta =
    currentAttempt.metrics.pace.rawNumericValue - previousAttempt.metrics.pace.rawNumericValue;

  // Fillers (fewer per min is better)
  const fillerDiff = Number(
    (previousAttempt.fillersPerMinute - currentAttempt.fillersPerMinute).toFixed(1)
  );
  const fillerCountDiff = previousAttempt.fillersCount - currentAttempt.fillersCount;

  // Duration score delta
  const durationScoreDelta =
    currentAttempt.metrics.duration.score - previousAttempt.metrics.duration.score;

  // Vocal variation delta
  const vocalDelta =
    currentAttempt.metrics.vocalVariation.score - previousAttempt.metrics.vocalVariation.score;

  const rows: ComparisonRow[] = [
    {
      id: 'overall',
      label: 'Overall Score',
      prevDisplay: `${previousAttempt.overallScore}/100`,
      currDisplay: `${currentAttempt.overallScore}/100`,
      prevScore: previousAttempt.overallScore,
      currScore: currentAttempt.overallScore,
      deltaText:
        scoreDelta > 0
          ? `+${scoreDelta} pts`
          : scoreDelta < 0
            ? `${scoreDelta} pts`
            : 'No change',
      outcome: scoreDelta > 0 ? 'improved' : scoreDelta < 0 ? 'declined' : 'same',
    },
    {
      id: 'pace',
      label: 'Speaking Pace',
      prevDisplay: `${previousAttempt.metrics.pace.rawNumericValue} WPM`,
      currDisplay: `${currentAttempt.metrics.pace.rawNumericValue} WPM`,
      prevScore: previousAttempt.metrics.pace.score,
      currScore: currentAttempt.metrics.pace.score,
      deltaText:
        paceRawDelta === 0
          ? 'Same WPM'
          : `${paceRawDelta > 0 ? '+' : ''}${paceRawDelta} WPM`,
      outcome:
        paceScoreDelta > 0 ? 'improved' : paceScoreDelta < 0 ? 'declined' : 'same',
    },
    {
      id: 'fillers',
      label: 'Filler Words',
      prevDisplay: `${previousAttempt.fillersCount} (${previousAttempt.fillersPerMinute}/min)`,
      currDisplay: `${currentAttempt.fillersCount} (${currentAttempt.fillersPerMinute}/min)`,
      prevScore: previousAttempt.metrics.fillers.score,
      currScore: currentAttempt.metrics.fillers.score,
      deltaText:
        fillerCountDiff > 0
          ? `↓ ${fillerCountDiff} fewer (${fillerDiff >= 0 ? `-${fillerDiff}/min` : ''})`
          : fillerCountDiff < 0
            ? `↑ ${Math.abs(fillerCountDiff)} more`
            : 'Same count',
      outcome:
        fillerCountDiff > 0 || fillerDiff > 0
          ? 'improved'
          : fillerCountDiff < 0 || fillerDiff < 0
            ? 'declined'
            : 'same',
    },
    {
      id: 'duration',
      label: 'Duration',
      prevDisplay: formatTime(previousAttempt.audioDuration),
      currDisplay: formatTime(currentAttempt.audioDuration),
      prevScore: previousAttempt.metrics.duration.score,
      currScore: currentAttempt.metrics.duration.score,
      deltaText:
        durationScoreDelta > 0
          ? `+${durationScoreDelta} pts closer to target`
          : durationScoreDelta < 0
            ? `${durationScoreDelta} pts from target`
            : 'Same timing score',
      outcome:
        durationScoreDelta > 0
          ? 'improved'
          : durationScoreDelta < 0
            ? 'declined'
            : 'same',
    },
    {
      id: 'vocal',
      label: 'Vocal Variation',
      prevDisplay: `${previousAttempt.metrics.vocalVariation.score}/100`,
      currDisplay: `${currentAttempt.metrics.vocalVariation.score}/100`,
      prevScore: previousAttempt.metrics.vocalVariation.score,
      currScore: currentAttempt.metrics.vocalVariation.score,
      deltaText:
        vocalDelta > 0
          ? `+${vocalDelta} pts`
          : vocalDelta < 0
            ? `${vocalDelta} pts`
            : 'No change',
      outcome: vocalDelta > 0 ? 'improved' : vocalDelta < 0 ? 'declined' : 'same',
    },
  ];

  const improvedCount = rows.filter((r) => r.outcome === 'improved').length;
  const declinedCount = rows.filter((r) => r.outcome === 'declined').length;

  return (
    <section className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <GitCompare className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-50">
                Practice Comparison: Run #{previousAttempt.attemptNumber} vs Run #{currentAttempt.attemptNumber}
              </h3>
              <ProvenanceLabel
                type="code"
                detail="Computed in code: Score deltas and pace, filler, duration, and vocal changes are calculated directly from both runs."
              />
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {improvedCount} improved • {declinedCount} declined compared to your previous rehearsal
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border ${
            scoreDelta > 0
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
              : scoreDelta < 0
                ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                : 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700'
          }`}
        >
          {scoreDelta > 0 ? (
            <TrendingUp className="w-3.5 h-3.5" />
          ) : scoreDelta < 0 ? (
            <TrendingDown className="w-3.5 h-3.5" />
          ) : (
            <Minus className="w-3.5 h-3.5" />
          )}
          <span>
            {scoreDelta > 0
              ? `+${scoreDelta} pts overall improvement`
              : scoreDelta < 0
                ? `${scoreDelta} pts overall change`
                : 'Same overall score'}
          </span>
        </span>
      </div>

      {/* Comparison Metric Cards & Progress Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {rows.map((row) => {
          const badgeStyle =
            row.outcome === 'improved'
              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50'
              : row.outcome === 'declined'
                ? 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50'
                : 'text-stone-600 dark:text-stone-400 bg-stone-100 dark:bg-stone-800';

          const currBarColor =
            row.outcome === 'improved'
              ? 'bg-emerald-500'
              : row.outcome === 'declined'
                ? 'bg-rose-500'
                : 'bg-indigo-500';

          return (
            <div
              key={row.id}
              className="p-3.5 rounded-2xl bg-stone-50/80 dark:bg-stone-800/40 border border-stone-200/80 dark:border-stone-800 flex flex-col justify-between space-y-3 hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    {row.label}
                  </span>
                  {row.outcome === 'improved' ? (
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : row.outcome === 'declined' ? (
                    <TrendingDown className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  ) : (
                    <Minus className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  )}
                </div>

                <div className="text-xs text-stone-500 dark:text-stone-400">
                  {row.prevDisplay} <span className="mx-1">→</span>
                  <strong className="text-sm font-extrabold text-stone-900 dark:text-stone-50">
                    {row.currDisplay}
                  </strong>
                </div>
              </div>

              {/* Dual progress comparison bars (Previous vs Current Score) */}
              <div className="space-y-1.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-stone-400">
                    <span>Prev #{previousAttempt.attemptNumber}</span>
                    <span className="font-mono">{row.prevScore}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-700 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, Math.min(100, row.prevScore))}%` }}
                      className="h-full rounded-full bg-stone-400 dark:bg-stone-500 transition-all duration-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-stone-600 dark:text-stone-300">
                    <span>Curr #{currentAttempt.attemptNumber}</span>
                    <span className="font-mono">{row.currScore}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-700 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, Math.min(100, row.currScore))}%` }}
                      className={`h-full rounded-full transition-all duration-700 ${currBarColor}`}
                    />
                  </div>
                </div>

                <div className={`text-[11px] font-bold px-2 py-0.5 rounded-md text-center ${badgeStyle}`}>
                  {row.deltaText}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Since Last Time Summary (computed in code: per-minute changes, top crutch word, last goal met) */}
      {(() => {
        const currMin = Math.max(0.25, currentAttempt.audioDuration / 60);
        const prevMin = Math.max(0.25, previousAttempt.audioDuration / 60);

        const currRepeatsPerMin = Number((currentAttempt.repetitionsCount / currMin).toFixed(1));
        const prevRepeatsPerMin = Number((previousAttempt.repetitionsCount / prevMin).toFixed(1));
        const repeatsPerMinDelta = Number((currRepeatsPerMin - prevRepeatsPerMin).toFixed(1));

        const currLongPausesPerMin = Number((currentAttempt.totalLongPauses / currMin).toFixed(1));
        const prevLongPausesPerMin = Number((previousAttempt.totalLongPauses / prevMin).toFixed(1));
        const longPausesPerMinDelta = Number((currLongPausesPerMin - prevLongPausesPerMin).toFixed(1));

        const fillersPerMinDelta = Number(
          (currentAttempt.fillersPerMinute - previousAttempt.fillersPerMinute).toFixed(1)
        );

        const crutchCandidates = (currentAttempt.repeatedWordStats || [])
          .filter((w) => w.isCrutchWord)
          .sort((a, b) => b.count - a.count);
        const topCrutch = crutchCandidates[0]
          ? { word: crutchCandidates[0].word, count: crutchCandidates[0].count }
          : currentAttempt.fillerList?.[0]
            ? { word: currentAttempt.fillerList[0].word, count: currentAttempt.fillerList[0].count }
            : null;

        const prevCrutchCount = topCrutch
          ? (previousAttempt.repeatedWordStats || []).find(
              (w) => w.word.toLowerCase() === topCrutch.word.toLowerCase()
            )?.count ??
            (previousAttempt.fillerList || []).find(
              (f) => f.word.toLowerCase() === topCrutch.word.toLowerCase()
            )?.count ??
            0
          : 0;

        const prevGoal = previousAttempt.negotiatedGoal;
        const goalEval = prevGoal
          ? evaluateNegotiatedGoal(
              prevGoal,
              currentAttempt,
              TALK_TYPE_CONFIGS[currentAttempt.talkTypeId]
            )
          : null;

        return (
          <div className="p-4 rounded-2xl bg-stone-50/90 dark:bg-stone-800/40 border border-stone-200/80 dark:border-stone-800 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                Since Last Time
              </span>
              <ProvenanceLabel
                type="code"
                align="right"
                detail="Computed in code: Per-minute rate changes, top crutch word, and previous goal evaluation."
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Per-minute changes */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  Per-minute changes
                </span>
                <p className="text-stone-800 dark:text-stone-200 font-medium">
                  Fillers: {fillersPerMinDelta > 0 ? '+' : ''}
                  {fillersPerMinDelta}/min • Pace: {paceRawDelta > 0 ? '+' : ''}
                  {paceRawDelta} WPM • Repeats: {repeatsPerMinDelta > 0 ? '+' : ''}
                  {repeatsPerMinDelta}/min • Long pauses: {longPausesPerMinDelta > 0 ? '+' : ''}
                  {longPausesPerMinDelta}/min
                </p>
              </div>

              {/* Top crutch word */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  Top crutch word
                </span>
                <p className="text-stone-800 dark:text-stone-200 font-medium">
                  {topCrutch ? (
                    <>
                      <strong>&quot;{topCrutch.word}&quot;</strong> ({topCrutch.count}×
                      {prevCrutchCount > 0 ? `, prev ${prevCrutchCount}×` : ''})
                    </>
                  ) : (
                    'None detected'
                  )}
                </p>
              </div>

              {/* Whether last goal was met */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 flex items-center gap-1">
                  <Target className="w-3 h-3 text-indigo-500" />
                  <span>Previous goal</span>
                </span>
                {goalEval ? (
                  <p
                    className={`font-semibold flex items-center gap-1 ${
                      goalEval.met
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {goalEval.met ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{goalEval.summary}</span>
                  </p>
                ) : (
                  <p className="text-stone-500 dark:text-stone-400">
                    No goal locked on Run #{previousAttempt.attemptNumber}
                  </p>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
