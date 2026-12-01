import React, { useState, useEffect } from 'react';
import { HelpCircle, Shield, Trash2, CheckCircle2, AlertTriangle, X } from 'lucide-react';

interface PrivacyAndCapabilitiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDeleteAllData: () => void;
  defaultTab?: 'capabilities' | 'privacy';
}

export const PrivacyAndCapabilitiesModal: React.FC<PrivacyAndCapabilitiesModalProps> = ({
  isOpen,
  onClose,
  onDeleteAllData,
  defaultTab = 'capabilities',
}) => {
  const [tab, setTab] = useState<'capabilities' | 'privacy'>(defaultTab);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteSuccess, setDeleteSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTab(defaultTab);
      setConfirmDelete(false);
      setDeleteSuccess(false);
    }
  }, [isOpen, defaultTab]);

  if (!isOpen) return null;

  const handleDelete = () => {
    onDeleteAllData();
    setDeleteSuccess(true);
    setTimeout(() => {
      setDeleteSuccess(false);
      setConfirmDelete(false);
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-2xl relative space-y-5">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-stone-200 dark:border-stone-800 pb-3">
          <button
            type="button"
            onClick={() => setTab('capabilities')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              tab === 'capabilities'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>What SpeakSharp Can &amp; Can&apos;t Do</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              tab === 'privacy'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Privacy &amp; Data</span>
          </button>
        </div>

        {tab === 'capabilities' ? (
          <div className="space-y-4 text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-1.5">
              <h4 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>What SpeakSharp Can Do</span>
              </h4>
              <p>• Count fillers and repeated words across your verbatim transcript.</p>
              <p>• Measure speaking pace (WPM) and detect pauses over 1 second (as well as natural 0.5–2s pauses).</p>
              <p>• Measure pitch variation directly from the audio signal alongside loudness and emphasis.</p>
              <p>• Show where each happens in your transcript and audio waveform, plus short actionable cues.</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-1.5">
              <h4 className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>What SpeakSharp Can&apos;t Do</span>
              </h4>
              <p>• Judge content quality, persuasiveness, argument logic, or genuine emotion.</p>
              <p>• Score your accent or pronunciation — accent and pronunciation are never scored.</p>
              <p>• Guarantee transcription accuracy with heavy accents or loud background noise (you can correct the transcript anytime).</p>
              <p className="font-semibold text-amber-950 dark:text-amber-100 pt-0.5">
                • Timestamps are approximate.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
            <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-2">
              <h4 className="font-bold text-stone-900 dark:text-stone-100">
                Your Data Stays Private
              </h4>
              <p>
                All your rehearsal audio blobs, transcripts, and computed scores are associated strictly with your participant session in this browser.
              </p>
              <p>
                You have full control over your session records. You can download your data as a CSV or wipe all attempts at any time.
              </p>
            </div>

            {/* Delete All Data Area */}
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 space-y-3">
              <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-bold">
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Wipe Session Data</span>
              </div>
              <p className="text-rose-700 dark:text-rose-400">
                This will delete all recordings, saved transcripts, and metrics for your current student session. This action cannot be undone.
              </p>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  Delete all my data
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="px-4 py-2 rounded-full bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    Yes, delete everything
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3.5 py-2 rounded-full bg-stone-200 dark:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {deleteSuccess && (
                <p className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>All your data has been deleted.</span>
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-bold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
