import React from 'react';
import { PersonalizedFeedback, SpeechAttempt } from '../types/speech';
import { Sparkles, ThumbsUp, AlertCircle, Compass, Info } from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface PersonalizedFeedbackPanelProps {
  attempt: SpeechAttempt;
  feedback?: PersonalizedFeedback;
}

export const PersonalizedFeedbackPanel: React.FC<PersonalizedFeedbackPanelProps> = ({
  attempt,
  feedback,
}) => {
  // Always derive true strongest/weakest areas from actual computed metrics as factual baseline
  const sortedMetrics = [
    attempt.metrics.duration,
    attempt.metrics.pace,
    attempt.metrics.fillers,
    attempt.metrics.repetition,
    attempt.metrics.pauses,
    attempt.metrics.vocalVariation,
  ].sort((a, b) => b.score - a.score);

  const codeStrongest = sortedMetrics.slice(0, 2).map((m) => ({
    area: `${m.name} (${m.score}/100)`,
    detail: `${m.valueDisplay} — ${m.feedbackLabel}`,
  }));

  const codeWeakest = [...sortedMetrics]
    .reverse()
    .slice(0, 2)
    .map((m) => ({
      area: `${m.name} (${m.score}/100)`,
      detail: `${m.valueDisplay} — ${m.feedbackLabel}`,
    }));

  const isAiAvailable = Boolean(feedback && feedback.available && feedback.suggestions.length > 0);
  const strongestAreas =
    isAiAvailable && feedback!.strongestAreas.length > 0 ? feedback!.strongestAreas : codeStrongest;
  const weakestAreas =
    isAiAvailable && feedback!.weakestAreas.length > 0 ? feedback!.weakestAreas : codeWeakest;

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100">
                Personalized AI Feedback
              </h3>
              <ProvenanceLabel
                type="ai"
                detail="Written by AI: Summarized by Gemini from your computed metrics and transcript."
              />
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Tailored analysis of your strongest areas, weakest areas, and 3 specific next-step actions
            </p>
          </div>
        </div>

        <span
          className={`text-[11px] font-bold px-3 py-1 rounded-full border ${
            isAiAvailable
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
              : 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:border-stone-700'
          }`}
        >
          {isAiAvailable ? 'Tailored to Run #' + attempt.attemptNumber : 'AI Suggestions Unavailable'}
        </span>
      </div>

      {/* Strongest vs Weakest Areas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/60 space-y-3">
          <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <ThumbsUp className="w-4 h-4" />
              <h4 className="text-xs font-bold uppercase tracking-wider">Strongest Areas</h4>
            </div>
            <ProvenanceLabel type={isAiAvailable && feedback!.strongestAreas.length > 0 ? 'ai' : 'code'} align="right" />
          </div>
          <div className="space-y-2.5">
            {strongestAreas.map((item, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-white/80 dark:bg-stone-900/70 border border-emerald-100 dark:border-emerald-900/40"
              >
                <p className="text-xs font-extrabold text-stone-900 dark:text-stone-100">
                  {item.area}
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-900/60 space-y-3">
          <div className="flex items-center justify-between gap-2 text-rose-700 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              <h4 className="text-xs font-bold uppercase tracking-wider">Weakest Areas</h4>
            </div>
            <ProvenanceLabel type={isAiAvailable && feedback!.weakestAreas.length > 0 ? 'ai' : 'code'} align="right" />
          </div>
          <div className="space-y-2.5">
            {weakestAreas.map((item, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-white/80 dark:bg-stone-900/70 border border-rose-100 dark:border-rose-900/40"
              >
                <p className="text-xs font-extrabold text-stone-900 dark:text-stone-100">
                  {item.area}
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3 Specific Improvement Suggestions */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          <Compass className="w-4 h-4 text-indigo-500" />
          <span>3 Specific Improvement Suggestions</span>
          <ProvenanceLabel
            type={isAiAvailable ? 'ai' : 'code'}
            detail="Written by AI: 3 next-step practice suggestions generated by Gemini strictly grounded in your computed metrics."
          />
        </div>

        {isAiAvailable ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {feedback!.suggestions.slice(0, 3).map((sug, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-stone-50/80 dark:bg-stone-800/40 border border-stone-200/80 dark:border-stone-800 flex flex-col justify-between space-y-3 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <h5 className="text-xs font-extrabold text-stone-900 dark:text-stone-100 leading-snug">
                      {sug.title}
                    </h5>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                    {sug.action}
                  </p>
                </div>

                <div className="pt-2 border-t border-stone-200/60 dark:border-stone-700/60 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                  Impact: {sug.impact}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200/70 dark:border-stone-800 flex items-start gap-2.5 text-xs text-stone-600 dark:text-stone-400">
            <Info className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
            <p>
              {feedback?.unavailableReason ||
                'Transcript-personalized AI suggestions are not yet available for this recording. Quantitative strongest and weakest areas above are computed directly from your audio and transcript metrics.'}
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
