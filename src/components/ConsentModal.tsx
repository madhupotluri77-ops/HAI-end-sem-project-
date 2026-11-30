import React, { useState } from 'react';
import { ShieldCheck, Check, X } from 'lucide-react';

interface ConsentModalProps {
  isOpen: boolean;
  participantId: string;
  onAgree: () => void;
  onCancel: () => void;
}

export const ConsentModal: React.FC<ConsentModalProps> = ({
  isOpen,
  participantId,
  onAgree,
  onCancel,
}) => {
  const [agreed, setAgreed] = useState(false);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-2xl relative space-y-5">
        <button
          type="button"
          onClick={onCancel}
          className="absolute top-5 right-5 p-2 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Participant Consent &amp; Privacy
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Welcome, <strong className="text-stone-800 dark:text-stone-200">{participantId || 'Student'}</strong>. Please review before your first recording.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/80 dark:border-stone-700/80 text-xs text-stone-600 dark:text-stone-300 space-y-2.5 leading-relaxed">
          <p>
            • <strong>What is recorded:</strong> Your spoken rehearsal audio is captured to measure pauses, speech pace, and vocal dynamics.
          </p>
          <p>
            • <strong>Gemini Transcription:</strong> Audio is securely processed by Google Gemini to generate a verbatim transcript and clarity check.
          </p>
          <p>
            • <strong>Browser &amp; Session Storage:</strong> Your rehearsal recordings, transcripts, and evaluation scores remain in your browser session and your private student record.
          </p>
          <p>
            • <strong>Voluntary Participation:</strong> Practice is voluntary. You can delete your recordings and speech data at any time via the Privacy &amp; Data panel.
          </p>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="w-4 h-4 mt-0.5 rounded border-stone-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
          <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
            I agree to have my speech audio transcribed and evaluated for presentation coaching.
          </span>
        </label>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-full text-xs font-semibold text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!agreed}
            onClick={() => {
              if (agreed) onAgree();
            }}
            className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md transition-all active:scale-95 flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Continue to Recording</span>
          </button>
        </div>
      </div>
    </div>
  );
};
