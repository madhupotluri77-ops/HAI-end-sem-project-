import React from 'react';

interface ScoreRingProps {
  score: number; // 0 - 100
  size?: number;
  strokeWidth?: number;
  label?: string;
  subtitle?: string;
}

export const ScoreRing: React.FC<ScoreRingProps> = ({
  score,
  size = 140,
  strokeWidth = 10,
  label = 'Overall Score',
  subtitle,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedScore = Math.max(0, Math.min(100, score));
  const offset = circumference - (clampedScore / 100) * circumference;

  // Determine color theme based on score
  let strokeColor = '#10b981'; // green-500
  let textColor = 'text-emerald-600 dark:text-emerald-400';
  let badgeBg = 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
  let statusText = 'Excellent';

  if (clampedScore < 60) {
    strokeColor = '#f43f5e'; // rose-500
    textColor = 'text-rose-600 dark:text-rose-400';
    badgeBg = 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    statusText = 'Needs Work';
  } else if (clampedScore < 80) {
    strokeColor = '#f59e0b'; // amber-500
    textColor = 'text-amber-600 dark:text-amber-400';
    badgeBg = 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    statusText = 'Getting There';
  }

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg className="transform -rotate-90" width={size} height={size}>
          {/* Background circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-stone-200 dark:text-stone-800 transition-colors"
            fill="transparent"
          />
          {/* Progress circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="transition-all duration-1000 ease-out"
            fill="transparent"
          />
        </svg>

        {/* Center content */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className={`text-3xl font-extrabold tracking-tight ${textColor}`}>
            {clampedScore}
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mt-0.5">
            / 100
          </span>
        </div>
      </div>

      <div className="mt-3 text-center">
        <span
          className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full border ${badgeBg}`}
        >
          {statusText}
        </span>
        {label && (
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-1">
            {subtitle || label}
          </p>
        )}
      </div>
    </div>
  );
};
