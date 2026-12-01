import React, { useState } from 'react';
import { ClarityAnalysis, UnclearWordItem } from '../types/speech';
import { Volume2, CheckCircle2, AlertTriangle, Info, Sparkles } from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface ClarityPanelProps {
  clarity?: ClarityAnalysis;
  onHighlightWord?: (word: string) => void;
}

export const ClarityPanel: React.FC<ClarityPanelProps> = ({
  clarity,
  onHighlightWord,
}) => {
  const [selectedWord, setSelectedWord] = useState<UnclearWordItem | null>(null);

  if (!clarity || !clarity.available) {
    return (
      <section className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Speech Clarity &amp; Pronunciation
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Pronunciation intelligibility, unclear word detection, and articulation tips
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border border-stone-200 dark:border-stone-700">
            Analysis Not Available
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200/70 dark:border-stone-800 flex items-start gap-2.5 text-xs text-stone-600 dark:text-stone-400">
          <Info className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
          <p>
            {clarity?.unavailableReason ||
              'Speech clarity and pronunciation analysis is not yet available for this recording. Record or upload audio with the Gemini analysis service active to evaluate intelligibility.'}
          </p>
        </div>
      </section>
    );
  }

  const score = clarity.score ?? 0;
  const statusBadge =
    score >= 80
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
      : score >= 60
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300 border-amber-300 dark:border-amber-800'
        : 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300 border-rose-300 dark:border-rose-800';

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm hover:shadow-md transition-shadow space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Volume2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100">
                Speech Clarity &amp; Pronunciation
              </h3>
              <ProvenanceLabel
                type="ai"
                detail="Written by AI: Speech clarity score, intelligibility summary, unclear words, and articulation suggestions evaluated by Gemini from your audio."
              />
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Audio intelligibility and articulation notes (Note: accent and pronunciation are never scored in your presentation score)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {typeof clarity.score === 'number' && (
            <span className="text-sm font-extrabold font-mono text-stone-900 dark:text-stone-100">
              {clarity.score}/100
            </span>
          )}
          <span className={`text-xs font-bold px-3 py-1 rounded-full border ${statusBadge}`}>
            {clarity.intelligibilityLabel || 'Evaluated'}
          </span>
        </div>
      </div>

      {clarity.summary && (
        <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
          {clarity.summary}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Potentially Unclear Words */}
        <div className="p-4 rounded-2xl bg-stone-50/80 dark:bg-stone-800/40 border border-stone-200/70 dark:border-stone-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Potentially Unclear Words ({clarity.unclearWords.length})
              </h4>
              <ProvenanceLabel type="ai" />
            </div>
            {clarity.unclearWords.length > 0 && (
              <span className="text-[11px] text-stone-400">Click word for tip</span>
            )}
          </div>

          {clarity.unclearWords.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium py-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>All words were articulated clearly with no mumbled or slurred terms detected.</span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {clarity.unclearWords.map((item, idx) => {
                  const isActive = selectedWord?.word === item.word;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        const next = isActive ? null : item;
                        setSelectedWord(next);
                        if (next && onHighlightWord) {
                          onHighlightWord(next.word);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                          : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      <AlertTriangle className="w-3 h-3" />
                      <span>"{item.word}"</span>
                    </button>
                  );
                })}
              </div>

              {selectedWord && (
                <div className="p-3 rounded-xl bg-white dark:bg-stone-900 border border-amber-200 dark:border-amber-800/80 text-xs space-y-1">
                  <p className="font-bold text-stone-900 dark:text-stone-100">
                    "{selectedWord.word}" — {selectedWord.reason}
                  </p>
                  <p className="text-stone-600 dark:text-stone-300">
                    <strong className="text-indigo-600 dark:text-indigo-400">Tip:</strong>{' '}
                    {selectedWord.suggestion}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pronunciation & Articulation Suggestions */}
        <div className="p-4 rounded-2xl bg-stone-50/80 dark:bg-stone-800/40 border border-stone-200/70 dark:border-stone-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              <span>Clarity &amp; Articulation Suggestions</span>
            </h4>
            <ProvenanceLabel type="ai" align="right" />
          </div>

          {clarity.suggestions.length > 0 ? (
            <ul className="space-y-2 text-xs text-stone-700 dark:text-stone-300">
              {clarity.suggestions.map((tip, idx) => (
                <li key={idx} className="flex items-start gap-2 leading-relaxed">
                  <span className="w-4 h-4 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Continue maintaining crisp consonant endings and steady breath support.
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
