import React, { useEffect, useState } from 'react';
import { MetricEvaluation, PersonalBestInfo } from '../types/speech';
import { MetricRangeBarConfig } from '../utils/scoreCalculator';
import { STATUS_TOKENS } from '../theme/designSystem';
import {
  Clock,
  Gauge,
  MessageSquareX,
  Repeat,
  PauseCircle,
  Activity,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Trophy,
} from 'lucide-react';

interface MetricCardProps {
  metric: MetricEvaluation;
  showDetails?: boolean;
  onInspect?: () => void;
  inspectLabel?: string;
  personalBest?: PersonalBestInfo;
  rangeBar?: MetricRangeBarConfig;
  animationKey?: string;
}

const splitMetricDisplay = (valueDisplay: string): { primary: string; unit: string } => {
  const trimmed = valueDisplay.trim();
  const match = trimmed.match(/^([0-9]+(?::[0-9]+)?(?:\.[0-9]+)?)\s*(.*)$/);
  if (!match) {
    return { primary: trimmed, unit: '' };
  }
  return {
    primary: match[1],
    unit: match[2].trim(),
  };
};

export const MetricCard: React.FC<MetricCardProps> = ({
  metric,
  showDetails = false,
  onInspect,
  inspectLabel,
  personalBest,
  rangeBar,
  animationKey,
}) => {
  const [dotAnimated, setDotAnimated] = useState(false);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setDotAnimated(true);
      return;
    }

    setDotAnimated(false);
    const frameId = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setDotAnimated(true);
      });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [animationKey, rangeBar?.dotPercent]);

  const getIcon = () => {
    switch (metric.id) {
      case 'duration':
        return <Clock className="w-4 h-4" />;
      case 'pace':
        return <Gauge className="w-4 h-4" />;
      case 'fillers':
        return <MessageSquareX className="w-4 h-4" />;
      case 'repetition':
        return <Repeat className="w-4 h-4" />;
      case 'pauses':
        return <PauseCircle className="w-4 h-4" />;
      case 'vocal_variation':
        return <Activity className="w-4 h-4" />;
      default:
        return <Activity className="w-4 h-4" />;
    }
  };

  const token = STATUS_TOKENS[metric.status];
  const StatusIcon =
    metric.status === 'green'
      ? CheckCircle2
      : metric.status === 'amber'
      ? AlertTriangle
      : AlertCircle;

  const { primary, unit } = splitMetricDisplay(metric.valueDisplay);
  const isNumericPrimary = /^[0-9]/.test(primary);

  const dotColor =
    rangeBar && !rangeBar.inTarget && metric.status === 'green'
      ? STATUS_TOKENS.amber.color
      : token.color;

  return (
    <div className="ds-card p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`w-9 h-9 rounded-[12px] shrink-0 border flex items-center justify-center ${token.badgeClass}`}>
              {getIcon()}
            </div>
            <h4 className="font-display text-[16px] font-bold text-[#14141A] truncate">
              {metric.name}
            </h4>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-3 py-1 text-[12px] font-bold rounded-full border shrink-0 ${token.badgeClass}`}
          >
            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{isNumericPrimary ? token.label : 'Insufficient data'}</span>
          </span>
        </div>

        {/* Hero metric number above range bar */}
        <div className="mt-2">
          {isNumericPrimary ? (
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-display text-[32px] font-bold leading-none tracking-tight tabular-nums text-[#14141A]">
                {primary}
              </span>
              {unit && (
                <span className="text-[14px] font-medium text-[#4A463F] whitespace-nowrap">
                  {unit}
                </span>
              )}
            </div>
          ) : (
            <p className="font-display text-[20px] font-bold leading-snug text-[#14141A]">
              {metric.valueDisplay}
            </p>
          )}

          {/* Horizontal Range Bar: green target zone + solid marker dot */}
          {rangeBar && isNumericPrimary && (
            <div className="mt-4 space-y-2">
              <div
                className="relative h-3 w-full rounded-full bg-[#E8DEC8] border border-[#14141A]"
                aria-label={`${metric.name} target range indicator`}
              >
                {/* Green target zone */}
                <div
                  style={{
                    left: `${rangeBar.targetStartPercent}%`,
                    width: `${rangeBar.targetWidthPercent}%`,
                  }}
                  className="absolute top-0 bottom-0 rounded-full bg-[#1F9D6B]/35 border border-[#1F9D6B]"
                />

                {/* Marker dot */}
                <div
                  style={{
                    left: `${dotAnimated ? rangeBar.dotPercent : 0}%`,
                    backgroundColor: dotColor,
                  }}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full border-2 border-[#14141A] transition-[left] duration-700 ease-out"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[14px] text-[#4A463F]">
                <span>
                  Target: <strong className="font-bold text-[#14141A]">{metric.targetDisplay}</strong>
                </span>
              </div>
            </div>
          )}

          {!rangeBar && (
            <p className="mt-2 text-[14px] font-medium text-[#4A463F]">
              Target: <strong className="font-bold text-[#14141A]">{metric.targetDisplay}</strong>
            </p>
          )}

          <p className="mt-2 text-[14px] font-medium text-[#14141A]">
            {metric.feedbackLabel}
          </p>

          {personalBest && (
            <div className="mt-4 pt-3 border-t border-[#14141A] flex flex-wrap items-center justify-between gap-2 text-[14px]">
              <span className="text-[#4A463F] font-medium">
                Personal best:{' '}
                <strong className="font-bold text-[#14141A] tabular-nums">
                  {personalBest.valueDisplay}
                </strong>
              </span>
              {personalBest.beatsIt && (
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-bold text-[12px] ${STATUS_TOKENS.green.badgeClass}`}>
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Beats personal best</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Detailed explanation (revealed when 'See details' is toggled) */}
        {showDetails && (
          <div className="mt-4 pt-3 border-t border-[#14141A] text-[14px] text-[#4A463F] leading-relaxed">
            {metric.details}
          </div>
        )}
      </div>

      {onInspect && (
        <div className="mt-4 pt-4 border-t border-[#14141A]">
          <button
            type="button"
            onClick={onInspect}
            className="ds-btn-secondary w-full text-[14px] gap-2"
          >
            <span>{inspectLabel || 'Inspect words'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
