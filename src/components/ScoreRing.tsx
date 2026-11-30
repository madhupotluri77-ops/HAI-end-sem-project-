import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, AlertCircle } from 'lucide-react';
import { STATUS_TOKENS } from '../theme/designSystem';

interface ScoreRingProps {
  score: number; // 0 - 100
  size?: number;
  strokeWidth?: number;
  label?: string;
  subtitle?: string;
}

const ANIMATION_DURATION_MS = 1100;

export const ScoreRing: React.FC<ScoreRingProps> = ({
  score,
  size = 156,
  strokeWidth = 11,
  label = 'Overall Score',
  subtitle,
}) => {
  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const [animatedScore, setAnimatedScore] = useState<number>(0);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || clampedScore === 0) {
      setAnimatedScore(clampedScore);
      return;
    }

    setAnimatedScore(0);
    let animationFrameId = 0;
    let startTime: number | null = null;

    const tick = (timestamp: number) => {
      if (startTime === null) {
        startTime = timestamp;
      }
      const elapsed = timestamp - startTime;
      const linearProgress = Math.min(1, elapsed / ANIMATION_DURATION_MS);
      const easedProgress = 1 - Math.pow(1 - linearProgress, 3);

      setAnimatedScore(clampedScore * easedProgress);

      if (linearProgress < 1) {
        animationFrameId = window.requestAnimationFrame(tick);
      } else {
        setAnimatedScore(clampedScore);
      }
    };

    animationFrameId = window.requestAnimationFrame(tick);

    return () => {
      if (animationFrameId) {
        window.cancelAnimationFrame(animationFrameId);
      }
    };
  }, [clampedScore]);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (animatedScore / 100) * circumference;
  const displayedNumber = Math.round(animatedScore);

  const statusKey =
    clampedScore < 50 ? 'red' : clampedScore <= 75 ? 'amber' : 'green';
  const statusToken = STATUS_TOKENS[statusKey];
  const StatusIcon =
    statusKey === 'green'
      ? CheckCircle2
      : statusKey === 'amber'
      ? AlertTriangle
      : AlertCircle;
  const statusText =
    statusKey === 'green'
      ? 'Excellent'
      : statusKey === 'amber'
      ? 'Getting There'
      : 'Needs Work';

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg className="relative transform -rotate-90" width={size} height={size}>
          {/* Background track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#E8DEC8"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {/* Solid status arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={statusToken.color}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            fill="transparent"
          />
        </svg>

        {/* Center content with large Bricolage Grotesque bold number */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-[32px] font-bold leading-none tracking-tight tabular-nums text-[#14141A]">
            {displayedNumber}
          </span>
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#4A463F] mt-1">
            / 100
          </span>
        </div>
      </div>

      <div className="mt-3 text-center">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-bold rounded-full border ${statusToken.badgeClass}`}
        >
          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{statusText}</span>
        </span>
        {label && (
          <p className="text-[14px] font-medium text-[#4A463F] mt-1">
            {subtitle || label}
          </p>
        )}
      </div>
    </div>
  );
};
