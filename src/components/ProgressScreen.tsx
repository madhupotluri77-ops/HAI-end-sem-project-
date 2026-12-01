import React, { useState } from 'react';
import { SpeechAttempt } from '../types/speech';
import { TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import {
  TrendingUp,
  TrendingDown,
  PlayCircle,
  ChevronRight,
  Activity,
} from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface ProgressScreenProps {
  attempts: SpeechAttempt[];
  participantId?: string;
  onSelectAttempt: (attempt: SpeechAttempt) => void;
  onPracticeAgain: () => void;
}

type MetricKey =
  | 'overallScore'
  | 'pace'
  | 'fillersPerMin'
  | 'pauses'
  | 'vocalVariation'
  | 'duration';

export const ProgressScreen: React.FC<ProgressScreenProps> = ({
  attempts,
  participantId,
  onSelectAttempt,
  onPracticeAgain,
}) => {
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('overallScore');

  // Filter strictly to the active student's attempts in this session
  const trimmedPid = participantId?.trim().toLowerCase();
  const studentAttempts = trimmedPid
    ? attempts.filter(
        (a) => !a.participantId || a.participantId.trim().toLowerCase() === trimmedPid
      )
    : attempts;

  if (!studentAttempts || studentAttempts.length === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16 px-4">
        <h3 className="text-xl font-bold text-stone-900 dark:text-stone-100">
          No attempts in your session yet
        </h3>
        <p className="text-sm text-stone-500 dark:text-stone-400 mt-2 mb-6">
          Record or try a demo session to see your personal progress chart and performance trends.
        </p>
        <button
          type="button"
          onClick={onPracticeAgain}
          className="px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-transform active:scale-95 shadow-md cursor-pointer"
        >
          Practise again
        </button>
      </div>
    );
  }

  // Sort chronological for chart
  const sortedAttempts = [...studentAttempts].sort((a, b) => a.timestamp - b.timestamp);
  const firstAttempt = sortedAttempts[0];
  const latestAttempt = sortedAttempts[sortedAttempts.length - 1];
  const hasDemoRuns = sortedAttempts.some((a) => a.isDemo);

  // Code-computed summary sentence directly below chart
  const buildPrimaryChartSentence = (): string => {
    if (sortedAttempts.length < 2) {
      return `Baseline recorded: Overall score ${latestAttempt.overallScore}/100, ${latestAttempt.metrics.pace.rawNumericValue} WPM, ${latestAttempt.fillersPerMinute.toFixed(1)} fillers/min, and ${latestAttempt.totalLongPauses} long pauses.`;
    }

    if (firstAttempt.fillersPerMinute > 0) {
      const dropPct = Math.round(
        ((firstAttempt.fillersPerMinute - latestAttempt.fillersPerMinute) /
          firstAttempt.fillersPerMinute) *
          100
      );
      if (dropPct > 0) {
        return `Fillers per minute dropped ${dropPct}% since attempt 1`;
      }
      if (dropPct < 0) {
        return `Fillers per minute rose ${Math.abs(dropPct)}% since attempt 1`;
      }
      return `Fillers per minute stayed steady at ${latestAttempt.fillersPerMinute.toFixed(1)}/min since attempt 1`;
    }

    const scoreDiff = latestAttempt.overallScore - firstAttempt.overallScore;
    if (scoreDiff > 0) {
      return `Overall score improved ${scoreDiff} points since attempt 1`;
    }
    if (scoreDiff < 0) {
      return `Overall score changed by ${scoreDiff} points since attempt 1`;
    }
    return `Overall score remained steady at ${latestAttempt.overallScore}/100 across ${sortedAttempts.length} attempts`;
  };

  // Dynamic trend cards
  const calculateTrends = () => {
    const trends: { label: string; positive: boolean; text: string }[] = [];

    if (sortedAttempts.length > 1) {
      const scoreDiff = latestAttempt.overallScore - firstAttempt.overallScore;
      if (scoreDiff !== 0) {
        trends.push({
          label: 'Overall Score',
          positive: scoreDiff > 0,
          text: `Overall score ${scoreDiff > 0 ? 'up' : 'down'} ${Math.abs(scoreDiff)} pts since attempt 1`,
        });
      }

      if (firstAttempt.fillersPerMinute > 0) {
        const fillerRateDiff =
          firstAttempt.fillersPerMinute - latestAttempt.fillersPerMinute;
        const fillerPercent = Math.round(
          (fillerRateDiff / firstAttempt.fillersPerMinute) * 100
        );
        if (fillerPercent > 0) {
          trends.push({
            label: 'Fillers per Minute',
            positive: true,
            text: `Fillers per minute dropped ${fillerPercent}% since attempt 1`,
          });
        } else if (fillerPercent < 0) {
          trends.push({
            label: 'Fillers per Minute',
            positive: false,
            text: `Fillers per minute rose ${Math.abs(fillerPercent)}% since attempt 1`,
          });
        }
      }

      const pauseDiff = firstAttempt.totalLongPauses - latestAttempt.totalLongPauses;
      if (pauseDiff !== 0) {
        trends.push({
          label: 'Long Pauses (>2s)',
          positive: pauseDiff > 0,
          text:
            pauseDiff > 0
              ? `Long pauses dropped by ${pauseDiff} since attempt 1`
              : `Long pauses increased by ${Math.abs(pauseDiff)} since attempt 1`,
        });
      }

      const targetPaceMid = 135;
      const initialDist = Math.abs(firstAttempt.metrics.pace.rawNumericValue - targetPaceMid);
      const latestDist = Math.abs(latestAttempt.metrics.pace.rawNumericValue - targetPaceMid);
      if (latestDist < initialDist) {
        trends.push({
          label: 'Speaking Pace',
          positive: true,
          text: `Pace moved closer to 120–150 WPM (${latestAttempt.metrics.pace.rawNumericValue} WPM)`,
        });
      }
    } else {
      trends.push({
        label: 'Baseline Established',
        positive: true,
        text: `Baseline recorded: Score ${latestAttempt.overallScore}/100, ${latestAttempt.fillersPerMinute.toFixed(1)} fillers/min`,
      });
    }

    return trends;
  };

  const trends = calculateTrends();
  const chartSentence = buildPrimaryChartSentence();

  const metricConfigs: Record<
    MetricKey,
    { label: string; unit: string; color: string; getValue: (a: SpeechAttempt) => number }
  > = {
    overallScore: {
      label: 'Overall Score',
      unit: 'pts',
      color: '#6366f1',
      getValue: (a) => a.overallScore,
    },
    pace: {
      label: 'Words / min',
      unit: 'wpm',
      color: '#06b6d4',
      getValue: (a) => a.metrics.pace.rawNumericValue,
    },
    fillersPerMin: {
      label: 'Fillers / min',
      unit: '/min',
      color: '#f97316',
      getValue: (a) => Number((a.fillersPerMinute || 0).toFixed(1)),
    },
    pauses: {
      label: 'Long Pauses',
      unit: 'pauses',
      color: '#ec4899',
      getValue: (a) => a.totalLongPauses,
    },
    vocalVariation: {
      label: 'Vocal Variation',
      unit: 'pts',
      color: '#10b981',
      getValue: (a) => a.metrics.vocalVariation.score,
    },
    duration: {
      label: 'Duration (s)',
      unit: 's',
      color: '#8b5cf6',
      getValue: (a) => Math.round(a.audioDuration),
    },
  };

  // SVG Chart rendering math
  const chartHeight = 220;
  const chartWidth = 600;
  const padding = { top: 30, right: 30, bottom: 40, left: 45 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;

  const currentConfig = metricConfigs[selectedMetric];
  const values = sortedAttempts.map(currentConfig.getValue);

  let minY = Math.min(...values);
  let maxY = Math.max(...values);

  if (selectedMetric === 'overallScore' || selectedMetric === 'vocalVariation') {
    minY = Math.min(minY, 40);
    maxY = 100;
  } else if (selectedMetric === 'fillersPerMin' || selectedMetric === 'pauses') {
    minY = 0;
    maxY = Math.max(maxY + 2, 5);
  } else if (selectedMetric === 'pace') {
    minY = Math.max(80, minY - 15);
    maxY = maxY + 15;
  } else if (selectedMetric === 'duration') {
    minY = Math.max(0, minY - 15);
    maxY = maxY + 15;
  }

  const yRange = maxY - minY || 1;

  const getCoordinates = (index: number, val: number) => {
    const x =
      sortedAttempts.length === 1
        ? padding.left + innerWidth / 2
        : padding.left + (index / (sortedAttempts.length - 1)) * innerWidth;
    const y = padding.top + innerHeight - ((val - minY) / yRange) * innerHeight;
    return { x, y };
  };

  const points = values.map((val, idx) => getCoordinates(idx, val));
  const pathD =
    points.length === 1
      ? ''
      : points.reduce(
          (acc, p, idx) =>
            idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`,
          ''
        );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header & Main Call to Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white/90 dark:bg-stone-900/88 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              {participantId?.trim() ? `${participantId.trim()} • Personal Progress` : 'Your Progress'}
            </span>
            {hasDemoRuns && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                Demo data
              </span>
            )}
          </div>
          <h2 className="text-2xl font-extrabold text-stone-900 dark:text-stone-100 tracking-tight mt-0.5">
            Progress &amp; Consistency
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">
            Showing only your {sortedAttempts.length} practice{' '}
            {sortedAttempts.length === 1 ? 'run' : 'runs'} in this session.
          </p>
        </div>

        <button
          type="button"
          onClick={onPracticeAgain}
          className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md transition-transform active:scale-95 cursor-pointer"
        >
          <PlayCircle className="w-4 h-4" />
          <span>Practise again</span>
        </button>
      </div>

      {/* Key Trend Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {trends.map((t, idx) => (
          <div
            key={idx}
            className="flex items-center gap-3 p-4 rounded-2xl bg-white/90 dark:bg-stone-900/88 border border-stone-200 dark:border-stone-800 shadow-xs"
          >
            <div
              className={`p-2 rounded-xl shrink-0 ${
                t.positive
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
              }`}
            >
              {t.positive ? (
                <TrendingUp className="w-5 h-5" />
              ) : (
                <TrendingDown className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                  {t.label}
                </span>
                <ProvenanceLabel type="code" align="right" />
              </div>
              <p className="text-sm font-bold text-stone-900 dark:text-stone-100 mt-0.5">
                {t.text}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Line Chart */}
      <div className="bg-white/90 dark:bg-stone-900/88 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-4 h-4 text-stone-400" />
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Metric Trajectory
            </h3>
            <ProvenanceLabel
              type="code"
              detail="Computed in code: All chart points and session trend highlights are calculated directly from your recorded attempts."
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-100 dark:bg-stone-800/80 rounded-xl text-xs">
            {(Object.keys(metricConfigs) as MetricKey[]).map((key) => {
              const conf = metricConfigs[key];
              const isSelected = selectedMetric === key;
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSelectedMetric(key)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs font-bold'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
                  }`}
                >
                  {conf.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Responsive SVG Chart */}
        <div className="w-full overflow-x-auto">
          <div className="min-w-[500px]">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-auto overflow-visible"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                const y = padding.top + innerHeight * (1 - pct);
                const val = Number((minY + yRange * pct).toFixed(1));
                return (
                  <g key={i}>
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={chartWidth - padding.right}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray="4 4"
                      className="text-stone-200 dark:text-stone-800"
                    />
                    <text
                      x={padding.left - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="text-[10px] fill-stone-400 dark:fill-stone-500 font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {pathD && (
                <path
                  d={pathD}
                  fill="none"
                  stroke={currentConfig.color}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {points.map((p, idx) => {
                const attempt = sortedAttempts[idx];
                const val = values[idx];

                return (
                  <g
                    key={idx}
                    onClick={() => onSelectAttempt(attempt)}
                    className="cursor-pointer group"
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r="6"
                      fill={currentConfig.color}
                      className="transition-transform group-hover:scale-125 stroke-white dark:stroke-stone-900 stroke-2"
                    />
                    <text
                      x={p.x}
                      y={p.y - 12}
                      textAnchor="middle"
                      className="text-[11px] font-bold fill-stone-800 dark:fill-stone-200"
                    >
                      {val}
                    </text>

                    <text
                      x={p.x}
                      y={chartHeight - 10}
                      textAnchor="middle"
                      className="text-[11px] font-medium fill-stone-500 dark:fill-stone-400"
                    >
                      Attempt #{attempt.attemptNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Code-calculated insight sentence directly beneath chart */}
        <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 text-xs sm:text-sm font-bold text-indigo-900 dark:text-indigo-200 flex flex-wrap items-center justify-center gap-2 text-center">
          <span>{chartSentence}</span>
          <ProvenanceLabel
            type="code"
            align="right"
            detail="Computed in code: Trend delta calculated mathematically between your first and latest attempt."
          />
        </div>
      </div>

      {/* Attempt History List */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm">
        <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 mb-4">
          Your Attempts in this Session
        </h3>

        <div className="divide-y divide-stone-100 dark:divide-stone-800">
          {sortedAttempts.map((attempt) => {
            const config = TALK_TYPE_CONFIGS[attempt.talkTypeId];

            return (
              <div
                key={attempt.id}
                onClick={() => onSelectAttempt(attempt)}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-stone-50/80 dark:hover:bg-stone-800/40 px-3 rounded-xl cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center font-bold text-sm text-stone-800 dark:text-stone-200">
                    #{attempt.attemptNumber}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
                        {config.name}
                      </span>
                      {attempt.isDemo && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">
                          Demo data
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      Duration: {formatTime(attempt.audioDuration)} • {attempt.metrics.pace.rawNumericValue} WPM • {attempt.fillersPerMinute.toFixed(1)} fillers/min • {attempt.totalLongPauses} long pauses
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <span className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                      {attempt.overallScore}
                    </span>
                    <span className="text-xs text-stone-400"> / 100</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-stone-400" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
