import React from 'react';
import { SpeechAttempt } from '../types/speech';
import { computeFillerProfile } from '../utils/textAnalysis';
import { MessageSquareX, TrendingUp, TrendingDown, Minus, Sparkles } from 'lucide-react';

interface FillerProfileCardProps {
  attempts: SpeechAttempt[];
  currentAttempt: SpeechAttempt;
  previousAttempt?: SpeechAttempt | null;
}

export const FillerProfileCard: React.FC<FillerProfileCardProps> = ({
  attempts,
  currentAttempt,
  previousAttempt,
}) => {
  const totalRuns = attempts.some((a) => a.id === currentAttempt.id)
    ? attempts.length
    : attempts.length + 1;

  const topFillers = computeFillerProfile(attempts, currentAttempt, previousAttempt);

  return (
    <div className="ds-card p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#FFF4E0] border border-[#14141A] text-[#14141A] inline-flex items-center justify-center shrink-0">
            <MessageSquareX className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#14141A]">
              Your filler profile
            </h3>
            <p className="text-[14px] text-[#4A463F]">
              Top 3 filler words across {totalRuns} {totalRuns === 1 ? 'run' : 'runs'} (computed in code).
            </p>
          </div>
        </div>
      </div>

      {topFillers.length === 0 ? (
        <div className="p-4 rounded-[16px] bg-[#E7F6EF] border border-[#1F9D6B] flex items-center gap-2.5 text-[14px] font-medium text-[#125E40]">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>No filler words detected across your runs yet—keep up the crisp delivery.</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {topFillers.map((entry, idx) => {
            const badgeClass =
              entry.trend === 'rising'
                ? 'bg-[#FDECEC] text-[#9B1C20] border-[#E5484D]'
                : entry.trend === 'falling'
                ? 'bg-[#E7F6EF] text-[#125E40] border-[#1F9D6B]'
                : 'bg-[#FFFFFF] text-[#14141A] border-[#14141A]';

            const TrendIcon =
              entry.trend === 'rising'
                ? TrendingUp
                : entry.trend === 'falling'
                ? TrendingDown
                : Minus;

            return (
              <div
                key={entry.word}
                className="ds-subcard p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[12px] font-bold uppercase tracking-wider text-[#4A463F]">
                      #{idx + 1} All-time
                    </span>
                    <p className="font-display text-[22px] font-bold text-[#14141A] mt-1 truncate">
                      "{entry.word}"
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-display text-[32px] font-bold leading-none tracking-tight text-[#FF6B5B] tabular-nums">
                      {entry.currentRatePerMinute.toFixed(1)}/min
                    </span>
                    <span className="block text-[12px] font-medium text-[#4A463F] mt-1">
                      current ({entry.totalRatePerMinute.toFixed(1)}/min avg)
                    </span>
                  </div>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12px] font-bold ${badgeClass}`}
                >
                  <TrendIcon className="w-4 h-4 shrink-0" />
                  <span>{entry.trendNote}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
