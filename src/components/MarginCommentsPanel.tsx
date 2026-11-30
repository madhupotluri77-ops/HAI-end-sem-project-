import React, { useState } from 'react';
import { CommentThreadItem, SpeechAttempt } from '../types/speech';
import { getCoachingMetricBreakdown } from '../utils/scoreCalculator';
import { formatTime } from '../config/talkTypes';
import {
  MessageSquare,
  Play,
  HelpCircle,
  Check,
  X,
  Send,
  Loader2,
  Sparkles,
  ShieldCheck,
  ThumbsDown,
  CornerDownRight,
} from 'lucide-react';

const INTENTIONAL_REASONS = [
  'Stylistic choice',
  'Emphasis',
  'Normal conversational tone',
  'Other',
];

const DISAGREE_REASONS = [
  'Not relevant',
  'Too vague',
  'Already know this',
  'Unfair',
];

interface MarginCommentsPanelProps {
  attempt: SpeechAttempt;
  onUpdateAttempt: (updated: SpeechAttempt) => void;
  onPlayMoment: (startSeconds: number, label: string) => void;
}

export const MarginCommentsPanel: React.FC<MarginCommentsPanelProps> = ({
  attempt,
  onUpdateAttempt,
  onPlayMoment,
}) => {
  const threads = attempt.commentThreads || [];
  const [expandedWhy, setExpandedWhy] = useState<Record<string, boolean>>({});
  const [reasonPickerOpen, setReasonPickerOpen] = useState<Record<string, 'intentional' | 'disagree' | null>>({});
  const [replyInputs, setReplyInputs] = useState<Record<string, string>>({});
  const [loadingThreadId, setLoadingThreadId] = useState<string | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);

  if (threads.length === 0) {
    return (
      <div className="ds-card p-6 text-center space-y-2">
        <MessageSquare className="w-5 h-5 text-[#4A463F] mx-auto" />
        <h4 className="font-display text-[16px] font-bold text-[#14141A]">No Margin Comments</h4>
        <p className="text-[14px] text-[#4A463F]">
          No fillers, pauses over 1s, or false starts detected to comment on.
        </p>
      </div>
    );
  }

  const handleUpdateThread = (threadId: string, updater: (t: CommentThreadItem) => CommentThreadItem) => {
    const updatedThreads = threads.map((th) => (th.id === threadId ? updater(th) : th));
    
    // Check if score adjustment needed based on intentional or disagree
    let newScore = attempt.overallScore;
    const intentionalOrDisagreeCount = updatedThreads.filter(
      (th) => th.action === 'intentional' || th.action === 'disagree'
    ).length;
    const baseScore = attempt.originalOverallScore ?? attempt.overallScore;
    if (intentionalOrDisagreeCount > 0) {
      newScore = Math.min(100, Math.round(baseScore + intentionalOrDisagreeCount * 3));
    } else {
      newScore = baseScore;
    }

    const updatedAttempt: SpeechAttempt = {
      ...attempt,
      commentThreads: updatedThreads,
      overallScore: newScore,
    };
    onUpdateAttempt(updatedAttempt);
  };

  const handleSendReply = async (thread: CommentThreadItem) => {
    const text = (replyInputs[thread.id] || '').trim();
    if (!text || loadingThreadId) return;

    setLoadingThreadId(thread.id);
    setReplyError(null);

    const userMsg = { role: 'user' as const, content: text, timestamp: Date.now() };
    const tempThreads = threads.map((th) =>
      th.id === thread.id ? { ...th, replies: [...th.replies, userMsg] } : th
    );
    onUpdateAttempt({ ...attempt, commentThreads: tempThreads });
    setReplyInputs((prev) => ({ ...prev, [thread.id]: '' }));

    try {
      // Gather moment words around timestampSeconds
      const momentWords = (attempt.words || []).filter(
        (w) => Math.abs(w.start - thread.timestampSeconds) <= 4.0
      );
      const momentStats = {
        metricId: thread.metricId,
        timestamp: thread.timestampSeconds,
        observation: thread.observation,
      };

      const res = await fetch('/api/comment-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: text,
          threadObservation: thread.observation,
          timestampSeconds: thread.timestampSeconds,
          words: momentWords,
          stats: momentStats,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server returned ${res.status}`);
      }

      const data = await res.json();
      const answer = data.answer || "I can't tell from this recording.";
      const assistantMsg = { role: 'assistant' as const, content: answer, timestamp: Date.now() };

      handleUpdateThread(thread.id, (th) => ({
        ...th,
        replies: [...th.replies, assistantMsg],
      }));
    } catch (err: any) {
      console.error('Comment reply error:', err);
      setReplyError(err.message || 'Failed to get coach reply.');
    } finally {
      setLoadingThreadId(null);
    }
  };

  return (
    <div className="ds-card p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#FFF4E0] border border-[#14141A] text-[#14141A] inline-flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#14141A]">
              Margin Comments &amp; Interactive Threads
            </h3>
            <p className="text-[14px] text-[#4A463F]">
              Inspect observations, chat with your coach, mark intentional or disagree.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {threads.map((thread) => {
          const isResolved = thread.status === 'resolved';
          const isActioned = thread.action === 'intentional' || thread.action === 'disagree';
          const breakdown = getCoachingMetricBreakdown(attempt, thread.metricId);
          const isWhyOpen = !!expandedWhy[thread.id];
          const activeReasonPicker = reasonPickerOpen[thread.id];

          return (
            <div
              key={thread.id}
              className={`ds-subcard p-4 space-y-3 transition-colors ${
                isResolved
                  ? 'opacity-70 bg-[#FFF4E0]'
                  : isActioned
                  ? 'border-[#1F9D6B] bg-[#E7F6EF]'
                  : ''
              }`}
            >
              {/* Header / Observation */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-[16px] font-bold text-[#14141A] tabular-nums">
                    {thread.observation}
                  </span>
                  {isResolved && (
                    <span className="text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#FFFFFF] border border-[#14141A] text-[#14141A]">
                      Resolved
                    </span>
                  )}
                  {thread.action === 'intentional' && (
                    <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#E7F6EF] text-[#125E40] border border-[#1F9D6B]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Intentional {thread.reason ? `(${thread.reason})` : ''}
                    </span>
                  )}
                  {thread.action === 'disagree' && (
                    <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#FDECEC] text-[#9B1C20] border border-[#E5484D]">
                      <ThumbsDown className="w-3.5 h-3.5" />
                      Disagreed {thread.reason ? `(${thread.reason})` : ''}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onPlayMoment(
                        Math.max(0, thread.timestampSeconds - 2.5),
                        thread.observation
                      )
                    }
                    className="ds-btn-secondary gap-1.5 text-[14px]"
                  >
                    <Play className="w-4 h-4 text-[#FF6B5B]" />
                    <span>Play this</span>
                  </button>

                  {breakdown && (
                    <button
                      type="button"
                      aria-expanded={isWhyOpen}
                      onClick={() =>
                        setExpandedWhy((prev) => ({ ...prev, [thread.id]: !prev[thread.id] }))
                      }
                      className={isWhyOpen ? 'ds-btn-primary gap-1.5 text-[14px]' : 'ds-btn-secondary gap-1.5 text-[14px]'}
                    >
                      <HelpCircle className="w-4 h-4" />
                      <span>Why?</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setReasonPickerOpen((prev) => ({
                        ...prev,
                        [thread.id]: prev[thread.id] === 'intentional' ? null : 'intentional',
                      }))
                    }
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-full text-[14px] font-bold border transition-colors cursor-pointer ${
                      thread.action === 'intentional'
                        ? 'bg-[#E7F6EF] text-[#125E40] border-[#1F9D6B]'
                        : 'ds-btn-secondary'
                    }`}
                  >
                    <span>Intentional</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setReasonPickerOpen((prev) => ({
                        ...prev,
                        [thread.id]: prev[thread.id] === 'disagree' ? null : 'disagree',
                      }))
                    }
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-full text-[14px] font-bold border transition-colors cursor-pointer ${
                      thread.action === 'disagree'
                        ? 'bg-[#FDECEC] text-[#9B1C20] border-[#E5484D]'
                        : 'ds-btn-secondary'
                    }`}
                  >
                    <span>I disagree</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateThread(thread.id, (th) => ({
                        ...th,
                        status: th.status === 'resolved' ? 'open' : 'resolved',
                      }))
                    }
                    className={isResolved ? 'ds-btn-primary gap-1.5 text-[14px]' : 'ds-btn-secondary gap-1.5 text-[14px]'}
                  >
                    <Check className="w-4 h-4" />
                    <span>{isResolved ? 'Resolved' : 'Resolve'}</span>
                  </button>
                </div>
              </div>

              {/* "Why?" breakdown panel */}
              {isWhyOpen && breakdown && (
                <div className="p-4 rounded-[16px] bg-[#FFFFFF] border border-[#14141A] text-[14px] space-y-2">
                  <p className="font-bold text-[#14141A]">{breakdown.comparisonLine}</p>
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#D6CCBA] text-[12px]">
                    <div>
                      <span className="text-[#4A463F] block">Value</span>
                      <span className="font-bold text-[#14141A]">{breakdown.measured}</span>
                    </div>
                    <div>
                      <span className="text-[#4A463F] block">Target</span>
                      <span className="font-bold text-[#14141A]">{breakdown.target}</span>
                    </div>
                    <div>
                      <span className="text-[#4A463F] block">Gap</span>
                      <span className="font-bold text-[#9B1C20]">{breakdown.gap}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Reason chips picker for Intentional or Disagree */}
              {activeReasonPicker && (
                <div className="p-4 rounded-[16px] bg-[#FFFFFF] border border-[#14141A] space-y-2.5">
                  <p className="text-[14px] font-medium text-[#4A463F]">
                    Select reason for marking as{' '}
                    <strong className="text-[#14141A]">
                      {activeReasonPicker === 'intentional' ? 'Intentional' : 'Disagreed'}
                    </strong>
                    :
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(activeReasonPicker === 'intentional'
                      ? INTENTIONAL_REASONS
                      : DISAGREE_REASONS
                    ).map((reason) => {
                      const isSelected = thread.reason === reason && thread.action === activeReasonPicker;
                      return (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => {
                            handleUpdateThread(thread.id, (th) => ({
                              ...th,
                              action: activeReasonPicker,
                              reason: isSelected ? undefined : reason,
                            }));
                            setReasonPickerOpen((prev) => ({ ...prev, [thread.id]: null }));
                          }}
                          className={`inline-flex items-center justify-center min-h-[48px] px-4 rounded-full text-[14px] font-bold border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#14141A] border-[#14141A] text-[#FFF4E0]'
                              : 'bg-[#FFF9EE] border-[#14141A] text-[#14141A] hover:bg-[#FFF4E0]'
                          }`}
                        >
                          {reason}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Thread Replies */}
              {thread.replies.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-[#D6CCBA]">
                  {thread.replies.map((msg, mIdx) => (
                    <div
                      key={mIdx}
                      className={`flex items-start gap-2.5 text-[14px] ${
                        msg.role === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {msg.role === 'assistant' && (
                        <div className="w-7 h-7 rounded-full bg-[#FFD23F] border border-[#14141A] flex items-center justify-center text-[#14141A] shrink-0 mt-0.5">
                          <Sparkles className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div
                        className={`p-3 rounded-[16px] max-w-[85%] leading-relaxed border ${
                          msg.role === 'user'
                            ? 'bg-[#14141A] border-[#14141A] text-[#FFF4E0] rounded-br-none'
                            : 'bg-[#FFFFFF] border-[#14141A] text-[#14141A] rounded-bl-none'
                        }`}
                      >
                        <p>{msg.content}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Reply Input Box */}
              <div className="pt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={replyInputs[thread.id] || ''}
                  onChange={(e) =>
                    setReplyInputs((prev) => ({ ...prev, [thread.id]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendReply(thread);
                  }}
                  placeholder="Ask coach about this moment..."
                  className="ds-input flex-1 px-4 py-2 text-[14px]"
                />
                <button
                  type="button"
                  disabled={loadingThreadId === thread.id || !Boolean((replyInputs[thread.id] || '').trim())}
                  onClick={() => handleSendReply(thread)}
                  className="ds-btn-primary gap-1.5 text-[14px]"
                >
                  {loadingThreadId === thread.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>Reply</span>
                </button>
              </div>

              {replyError && loadingThreadId === thread.id && (
                <p className="text-[12px] font-medium text-[#9B1C20]">{replyError}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
