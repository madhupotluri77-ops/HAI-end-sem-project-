import React, { useState } from 'react';
import { SpeechAttempt } from '../types/speech';
import { TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import { TrendingUp, TrendingDown, Award, PlayCircle, ArrowRight, CheckCircle2, ChevronRight, Activity } from 'lucide-react';

interface ProgressScreenProps {
  attempts: SpeechAttempt[];
  onSelectAttempt: (attempt: SpeechAttempt) => void;
  onPracticeAgain: () => void;
}

type MetricKey = 'overallScore' | 'pace' | 'fillers' | 'pauses' | 'vocalVariation' | 'duration';

export const ProgressScreen: React.FC<ProgressScreenProps> = ({
  attempts,
  onSelectAttempt,
  onPracticeAgain,
}) => {
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('overallScore');

  if (!attempts || attempts.length === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16 px-4">
        <h3 className="text-xl font-bold text-stone-900 dark:text-stone-100">
          No attempts in this session yet
        </h3>
        <p className="text-sm text-stone-500 dark:text-stone-400 mt-2 mb-6">
          Record or try a demo session to see your progress chart and performance trends.
        </p>
        <button
          type="button"
          onClick={onPracticeAgain}
          className="px-6 py-3 rounded-full bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 font-semibold text-sm transition-transform active:scale-95 shadow-md cursor-pointer"
        >
          Start Practising
        </button>
      </div>
    );
  }

  // Sort chronological for chart
  const sortedAttempts = [...attempts].sort((a, b) => a.timestamp - b.timestamp);
  const firstAttempt = sortedAttempts[0];
  const latestAttempt = sortedAttempts[sortedAttempts.length - 1];

  // Dynamic trend calculations
  const calculateTrends = () => {
    const trends: { label: string; positive: boolean; text: string }[] = [];

    if (sortedAttempts.length > 1) {
      // Score trend
      const scoreDiff = latestAttempt.overallScore - firstAttempt.overallScore;
      if (scoreDiff !== 0) {
        trends.push({
          label: 'Overall Score',
          positive: scoreDiff > 0,
          text: `Overall score ${scoreDiff > 0 ? 'up' : 'down'} ${Math.abs(scoreDiff)} pts since attempt 1`,
        });
      }

      // Filler words trend
      if (firstAttempt.fillersCount > 0) {
        const fillerDiff = firstAttempt.fillersCount - latestAttempt.fillersCount;
        const fillerPercent = Math.round((fillerDiff / firstAttempt.fillersCount) * 100);
        if (fillerPercent > 0) {
          trends.push({
            label: 'Fillers',
            positive: true,
            text: `Fillers down ${fillerPercent}% since attempt 1`,
          });
        } else if (fillerPercent < 0) {
          trends.push({
            label: 'Fillers',
            positive: false,
            text: `Fillers up ${Math.abs(fillerPercent)}% since attempt 1`,
          });
        }
      }

      // Vocal variation trend
      const vocalDiff =
        latestAttempt.metrics.vocalVariation.score -
        firstAttempt.metrics.vocalVariation.score;
      if (vocalDiff !== 0) {
        trends.push({
          label: 'Vocal Variation',
          positive: vocalDiff > 0,
          text: `Vocal variation ${vocalDiff > 0 ? 'up' : 'down'} ${Math.abs(vocalDiff)} pts since attempt 1`,
        });
      }

      // Pace trend
      const targetPaceMid = 135;
      const initialDist = Math.abs(firstAttempt.metrics.pace.rawNumericValue - targetPaceMid);
      const latestDist = Math.abs(latestAttempt.metrics.pace.rawNumericValue - targetPaceMid);
      if (latestDist < initialDist) {
        trends.push({
          label: 'Pace',
          positive: true,
          text: `Pace closer to 120–150 WPM target (${latestAttempt.metrics.pace.rawNumericValue} WPM)`,
        });
      }
    } else {
      trends.push({
        label: 'Baseline Established',
        positive: true,
        text: `Baseline recorded: Score ${latestAttempt.overallScore}/100, ${latestAttempt.fillersCount} fillers`,
      });
    }

    return trends;
  };

  const trends = calculateTrends();

  // Metric metadata for chart
  const metricConfigs: Record<
    MetricKey,
    { label: string; unit: string; color: string; getValue: (a: SpeechAttempt) => number }
  > = {
    overallScore: {
      label: 'Score (0-100)',
      unit: 'pts',
      color: '#6366f1',
      getValue: (a) => a.overallScore,
    },
    pace: {
      label: 'Pace (WPM)',
      unit: 'wpm',
      color: '#06b6d4',
      getValue: (a) => a.metrics.pace.rawNumericValue,
    },
    fillers: {
      label: 'Filler Words',
      unit: 'fillers',
      color: '#f97316',
      getValue: (a) => a.fillersCount,
    },
    pauses: {
      label: 'Long Pauses (>2s)',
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
      label: 'Duration (sec)',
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
  } else if (selectedMetric === 'fillers' || selectedMetric === 'pauses') {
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
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Session Analytics
          </span>
          <h2 className="text-2xl font-extrabold text-stone-900 dark:text-stone-100 tracking-tight mt-0.5">
            Progress & Consistency
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">
            Comparing {sortedAttempts.length} practice {sortedAttempts.length === 1 ? 'run' : 'runs'} in this session.
          </p>
        </div>

        <button
          type="button"
          onClick={onPracticeAgain}
          className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md transition-transform active:scale-95"
        >
          <PlayCircle className="w-4 h-4" />
          <span>Practise Again</span>
        </button>
      </div>

      {/* Key Trend Highlights (e.g. "Fillers down 40% since attempt 1") */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {trends.map((t, idx) => (
          <div
            key={idx}
            className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-xs"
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
            <div>
              <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                {t.label}
              </span>
              <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                {t.text}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Line Chart */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm">
        {/* Metric Selector Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-stone-400" />
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Metric Trajectory
            </h3>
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
                  className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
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
              {/* Horizontal gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                const y = padding.top + innerHeight * (1 - pct);
                const val = Math.round(minY + yRange * pct);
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

              {/* Connecting line */}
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

              {/* Data points */}
              {points.map((p, idx) => {
                const attempt = sortedAttempts[idx];
                const val = values[idx];

                return (
                  <g key={idx} className="cursor-pointer group">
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

                    {/* X-axis label */}
                    <text
                      x={p.x}
                      y={chartHeight - 10}
                      textAnchor="middle"
                      className="text-[11px] font-medium fill-stone-500 dark:fill-stone-400"
                    >
                      Run #{attempt.attemptNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Attempt History List */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm">
        <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 mb-4">
          All Attempts in this Session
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
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500">
                          Demo
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      Duration: {formatTime(attempt.audioDuration)} • {attempt.metrics.pace.rawNumericValue} WPM • {attempt.fillersCount} fillers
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
