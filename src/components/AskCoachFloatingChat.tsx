import React, { useState } from 'react';
import { Sparkles, Send, X, Loader2, Bot, HelpCircle } from 'lucide-react';
import { SpeechAttempt } from '../types/speech';

interface AskCoachFloatingChatProps {
  currentAttempt: SpeechAttempt | null;
  previousAttempts: SpeechAttempt[];
  onQuestionAsked?: () => void;
}

interface Message {
  role: 'user' | 'coach';
  text: string;
}

export const AskCoachFloatingChat: React.FC<AskCoachFloatingChatProps> = ({
  currentAttempt,
  previousAttempts,
  onQuestionAsked,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const suggestedQuestions = [
    'How can I cut down on my fillers on the next run?',
    'Where were my longest pauses and what should I do?',
    'How did this run compare to my previous practice?',
  ];

  const handleSend = async (messageText: string) => {
    const q = messageText.trim();
    if (!q || isLoading) return;

    const userMsg: Message = { role: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);
    onQuestionAsked?.();

    try {
      const currentRunData = currentAttempt
        ? {
            talkType: currentAttempt.talkTypeId,
            targetDuration: currentAttempt.targetDurationSeconds || 120,
            audioDuration: currentAttempt.audioDuration,
            overallScore: currentAttempt.overallScore,
            metrics: currentAttempt.metrics,
            wordCount: currentAttempt.wordCount,
            wordsSnippet: currentAttempt.transcript.slice(0, 1500),
          }
        : {
            talkType: 'General presentation',
            targetDuration: 120,
            audioDuration: 0,
            overallScore: 0,
            metrics: {},
            wordCount: 0,
          };

      const previousRunsSummary = previousAttempts
        .filter((a) => !currentAttempt || a.id !== currentAttempt.id)
        .slice(-3)
        .map((a) => ({
          attemptNumber: a.attemptNumber,
          overallScore: a.overallScore,
          wpm: a.metrics.pace.rawNumericValue,
          fillers: a.fillersCount,
          longestPause: a.longestPauseSeconds,
        }));

      const res = await fetch('/api/ask-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: q,
          currentRun: currentRunData,
          previousRunsSummary,
        }),
      });

      if (!res.ok) {
        throw new Error('Coach service busy');
      }

      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'coach',
          text: data.answer || "I can't tell from this recording.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'coach',
          text: "I can't tell from this recording. Please try asking again in a moment.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Floating Circular Button */}
      <div className="fixed bottom-6 right-6 z-40">
        {!isOpen ? (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="w-14 h-14 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-xl flex items-center justify-center transition-all duration-200 transform hover:scale-105 active:scale-95 cursor-pointer group relative"
            title="Ask your coach"
            aria-label="Ask your coach"
          >
            <Sparkles className="w-6 h-6 group-hover:rotate-12 transition-transform" />
            <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white dark:border-stone-900" />
          </button>
        ) : (
          <div className="w-84 sm:w-96 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-200">
            {/* Header */}
            <div className="p-4 bg-gradient-to-r from-indigo-600 to-violet-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h4 className="text-xs font-bold leading-tight">Ask Your Coach</h4>
                  <p className="text-[10px] text-white/80">Grounded in your practice data</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-full hover:bg-white/20 text-white/90 transition-colors"
                aria-label="Close coach chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Chat Body */}
            <div className="p-4 max-h-[320px] overflow-y-auto space-y-3 text-xs">
              {messages.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-stone-500 dark:text-stone-400 text-xs">
                    Ask me anything about your current run, pace, pause rhythm, or fillers. Answers are strictly grounded in your metrics.
                  </p>

                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1">
                      <HelpCircle className="w-3 h-3 text-indigo-500" />
                      <span>Suggested Questions:</span>
                    </p>
                    {suggestedQuestions.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSend(q)}
                        className="w-full text-left p-2 rounded-xl bg-stone-100 hover:bg-indigo-50 dark:bg-stone-800/80 dark:hover:bg-indigo-950/40 text-stone-700 dark:text-stone-200 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer text-[11px] leading-snug border border-stone-200/50 dark:border-stone-700/50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m, i) => (
                  <div
                    key={i}
                    className={`flex flex-col ${
                      m.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-indigo-600 text-white rounded-br-none'
                          : 'bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 rounded-bl-none border border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))
              )}

              {isLoading && (
                <div className="flex items-center gap-1.5 text-stone-400 text-[11px]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                  <span>Coach is checking your data...</span>
                </div>
              )}
            </div>

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend(input);
              }}
              className="p-3 border-t border-stone-200 dark:border-stone-800 flex items-center gap-2 bg-stone-50 dark:bg-stone-900/90"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about this run..."
                disabled={isLoading}
                className="flex-1 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl px-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </>
  );
};
