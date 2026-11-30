import React, { useState } from 'react';
import { HelpCircle, Sparkles, ArrowRight } from 'lucide-react';
import { SpeechAttempt } from '../types/speech';

interface PreVerdictCheckModalProps {
  attempt: SpeechAttempt;
  isOpen: boolean;
  onComplete: (data: {
    intentionalMetricId?: string | null;
    predictedFillers: number;
  }) => void;
}

export const PreVerdictCheckModal: React.FC<PreVerdictCheckModalProps> = ({
  attempt,
  isOpen,
  onComplete,
}) => {
  const isPaceSlow = attempt.metrics.pace.rawNumericValue < 110;
  const longestPause = attempt.longestPauseSeconds;
  const hasLongPause = longestPause > 3.0;
  const needsIntentionalCheck = isPaceSlow || hasLongPause;

  const [intentionalAnswer, setIntentionalAnswer] = useState<'yes' | 'no' | null>(null);
  const [predictedFillers, setPredictedFillers] = useState<number>(0);

  if (!isOpen) return null;

  const metricToExclude = isPaceSlow ? 'pace' : hasLongPause ? 'pauses' : null;

  const handleFinish = () => {
    onComplete({
      intentionalMetricId: intentionalAnswer === 'yes' ? metricToExclude : null,
      predictedFillers: Math.max(0, predictedFillers),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-2xl space-y-6">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Before We Reveal Your Verdicts...
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              A quick check to tailor this run&apos;s coaching.
            </p>
          </div>
        </div>

        {/* Coach Asks First */}
        {needsIntentionalCheck && (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 space-y-3">
            <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200 font-bold text-xs">
              <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {isPaceSlow
                  ? `Your speaking pace was ${attempt.metrics.pace.rawNumericValue} WPM (slower than standard). Was that on purpose?`
                  : `You held a pause of ${longestPause}s. Was that on purpose (e.g. for dramatic impact)?`}
              </span>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIntentionalAnswer('yes')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  intentionalAnswer === 'yes'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-amber-300 dark:border-amber-800'
                }`}
              >
                Yes, intentional
              </button>
              <button
                type="button"
                onClick={() => setIntentionalAnswer('no')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  intentionalAnswer === 'no'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-amber-300 dark:border-amber-800'
                }`}
              >
                No, coach me on it
              </button>
            </div>
            {intentionalAnswer === 'yes' && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Got it! We won&apos;t penalize this or flag it in your top fixes for this run.
              </p>
            )}
          </div>
        )}

        {/* Predict then Reveal */}
        <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 space-y-2.5">
          <label
            htmlFor="filler-prediction-input"
            className="block text-xs font-bold text-stone-800 dark:text-stone-200"
          >
            Predict your fillers: How many &quot;um&quot;, &quot;uh&quot;, or &quot;like&quot; fillers do you guess you used?
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPredictedFillers((prev) => Math.max(0, prev - 1))}
              className="w-9 h-9 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 font-bold text-stone-800 dark:text-stone-100 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              -
            </button>
            <input
              id="filler-prediction-input"
              type="number"
              min={0}
              max={100}
              value={predictedFillers}
              onChange={(e) => setPredictedFillers(Math.max(0, parseInt(e.target.value) || 0))}
              className="w-20 text-center font-mono font-extrabold text-base bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-xl py-1.5 text-stone-900 dark:text-stone-100"
            />
            <button
              type="button"
              onClick={() => setPredictedFillers((prev) => prev + 1)}
              className="w-9 h-9 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 font-bold text-stone-800 dark:text-stone-100 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              +
            </button>
            <span className="text-xs text-stone-500">estimated fillers</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleFinish}
          className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md transition-all active:scale-98 cursor-pointer flex items-center justify-center gap-2"
        >
          <span>Reveal My Dashboard &amp; Results</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
