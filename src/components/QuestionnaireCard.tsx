import React, { useState, useEffect } from 'react';
import { QuestionnaireAnswers } from '../types/speech';
import { CheckCircle2, ClipboardCheck } from 'lucide-react';

interface QuestionnaireCardProps {
  attemptId: string;
  attemptNumber: number;
  initialAnswers?: QuestionnaireAnswers;
  onSaveAnswers: (attemptId: string, answers: QuestionnaireAnswers) => void;
}

const QUESTIONS: {
  key: 'feedbackClear' | 'feedbackUseful' | 'feelMoreConfident';
  label: string;
}[] = [
  { key: 'feedbackClear', label: 'The feedback was clear' },
  { key: 'feedbackUseful', label: 'The feedback was useful' },
  { key: 'feelMoreConfident', label: 'I feel more confident now' },
];

export const QuestionnaireCard: React.FC<QuestionnaireCardProps> = ({
  attemptId,
  attemptNumber,
  initialAnswers,
  onSaveAnswers,
}) => {
  const [answers, setAnswers] = useState<QuestionnaireAnswers>(() => ({
    feedbackClear: initialAnswers?.feedbackClear ?? null,
    feedbackUseful: initialAnswers?.feedbackUseful ?? null,
    feelMoreConfident: initialAnswers?.feelMoreConfident ?? null,
    submittedAt: initialAnswers?.submittedAt,
  }));
  const [justSaved, setJustSaved] = useState(false);

  // Sync local state when switching between attempts
  useEffect(() => {
    setAnswers({
      feedbackClear: initialAnswers?.feedbackClear ?? null,
      feedbackUseful: initialAnswers?.feedbackUseful ?? null,
      feelMoreConfident: initialAnswers?.feelMoreConfident ?? null,
      submittedAt: initialAnswers?.submittedAt,
    });
    setJustSaved(false);
  }, [attemptId, initialAnswers]);

  const handleSelect = (
    key: 'feedbackClear' | 'feedbackUseful' | 'feelMoreConfident',
    value: number
  ) => {
    const nextAnswers: QuestionnaireAnswers = {
      ...answers,
      [key]: value,
      submittedAt: Date.now(),
    };
    setAnswers(nextAnswers);
    setJustSaved(true);
    onSaveAnswers(attemptId, nextAnswers);
  };

  const handleExplicitSave = () => {
    const nextAnswers: QuestionnaireAnswers = {
      ...answers,
      submittedAt: Date.now(),
    };
    setAnswers(nextAnswers);
    setJustSaved(true);
    onSaveAnswers(attemptId, nextAnswers);
  };

  const allAnswered =
    answers.feedbackClear !== null &&
    answers.feedbackUseful !== null &&
    answers.feelMoreConfident !== null;

  return (
    <section
      aria-labelledby="post-dashboard-questionnaire-heading"
      className="bg-white dark:bg-stone-900 rounded-3xl p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-sm space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h3
              id="post-dashboard-questionnaire-heading"
              className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-100"
            >
              Quick Feedback Check-in (Attempt #{attemptNumber})
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Rate each statement from <strong>1</strong> (Strongly disagree) to{' '}
              <strong>5</strong> (Strongly agree). Saved automatically to this attempt and CSV export.
            </p>
          </div>
        </div>

        {(allAnswered || justSaved) && (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Saved to attempt &amp; CSV</span>
          </span>
        )}
      </div>

      <div className="space-y-4">
        {QUESTIONS.map((q, qIdx) => {
          const currentVal = answers[q.key];

          return (
            <div
              key={q.key}
              className="p-4 rounded-2xl bg-stone-50/80 dark:bg-stone-950/50 border border-stone-200/70 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500 block">
                  Question {qIdx + 1} of 3
                </span>
                <p className="text-sm font-bold text-stone-900 dark:text-stone-100 mt-0.5">
                  {q.label}
                </p>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
                <div
                  role="radiogroup"
                  aria-label={q.label}
                  className="flex items-center gap-2"
                >
                  {[1, 2, 3, 4, 5].map((rating) => {
                    const isSelected = currentVal === rating;
                    return (
                      <button
                        key={rating}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelect(q.key, rating)}
                        className={`w-10 h-10 rounded-xl font-extrabold text-sm transition-all cursor-pointer border ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm scale-105'
                            : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400'
                        }`}
                      >
                        {rating}
                      </button>
                    );
                  })}
                </div>
                <div className="w-full flex items-center justify-between text-[10px] font-medium text-stone-400 dark:text-stone-500 px-0.5">
                  <span>1 Strongly disagree</span>
                  <span>5 Strongly agree</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs text-stone-500 dark:text-stone-400">
          {allAnswered
            ? 'All 3 responses saved in this attempt row.'
            : 'Select 1–5 for each statement above.'}
        </span>

        <button
          type="button"
          onClick={handleExplicitSave}
          disabled={!allAnswered}
          className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
        >
          {justSaved && allAnswered ? 'Responses saved' : 'Save responses'}
        </button>
      </div>
    </section>
  );
};
