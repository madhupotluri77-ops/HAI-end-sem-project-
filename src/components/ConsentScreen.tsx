import React, { useState } from 'react';
import {
  ShieldCheck,
  Mic,
  Sparkles,
  HardDrive,
  Trash2,
  ArrowLeft,
  ArrowRight,
  User,
} from 'lucide-react';

interface ConsentScreenProps {
  participantId: string;
  onAgree: () => void;
  onBack: () => void;
}

export const ConsentScreen: React.FC<ConsentScreenProps> = ({
  participantId,
  onAgree,
  onBack,
}) => {
  const [agreed, setAgreed] = useState(false);

  const trimmedId = participantId.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed) return;
    onAgree();
  };

  return (
    <div className="max-w-2xl mx-auto px-6 py-8 space-y-6 w-full">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="ds-btn-secondary gap-2 px-4 text-[14px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Setup</span>
        </button>

        <span className="inline-flex items-center gap-2 text-[14px] font-bold px-4 min-h-[48px] rounded-full bg-[#15151C] border border-white/[0.08] text-[#F4F4F8]">
          <User className="w-4 h-4 text-[#22D3EE]" />
          <span>{trimmedId ? `Participant: ${trimmedId}` : 'Default participant'}</span>
        </span>
      </div>

      {/* Main Consent Card */}
      <form onSubmit={handleSubmit} className="ds-card p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-[16px] bg-[#6366F1]/15 border border-[#6366F1]/30 text-[#22D3EE] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#22D3EE] block">
              Recording Consent
            </span>
            <h1 className="font-display text-[32px] font-extrabold leading-[1.1] text-[#F4F4F8]">
              Before your first recording
            </h1>
            <p className="text-[16px] text-[#A1A1B5] leading-relaxed">
              Please review how your recording and speech data are handled before starting.
            </p>
          </div>
        </div>

        {/* Key Points */}
        <div className="space-y-3">
          <div className="ds-subcard p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#15151C] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
              <Mic className="w-4 h-4 text-[#FB7185]" />
            </div>
            <div>
              <h2 className="font-display text-[16px] font-bold text-[#F4F4F8]">
                What is recorded
              </h2>
              <p className="text-[14px] text-[#A1A1B5] leading-relaxed">
                Your microphone audio while you speak, along with the word-level transcript and delivery metrics (pace, fillers, pauses, and pitch variation).
              </p>
            </div>
          </div>

          <div className="ds-subcard p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#15151C] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4 text-[#22D3EE]" />
            </div>
            <div>
              <h2 className="font-display text-[16px] font-bold text-[#F4F4F8]">
                Processed by Gemini
              </h2>
              <p className="text-[14px] text-[#A1A1B5] leading-relaxed">
                Your audio is processed by Gemini to create a verbatim transcript and coaching tips.
              </p>
            </div>
          </div>

          <div className="ds-subcard p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#15151C] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
              <HardDrive className="w-4 h-4 text-[#34D399]" />
            </div>
            <div>
              <h2 className="font-display text-[16px] font-bold text-[#F4F4F8]">
                Results stay in this browser
              </h2>
              <p className="text-[14px] text-[#A1A1B5] leading-relaxed">
                Recordings, transcripts, and scores are stored only locally in this browser and are not shared elsewhere.
              </p>
            </div>
          </div>

          <div className="ds-subcard p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#15151C] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
              <Trash2 className="w-4 h-4 text-[#FBBF24]" />
            </div>
            <div>
              <h2 className="font-display text-[16px] font-bold text-[#F4F4F8]">
                Voluntary &amp; delete anytime
              </h2>
              <p className="text-[14px] text-[#A1A1B5] leading-relaxed">
                Participation is completely voluntary. You can stop at any time and delete all of your saved recordings and data at any time from Setup.
              </p>
            </div>
          </div>
        </div>

        {/* Consent Checkbox */}
        <label
          htmlFor="participant-consent-checkbox"
          className={`min-h-[48px] flex items-center gap-3 p-4 rounded-[16px] border cursor-pointer transition-colors ${
            agreed
              ? 'border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#F4F4F8]'
              : 'bg-[#1E1E28] border-white/[0.08] text-[#A1A1B5] hover:bg-[#282836]'
          }`}
        >
          <input
            id="participant-consent-checkbox"
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="w-5 h-5 accent-[#6366F1] rounded cursor-pointer shrink-0"
          />
          <span className="font-display text-[16px] font-bold text-[#F4F4F8] select-none">
            I agree
          </span>
        </label>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={onBack}
            className="ds-btn-secondary text-[14px]"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={!agreed}
            className="ds-btn-primary gap-2 text-[16px]"
          >
            <span>Continue to Recording</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
};
