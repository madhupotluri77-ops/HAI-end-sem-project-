import React from 'react';
import { CoachingTip } from '../types/speech';
import { Target, Lightbulb, Sparkles, Footprints } from 'lucide-react';

interface TopThingsToFixProps {
  tips: CoachingTip[];
  onPracticeAgain?: () => void;
}

export const TopThingsToFix: React.FC<TopThingsToFixProps> = ({ tips, onPracticeAgain }) => {
  if (!tips || tips.length === 0) {
    return null;
  }

  // Display top 2 cards
  const displayTips = tips.slice(0, 2);

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <span>Fix These 2 Things Next Time</span>
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Clear, physical cues for your next run—like a cricket coach tweaking your stance.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {displayTips.map((tip, index) => {
          const priority = index === 0 ? '1' : '2';
          const priorityBadge =
            index === 0
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-200 dark:border-rose-900'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-900';

          return (
            <div
              key={tip.metricId || index}
              className="relative flex flex-col justify-between p-5 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow"
            >
              <div>
                {/* Priority Header */}
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-bold rounded-full border ${priorityBadge}`}
                  >
                    <span>Coach Cue #{priority}</span>
                  </span>
                  <span className="text-[11px] font-medium text-stone-400">
                    Highest impact
                  </span>
                </div>

                {/* Issue Title */}
                <h4 className="text-base font-extrabold text-stone-900 dark:text-stone-100 mb-2">
                  {tip.issue}
                </h4>

                {/* Practical Tip */}
                <div className="flex items-start gap-2.5 mb-4 text-stone-600 dark:text-stone-300 text-xs sm:text-sm leading-relaxed">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p>{tip.tip}</p>
                </div>
              </div>

              {/* Goal for next attempt */}
              <div className="pt-3 border-t border-stone-100 dark:border-stone-800/80 bg-stone-50/80 dark:bg-stone-800/40 -mx-5 -mb-5 p-4 rounded-b-3xl">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 mb-0.5">
                  <Target className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                  <span>Target for your next run</span>
                </div>
                <p className="text-sm font-bold text-indigo-700 dark:text-indigo-300">
                  {tip.goal}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
