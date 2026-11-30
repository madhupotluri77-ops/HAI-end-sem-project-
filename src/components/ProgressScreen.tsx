import React, { useState } from 'react';
import { SpeechAttempt } from '../types/speech';
import { TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import { STATUS_TOKENS } from '../theme/designSystem';
import {
  TrendingUp,
  TrendingDown,
  PlayCircle,
  ChevronRight,
  Activity,
  Download,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react';

interface ProgressScreenProps {
  attempts: SpeechAttempt[];
  onSelectAttempt: (attempt: SpeechAttempt) => void;
  onPracticeAgain: () => void;
  onExportCsv?: () => void;
}

type MetricKey = 'overallScore' | 'pace' | 'fillers' | 'pauses';

export const ProgressScreen: React.FC<ProgressScreenProps> = ({
  attempts,
  onSelectAttempt,
  onPracticeAgain,
  onExportCsv,
}) => {
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('overallScore');

  if (!attempts || attempts.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16">
        <div className="ds-card p-8 text-center space-y-4">
          <h3 className="font-display text-[20px] font-bold text-[#F4F4F8]">
            No attempts in this session yet
          </h3>
          <p className="text-[16px] text-[#A1A1B5]">
            Record or try a demo session to see your progress chart and performance trends.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onPracticeAgain}
              className="ds-btn-primary text-[16px]"
            >
              Start Practising
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isShortRun = (att: SpeechAttempt) => {
    const cfg = TALK_TYPE_CONFIGS[att.talkTypeId];
    const dur = att.metrics.duration.rawNumericValue || att.audioDuration || 0;
    return dur < 0.5 * cfg.targetDurationSeconds;
  };

  const sortedAttempts = [...attempts].sort((a, b) => a.timestamp - b.timestamp);
  const comparableAttempts = sortedAttempts.filter((att) => !isShortRun(att));
  const firstComparable = comparableAttempts[0] || sortedAttempts[0];
  const latestComparable = comparableAttempts[comparableAttempts.length - 1] || sortedAttempts[sortedAttempts.length - 1];

  const calculateTrends = () => {
    const trends: { label: string; positive: boolean; text: string }[] = [];

    if (comparableAttempts.length > 1) {
      const scoreDiff = latestComparable.overallScore - firstComparable.overallScore;
      if (scoreDiff !== 0) {
        trends.push({
          label: 'Overall Score',
          positive: scoreDiff > 0,
          text: `Overall score ${scoreDiff > 0 ? 'up' : 'down'} ${Math.abs(scoreDiff)} pts since attempt 1`,
        });
      }

      const firstDurMin = Math.max(0.1, (firstComparable.metrics.duration.rawNumericValue || firstComparable.audioDuration || 60) / 60);
      const latestDurMin = Math.max(0.1, (latestComparable.metrics.duration.rawNumericValue || latestComparable.audioDuration || 60) / 60);
      const firstFillersRate = firstComparable.fillersPerMinute ?? Number(((firstComparable.fillersCount || 0) / firstDurMin).toFixed(1));
      const latestFillersRate = latestComparable.fillersPerMinute ?? Number(((latestComparable.fillersCount || 0) / latestDurMin).toFixed(1));
      const fillerRateDiff = Number((firstFillersRate - latestFillersRate).toFixed(1));
      const fillerPercent = firstFillersRate > 0 ? Math.round((fillerRateDiff / firstFillersRate) * 100) : 0;

      if (fillerPercent !== 0) {
        trends.push({
          label: 'Fillers Rate',
          positive: fillerPercent > 0,
          text: `Fillers rate ${fillerPercent > 0 ? 'down' : 'up'} ${Math.abs(fillerPercent)}% per min since attempt 1`,
        });
      }

      const firstPausesRate = Number(((firstComparable.totalLongPauses || 0) / firstDurMin).toFixed(1));
      const latestPausesRate = Number(((latestComparable.totalLongPauses || 0) / latestDurMin).toFixed(1));
      const pauseRateDiff = Number((firstPausesRate - latestPausesRate).toFixed(1));
      if (pauseRateDiff !== 0) {
        trends.push({
          label: 'Pauses Rate',
          positive: pauseRateDiff > 0,
          text: `Long pauses rate ${pauseRateDiff > 0 ? 'reduced by' : 'up by'} ${Math.abs(pauseRateDiff)}/min since attempt 1`,
        });
      }

      const talkConfig = TALK_TYPE_CONFIGS[latestComparable.talkTypeId];
      const targetPaceMid = (talkConfig.idealPaceRange[0] + talkConfig.idealPaceRange[1]) / 2;
      const initialDist = Math.abs(firstComparable.metrics.pace.rawNumericValue - targetPaceMid);
      const latestDist = Math.abs(latestComparable.metrics.pace.rawNumericValue - targetPaceMid);
      if (latestDist < initialDist) {
        trends.push({
          label: 'Pace',
          positive: true,
          text: `Pace closer to target range (${latestComparable.metrics.pace.rawNumericValue} WPM)`,
        });
      }
    } else {
      trends.push({
        label: 'Baseline Established',
        positive: true,
        text: `Baseline recorded: Score ${latestComparable.overallScore}/100, ${latestComparable.fillersPerMinute}/min fillers`,
      });
    }

    return trends;
  };

  const trends = calculateTrends();

  const metricConfigs: Record<
    MetricKey,
    { label: string; unit: string; getValue: (a: SpeechAttempt) => number }
  > = {
    overallScore: {
      label: 'Score (0-100)',
      unit: 'pts',
      getValue: (a) => a.overallScore,
    },
    pace: {
      label: 'Pace (WPM)',
      unit: 'wpm',
      getValue: (a) => a.metrics.pace.rawNumericValue,
    },
    fillers: {
      label: 'Filler Words',
      unit: 'fillers',
      getValue: (a) => a.fillersCount,
    },
    pauses: {
      label: 'Pauses > 1s',
      unit: 'pauses',
      getValue: (a) => a.totalLongPauses,
    },
  };

  const chartHeight = 250;
  const chartWidth = 640;
  const padding = { top: 36, right: 44, bottom: 48, left: 48 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;

  const currentConfig = metricConfigs[selectedMetric];
  const values = sortedAttempts.map(currentConfig.getValue);

  let minY = Math.min(...values);
  let maxY = Math.max(...values);

  if (selectedMetric === 'overallScore') {
    minY = Math.min(minY, 40);
    maxY = 100;
  } else if (selectedMetric === 'fillers' || selectedMetric === 'pauses') {
    minY = 0;
    maxY = Math.max(maxY + 2, 5);
  } else if (selectedMetric === 'pace') {
    minY = Math.max(80, minY - 15);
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
    points.length <= 1
      ? ''
      : points.reduce(
          (acc, p, idx) => (idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`),
          ''
        );

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      {/* Header & Main Call to Action */}
      <div className="ds-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#22D3EE] block">
            Session Analytics
          </span>
          <h2 className="font-display text-[32px] font-bold text-[#F4F4F8] tracking-tight mt-1">
            Progress &amp; Consistency
          </h2>
          <p className="text-[16px] text-[#A1A1B5] mt-1">
            Comparing {sortedAttempts.length} practice {sortedAttempts.length === 1 ? 'run' : 'runs'} in this session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="ds-btn-secondary gap-2 px-5 text-[14px]"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPracticeAgain}
            className="ds-btn-primary gap-2 px-6 text-[16px]"
          >
            <PlayCircle className="w-4 h-4 text-white" />
            <span>Practise Again</span>
          </button>
        </div>
      </div>

      {/* Key Trend Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {trends.map((t, idx) => {
          const status = t.positive ? STATUS_TOKENS.green : STATUS_TOKENS.amber;
          return (
            <div
              key={idx}
              className="ds-card p-6 flex items-center gap-4"
            >
              <div
                className={`w-12 h-12 rounded-[16px] shrink-0 border flex items-center justify-center ${status.badgeClass}`}
              >
                {t.positive ? (
                  <TrendingUp className="w-5 h-5" />
                ) : (
                  <TrendingDown className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold text-[#A1A1B5]">
                    {t.label}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[12px] font-bold ${status.badgeClass}`}>
                    {t.positive ? 'Improving' : 'Watch'}
                  </span>
                </div>
                <p className="font-display text-[16px] font-bold text-[#F4F4F8] mt-1">
                  {t.text}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Line Chart */}
      <div className="ds-card p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#22D3EE]" />
            <h3 className="font-display text-[20px] font-bold text-[#F4F4F8]">
              Metric Trajectory
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(metricConfigs) as MetricKey[]).map((key) => {
              const conf = metricConfigs[key];
              const isSelected = selectedMetric === key;
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSelectedMetric(key)}
                  className={
                    isSelected
                      ? 'ds-btn-primary px-4 text-[14px]'
                      : 'ds-btn-secondary px-4 text-[14px]'
                  }
                >
                  {conf.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dark chart canvas: Indigo-cyan gradient line, Cyan current run, Grey previous runs, directly labelled */}
        <div className="w-full overflow-x-auto">
          <div className="min-w-[520px]">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label={`${currentConfig.label} across practice runs`}
            >
              <defs>
                <linearGradient id="progressLineGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#6366F1" />
                  <stop offset="100%" stopColor="#22D3EE" />
                </linearGradient>
              </defs>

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
                      stroke="rgba(255, 255, 255, 0.08)"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={padding.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="#A1A1B5"
                      fontSize="12"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Gradient trend line in indigo to cyan */}
              {pathD && (
                <path
                  d={pathD}
                  fill="none"
                  stroke="url(#progressLineGrad)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Data points: Cyan for current (latest) run, Grey for previous runs, direct labels */}
              {points.map((p, idx) => {
                const attempt = sortedAttempts[idx];
                const val = values[idx];
                const isCurrent = idx === sortedAttempts.length - 1;
                const short = isShortRun(attempt);

                return (
                  <g
                    key={attempt.id}
                    onClick={() => onSelectAttempt(attempt)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isCurrent ? 8 : 6}
                      fill={isCurrent ? '#22D3EE' : '#64748B'}
                      stroke={isCurrent ? '#6366F1' : '#15151C'}
                      strokeWidth="2"
                    />
                    <text
                      x={p.x}
                      y={p.y - 14}
                      textAnchor="middle"
                      fill={isCurrent ? '#F4F4F8' : '#A1A1B5'}
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="Bricolage Grotesque, sans-serif"
                    >
                      {val} {currentConfig.unit}
                    </text>

                    {/* Direct role label above/below X-axis instead of legend */}
                    <text
                      x={p.x}
                      y={chartHeight - 22}
                      textAnchor="middle"
                      fill={isCurrent ? '#22D3EE' : '#A1A1B5'}
                      fontSize="12"
                      fontWeight={isCurrent ? '700' : '600'}
                    >
                      {isCurrent ? `Run #${attempt.attemptNumber} (Current)` : `Run #${attempt.attemptNumber}`}
                    </text>
                    {short && (
                      <text
                        x={p.x}
                        y={chartHeight - 6}
                        textAnchor="middle"
                        fill="#FB7185"
                        fontSize="11"
                        fontWeight="600"
                      >
                        short run, not comparable
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Attempt History List */}
      <div className="ds-card p-6 space-y-4">
        <h3 className="font-display text-[20px] font-bold text-[#F4F4F8]">
          All Attempts in this Session
        </h3>

        <div className="space-y-4">
          {sortedAttempts.map((attempt, index) => {
            const config = TALK_TYPE_CONFIGS[attempt.talkTypeId];
            const isCurrent = index === sortedAttempts.length - 1;
            const statusKey =
              attempt.overallScore < 50
                ? 'red'
                : attempt.overallScore <= 75
                ? 'amber'
                : 'green';
            const status = STATUS_TOKENS[statusKey];
            const StatusIcon =
              statusKey === 'green'
                ? CheckCircle2
                : statusKey === 'amber'
                ? AlertTriangle
                : AlertCircle;

            return (
              <div
                key={attempt.id}
                onClick={() => onSelectAttempt(attempt)}
                className="ds-subcard p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[#282836] hover:border-white/20 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`w-12 h-12 rounded-[16px] border flex items-center justify-center font-display font-bold text-[16px] ${
                      isCurrent
                        ? 'bg-gradient-to-br from-[#6366F1] to-[#A855F7] text-white border-white/20 shadow-sm shadow-indigo-500/20'
                        : 'bg-[#15151C] text-[#F4F4F8] border-white/[0.08]'
                    }`}
                  >
                    #{attempt.attemptNumber}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-[16px] font-bold text-[#F4F4F8]">
                        {config.name}
                      </span>
                      {isCurrent && (
                        <span className="text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#22D3EE]/15 border border-[#22D3EE]/30 text-[#22D3EE]">
                          Current run
                        </span>
                      )}
                      {attempt.participantId && (
                        <span className="text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-[#1E1E28] border border-white/[0.08] text-[#A1A1B5]">
                          ID: {attempt.participantId}
                        </span>
                      )}
                      {attempt.group && (
                        <span className="text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-[#6366F1]/15 border border-[#6366F1]/30 text-[#22D3EE]">
                          Group {attempt.group}
                        </span>
                      )}
                      {attempt.isDemo && (
                        <span className="text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FBBF24]/15 border border-[#FBBF24]/30 text-[#FBBF24]">
                          Demo
                        </span>
                      )}
                    </div>
                    <span className="text-[14px] text-[#A1A1B5] tabular-nums mt-1 flex flex-wrap items-center gap-2">
                      <span>Duration: {formatTime(attempt.metrics.duration.rawNumericValue)}</span>
                      <span>•</span>
                      <span>{attempt.metrics.pace.rawNumericValue} WPM</span>
                      <span>•</span>
                      <span>{attempt.fillersPerMinute}/min fillers</span>
                      {isShortRun(attempt) && (
                        <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#FB7185]/15 border border-[#FB7185]/30 text-[#FB7185]">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>short run, not comparable</span>
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[12px] font-bold ${status.badgeClass}`}>
                    <StatusIcon className="w-3.5 h-3.5" />
                    <span>{status.label}</span>
                  </span>
                  <div className="flex items-baseline gap-1 text-right">
                    <span className="font-display text-[32px] font-bold leading-none tabular-nums text-[#F4F4F8]">
                      {attempt.overallScore}
                    </span>
                    <span className="text-[14px] text-[#A1A1B5] font-medium">/ 100</span>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#A1A1B5]" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
