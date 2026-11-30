import React, { useState, useEffect, useRef, useMemo } from 'react';
import { SpeechAttempt } from '../types/speech';
import { TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import { MessageCircle, Send, Loader2, AlertCircle, X } from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface AskCoachPanelProps {
  attempt: SpeechAttempt | null;
  previousAttempt?: SpeechAttempt | null;
}

function summarizeMetricsForCoach(att: SpeechAttempt) {
  const talkConfig = TALK_TYPE_CONFIGS[att.talkTypeId];
  return {
    attemptNumber: att.attemptNumber,
    talkType: talkConfig.name,
    targetDurationSeconds: talkConfig.targetDurationSeconds,
    idealPaceWpm: talkConfig.idealPaceRange,
    overallScore: att.overallScore,
    audioDurationSeconds: att.audioDuration,
    wordCount: att.wordCount,
    weakestMetricIds: att.weakestMetricIds,
    metrics: {
      duration: {
        value: att.metrics.duration.valueDisplay,
        rawSeconds: att.metrics.duration.rawNumericValue,
        target: att.metrics.duration.targetDisplay,
        score: att.metrics.duration.score,
      },
      pace: {
        value: att.metrics.pace.valueDisplay,
        rawWpm: att.metrics.pace.rawNumericValue,
        target: att.metrics.pace.targetDisplay,
        score: att.metrics.pace.score,
      },
      fillers: {
        count: att.fillersCount,
        perMinute: att.fillersPerMinute,
        topFillers: att.fillerList,
        target: att.metrics.fillers.targetDisplay,
        score: att.metrics.fillers.score,
      },
      repetition: {
        falseStartsCount: att.repetitionsCount,
        repeatedPhrases: att.repetitionList,
        repeatedWords: (att.repeatedWordStats || []).map((w) => ({
          word: w.word,
          count: w.count,
          percentageOfSpeech: w.percentageOfSpeech,
        })),
        score: att.metrics.repetition.score,
      },
      pauses: {
        pausesOver1sCount: att.totalLongPauses,
        longestPauseSeconds: att.longestPauseSeconds,
        pausesList: att.pauses,
        target: att.metrics.pauses.targetDisplay,
        score: att.metrics.pauses.score,
      },
      vocalVariation: {
        score: att.vocalDynamicScore,
        semitonesSpread: att.pitchSemitoneStdDev,
        hasEnoughVoicedAudio: att.hasEnoughVoicedAudio ?? true,
        pitchVariationHz: att.pitchVariationHz,
        target: att.metrics.vocalVariation.targetDisplay,
      },
    },
  };
}

function buildGroundedSuggestedQuestions(
  att: SpeechAttempt | null,
  previousAttempt?: SpeechAttempt | null
): [string, string, string] {
  if (!att) {
    return [
      'Where were my longest pauses and what came right before them?',
      'Which filler words came up most often and at what timestamps?',
      'Was my speaking pace inside the target range for this talk?',
    ];
  }

  const pausesSorted = [...(att.pauses || [])].sort((a, b) => b.duration - a.duration);
  const longestPause = pausesSorted[0];
  const q1 = longestPause
    ? `What word came right before my ${longestPause.duration.toFixed(1)}s pause at ${formatTime(longestPause.start)}?`
    : `How did my ${att.totalLongPauses} pause${att.totalLongPauses === 1 ? '' : 's'} over 1s compare to target?`;

  const topFiller = att.fillerList && att.fillerList.length > 0 ? att.fillerList[0] : null;
  const q2 = topFiller
    ? `At what timestamps did I say "${topFiller.word}" (${topFiller.count}×, ${att.fillersPerMinute}/min overall)?`
    : `Why was my filler rate ${att.fillersPerMinute}/min across ${att.metrics.duration.valueDisplay}?`;

  const q3 = previousAttempt
    ? `How did my ${att.metrics.pace.rawNumericValue} WPM pace and ${att.fillersPerMinute}/min fillers change vs Run #${previousAttempt.attemptNumber}?`
    : `Was my ${att.metrics.pace.rawNumericValue} WPM pace steady across the ${att.metrics.duration.valueDisplay} run?`;

  return [q1, q2, q3];
}

export const AskCoachPanel: React.FC<AskCoachPanelProps> = ({
  attempt,
  previousAttempt,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setInput('');
    setError(null);
  }, [attempt?.id]);

  useEffect(() => {
    if (messages.length > 0) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages, isLoading]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  const suggestedQuestions = useMemo(
    () => buildGroundedSuggestedQuestions(attempt, previousAttempt),
    [attempt, previousAttempt]
  );

  const sendQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || isLoading || !attempt) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setError(null);
    setIsLoading(true);

    try {
      const response = await fetch('/api/ask-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          currentRunMetrics: summarizeMetricsForCoach(attempt),
          words: attempt.words || [],
          previousRunMetrics: previousAttempt
            ? summarizeMetricsForCoach(previousAttempt)
            : null,
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Server returned ${response.status}`);
      }

      const assistantMsg: ChatMessage = {
        id: `coach-${Date.now()}`,
        role: 'assistant',
        content: data.answer || "I can't tell from this recording.",
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setError(err?.message || 'Could not reach your coach right now. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const runDurationDisplay = attempt
    ? formatTime(attempt.metrics?.duration?.rawNumericValue || attempt.audioDuration || 0)
    : null;

  return (
    <>
      {/* Small Floating Chat Panel (above bottom-right launcher) */}
      {isOpen && (
        <div
          data-no-tap-nav="true"
          role="dialog"
          aria-label="Ask your coach"
          className="fixed bottom-24 right-6 z-[80] w-[calc(100vw-3rem)] sm:w-[400px] max-h-[min(74vh,540px)] ds-card flex flex-col overflow-hidden"
        >
          {/* Compact Header */}
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#15151C] flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h3 className="font-display text-[20px] font-bold text-[#F4F4F8] leading-tight">
                Ask your coach
              </h3>
              <p className="text-[14px] text-[#A1A1B5] truncate tabular-nums mt-0.5">
                {attempt
                  ? `Run #${attempt.attemptNumber} · ${attempt.fillersPerMinute}/min fillers · ${runDurationDisplay}`
                  : 'Record or try the demo run to unlock Q&A'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close coach chat"
              className="w-12 h-12 rounded-full bg-[#1E1E28] border border-white/[0.08] text-[#F4F4F8] hover:bg-[#282836] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Suggested Questions + Chat Thread */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#0A0A0F]">
            {/* 3 Suggested Questions Grounded in Current Run */}
            <div className="space-y-2">
              <p className="text-[14px] font-bold text-[#F4F4F8]">
                Suggested questions
              </p>
              <div className="flex flex-col gap-2">
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isLoading || !attempt}
                    onClick={() => sendQuestion(q)}
                    className="w-full text-left px-4 py-2.5 min-h-[48px] rounded-full bg-[#1E1E28] hover:bg-[#282836] text-[#F4F4F8] border border-white/[0.08] text-[14px] font-medium leading-snug transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {!attempt && (
              <p className="text-[14px] text-[#A1A1B5] leading-relaxed pt-3 border-t border-white/[0.08]">
                Finish recording, upload an audio file, or launch the demo speech first so answers stay grounded in your timestamps and metrics.
              </p>
            )}

            {/* Chat Messages */}
            {messages.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-white/[0.08]">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] px-4 py-2.5 rounded-[16px] text-[14px] leading-relaxed tabular-nums ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white font-medium shadow-sm shadow-indigo-500/20'
                          : 'bg-[#15151C] text-[#F4F4F8] border border-white/[0.08]'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[16px] bg-[#15151C] border border-white/[0.08] text-[14px] text-[#A1A1B5]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#22D3EE]" />
                      <span>Checking timestamps &amp; metrics...</span>
                    </div>
                  </div>
                )}
                <div ref={scrollEndRef} />
              </div>
            )}

            {error && (
              <div className="p-3 rounded-[16px] bg-[#FB7185]/10 border border-[#FB7185]/30 text-[#FB7185] text-[14px] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#FB7185]" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Compact Input Form */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-white/[0.08] bg-[#15151C] flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading || !attempt}
              placeholder={
                attempt
                  ? 'Ask about a time, filler, or pace...'
                  : 'Analyse a speech first...'
              }
              aria-label="Ask your coach a question"
              className="ds-input flex-1 min-w-0 px-4 py-2 text-[14px] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isLoading || !attempt || !input.trim()}
              aria-label="Send question"
              className="w-12 h-12 rounded-full bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white hover:opacity-95 inline-flex items-center justify-center shrink-0 disabled:opacity-45 cursor-pointer shadow-sm shadow-indigo-500/20"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>
        </div>
      )}

      {/* Floating Circular Coach Button at Bottom Right of Every Screen */}
      <button
        type="button"
        data-no-tap-nav="true"
        onClick={() => {
          setIsOpen((prev) => {
            const next = !prev;
            if (next) {
              setTimeout(() => inputRef.current?.focus(), 60);
            }
            return next;
          });
        }}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close Ask your coach' : 'Ask your coach'}
        title="Ask your coach"
        className="fixed bottom-6 right-6 z-[80] w-14 h-14 rounded-full bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white border border-white/20 shadow-lg shadow-indigo-500/30 hover:scale-105 flex items-center justify-center cursor-pointer transition-all"
      >
        {isOpen ? (
          <X className="w-6 h-6" />
        ) : (
          <MessageCircle className="w-6 h-6" />
        )}
      </button>
    </>
  );
};
