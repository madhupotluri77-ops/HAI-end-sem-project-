import React from 'react';
import { MetricEvaluation } from '../types/speech';
import { DataQualityLevel } from '../utils/scoreCalculator';
import { ProvenanceLabel } from './ProvenanceLabel';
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
} from 'lucide-react';

interface MetricCardProps {
  metric: MetricEvaluation;
  showDetails?: boolean;
  onInspect?: () => void;
  inspectLabel?: string;
  dataQuality?: DataQualityLevel;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  metric,
  showDetails = false,
  onInspect,
  inspectLabel,
  dataQuality = 'High',
}) => {
  const isSoftened = dataQuality !== 'High';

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

  const effectiveStatus = isSoftened && metric.status === 'red' ? 'amber' : metric.status;

  const statusStyles = {
    green: {
      border: 'border-emerald-200 dark:border-emerald-900/60 hover:border-emerald-300 dark:hover:border-emerald-800',
      bg: 'bg-emerald-50/40 dark:bg-emerald-950/20',
      badge:
        'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
      iconText: 'text-emerald-600 dark:text-emerald-400',
      statusIcon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
      label: 'On Target',
    },
    amber: {
      border: 'border-amber-200 dark:border-amber-900/60 hover:border-amber-300 dark:hover:border-amber-800',
      bg: 'bg-amber-50/40 dark:bg-amber-950/20',
      badge:
        'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300 border-amber-300 dark:border-amber-800',
      iconText: 'text-amber-600 dark:text-amber-400',
      statusIcon: <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
      label: isSoftened
        ? metric.status === 'red'
          ? 'Early Signal'
          : 'Preliminary'
        : 'Needs Adjustment',
    },
    red: {
      border: 'border-rose-200 dark:border-rose-900/60 hover:border-rose-300 dark:hover:border-rose-800',
      bg: 'bg-rose-50/40 dark:bg-rose-950/20',
      badge:
        'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300 border-rose-300 dark:border-rose-800',
      iconText: 'text-rose-600 dark:text-rose-400',
      statusIcon: <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />,
      label: 'Needs Attention',
    },
  }[effectiveStatus];

  const displayedFeedback =
    isSoftened && metric.status !== 'green'
      ? `Preliminary read (short sample): ${metric.feedbackLabel}`
      : metric.feedbackLabel;

  return (
    <div
      className={`relative rounded-2xl p-4 md:p-5 border bg-white dark:bg-stone-900 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between h-full ${statusStyles.border} ${statusStyles.bg}`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`p-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 shrink-0 ${statusStyles.iconText}`}
            >
              {getIcon()}
            </div>
            <h4 className="text-sm font-bold text-stone-800 dark:text-stone-200 truncate">
              {metric.name}
            </h4>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border shrink-0 ${statusStyles.badge}`}
          >
            {statusStyles.statusIcon}
            <span>{statusStyles.label}</span>
          </span>
        </div>

        {/* Main value & target display */}
        <div className="mt-1">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <span className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
              {metric.valueDisplay}
            </span>
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Target:{' '}
              <strong className="font-semibold text-stone-700 dark:text-stone-300">
                {metric.targetDisplay}
              </strong>
            </span>
          </div>

          <p className="mt-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 leading-snug">
            {displayedFeedback}
          </p>
        </div>

        {/* Compact Sub-Metrics Breakdown */}
        {metric.subMetrics && metric.subMetrics.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {metric.subMetrics.map((sub, idx) => (
              <div
                key={idx}
                className="px-2 py-1 rounded-lg bg-white/80 dark:bg-stone-800/70 border border-stone-200/70 dark:border-stone-700/70 text-[11px] flex items-center gap-1"
              >
                <span className="text-stone-500 dark:text-stone-400">{sub.label}:</span>
                <span className="font-bold text-stone-800 dark:text-stone-200">{sub.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Detailed explanation (revealed when 'See details' is toggled) */}
        {showDetails && (
          <div className="mt-3 pt-3 border-t border-stone-200/60 dark:border-stone-800/80 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            {metric.details}
          </div>
        )}
      </div>

      <div className="mt-3 pt-2.5 border-t border-stone-200/40 dark:border-stone-800/50 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <ProvenanceLabel
            type="code"
            detail={`Computed in code: ${metric.name} (${metric.score}/100) is measured directly from your audio and verbatim transcript against target ${metric.targetDisplay}.`}
          />
          <span className="text-[11px] font-mono font-bold text-stone-500 dark:text-stone-400">
            {metric.score}/100
          </span>
        </div>

        {onInspect && (
          <button
            type="button"
            onClick={onInspect}
            className="w-full py-1.5 px-3 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 text-stone-700 dark:text-stone-300 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>{inspectLabel || 'Inspect repeated words'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
