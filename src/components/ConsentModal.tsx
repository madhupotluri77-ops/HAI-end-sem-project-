import React, { useState, useEffect } from 'react';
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

  useEffect(() => {
    if (isOpen) {
      setAgreed(false);
    }
  }, [isOpen, participantId]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#14141A]/70"
    >
      <div className="bg-[#FFFFFF] text-[#14141A] rounded-[16px] max-w-lg w-full p-6 border border-[#14141A] relative space-y-6">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close consent dialog"
          className="setup-focus-ring absolute top-4 right-4 min-h-[48px] min-w-[48px] rounded-full border border-[#14141A] bg-[#FFF4E0] hover:bg-[#FFD23F]/40 text-[#14141A] flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 pr-14">
          <div className="w-12 h-12 rounded-[16px] bg-[#FFD23F]/40 border border-[#14141A] text-[#14141A] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-[#FF6B5B]" />
          </div>
          <div>
            <h3 id="consent-modal-title" className="text-[20px] font-bold text-[#14141A] leading-tight">
              Participant Consent &amp; Privacy
            </h3>
            <p className="text-[14px] text-[#4A463F]">
              Review once for <strong className="text-[#14141A]">{participantId || 'Student'}</strong> before recording.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-[16px] bg-[#FFF4E0] border border-[#14141A] text-[16px] text-[#14141A] space-y-2 leading-relaxed">
          <p>
            • <strong>What is recorded:</strong> Your speech audio is captured to measure pace, pauses, and vocal dynamics.
          </p>
          <p>
            • <strong>Gemini processing:</strong> Audio is processed by Gemini to create a verbatim transcript.
          </p>
          <p>
            • <strong>Browser privacy:</strong> Results stay in this browser and your private session record.
          </p>
          <p>
            • <strong>Voluntary participation:</strong> You can stop or delete all your data at any time.
          </p>
        </div>

        <label
          className={`setup-focus-ring flex items-start gap-3 p-4 rounded-[16px] cursor-pointer select-none transition-colors ${
            agreed
              ? 'border-2 border-[#14141A] bg-[#FFD23F]/35'
              : 'border border-[#14141A] bg-[#FFFFFF] hover:bg-[#FFF4E0]'
          }`}
        >
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="setup-focus-ring w-5 h-5 mt-0.5 accent-[#FF6B5B] cursor-pointer shrink-0"
          />
          <span className="text-[16px] font-bold text-[#14141A] flex-1">
            I agree to have my speech audio recorded and transcribed for coaching.
          </span>
          {agreed && <Check className="w-5 h-5 text-[#FF6B5B] stroke-[3] shrink-0 mt-0.5" />}
        </label>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="setup-focus-ring min-h-[48px] px-6 rounded-full border border-[#14141A] bg-[#FFFFFF] hover:bg-[#FFF4E0] text-[16px] font-bold text-[#14141A] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!agreed}
            onClick={() => {
              if (agreed) onAgree();
            }}
            className="setup-focus-ring min-h-[48px] px-6 rounded-full bg-[#14141A] text-[#FFF4E0] disabled:opacity-40 disabled:cursor-not-allowed text-[16px] font-bold cursor-pointer flex items-center gap-2"
          >
            <Check className="w-4 h-4 text-[#FF6B5B] stroke-[3]" />
            <span>Continue</span>
          </button>
        </div>
      </div>
    </div>
  );
};
