import React, { useState } from 'react';
import { Cpu, Sparkles, X } from 'lucide-react';

interface ProvenanceLabelProps {
  type: 'code' | 'ai';
  detail?: string;
  className?: string;
}

export const ProvenanceLabel: React.FC<ProvenanceLabelProps> = ({
  type,
  detail,
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  const defaultExplanation =
    type === 'code'
      ? 'Computed in code: Mathematically calculated directly from audio waveforms, pause intervals, and verbatim word timestamps.'
      : 'Written by AI: Tailored by Gemini based strictly on the metrics and transcript computed from your recording.';

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide transition-all cursor-pointer ${
          type === 'code'
            ? 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700'
            : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-800'
        }`}
        title="Tap to see how this was generated"
      >
        {type === 'code' ? (
          <Cpu className="w-2.5 h-2.5 shrink-0 text-stone-500" />
        ) : (
          <Sparkles className="w-2.5 h-2.5 shrink-0 text-indigo-500" />
        )}
        <span>{type === 'code' ? 'Computed in code' : 'Written by AI'}</span>
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute z-50 bottom-full left-0 mb-1.5 w-64 p-3 rounded-2xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs shadow-xl border border-stone-700 dark:border-stone-300 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-start justify-between gap-1 mb-1">
            <span className="font-bold text-[11px] uppercase tracking-wider text-stone-300 dark:text-stone-600">
              {type === 'code' ? 'Deterministic Metric' : 'AI-Assisted Feedback'}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-0.5 rounded hover:bg-white/20 dark:hover:bg-black/10 text-stone-400 dark:text-stone-600"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <p className="leading-relaxed text-[11px]">{detail || defaultExplanation}</p>
        </div>
      )}
    </div>
  );
};
