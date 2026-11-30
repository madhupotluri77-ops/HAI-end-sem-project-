import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  IntentionalSuppressionRule,
  NextRunGoal,
  SpeechAttempt,
  TranscriptWord,
} from '../types/speech';
import { TalkTypeConfig, TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import { STORY_SCREEN_THEMES, STATUS_TOKENS } from '../theme/designSystem';
import {
  generateNextRunGoalOptions,
  getCoachingMetricBreakdown,
} from '../utils/scoreCalculator';
import { analyzeAudioBlob, blobToBase64 } from '../utils/audioAnalysis';
import { analyzeTranscriptWords, TextAnalysisResult } from '../utils/textAnalysis';
import {
  buildReplayMomentContext,
  buildReplaySequence,
  buildWrappedFallbackCaptions,
  CleanerLineCandidate,
  extractTopCleanerLines,
  ReplaySegment,
  WrappedCaptions,
} from '../utils/wrappedHelpers';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Mic,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  AlertCircle,
  BarChart2,
  X,
} from 'lucide-react';

const REPLAY_DISAGREE_REASONS = [
  'Wrong word heard',
  'Natural emphasis',
  'Not a filler',
  'Unfair',
] as const;

const PAUSE_DISAGREE_REASONS = [
  'Natural emphasis',
  'Breathing beat',
  'Dramatic pause',
  'Unfair',
] as const;

type HighlightedReplaySegment = Extract<
  ReplaySegment,
  { type: 'filler' | 'repetition' | 'pause' }
>;

interface WrappedStoryViewProps {
  attempt: SpeechAttempt;
  allAttempts?: SpeechAttempt[];
  talkConfig: TalkTypeConfig;
  customFillers?: string[];
  onSaveNextRunGoal?: (goal: NextRunGoal) => void;
  onPracticeAgain: () => void;
  onOpenFullData: () => void;
  onResolveWordIssue?: (payload: {
    threadId: string;
    wordIndices: number[];
    spanType: 'filler' | 'repetition' | 'pause';
    afterWordIndex?: number;
    action: 'intentional' | 'disagree';
    reason?: string;
    note: string;
    timestampSeconds: number;
  }) => void;
  onTrackDisagreeClick?: (payload: {
    threadId: string;
    metricId: string;
    note: string;
  }) => void;
  onSaveWordReply?: (payload: {
    threadId: string;
    metricId: string;
    timestampSeconds: number;
    observation: string;
    userText: string;
    assistantText: string;
  }) => void;
  activeIntentionalRules?: IntentionalSuppressionRule[];
  onUndoIntentionalRule?: (metricId: string) => void;
}

interface LineRedoState {
  isRecording: boolean;
  elapsedSeconds: number;
  volumeLevel: number;
  isTranscribing: boolean;
  transcribeStage: string;
  error: string | null;
  lastBlob: Blob | null;
  afterResult: TextAnalysisResult | null;
  afterAudioUrl: string | null;
}

const SCREEN_TITLES = [
  { id: 0, label: 'Guess' },
  { id: 1, label: 'Replay' },
  { id: 2, label: 'Say it cleaner' },
  { id: 3, label: 'Your mission' },
  { id: 4, label: 'Progress' },
] as const;

const StoryHeadingWords: React.FC<{ text: string; className?: string }> = ({
  text,
  className = '',
}) => {
  const words = text.trim().split(/\s+/);
  return (
    <h2
      className={`font-story-display text-[44px] sm:text-[60px] font-extrabold leading-[1.03] tracking-tight ${className}`}
    >
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          className="inline-block mr-[0.24em] story-word-pop"
          style={{ animationDelay: `${Math.min(idx, 10) * 45}ms` }}
        >
          {word}
        </span>
      ))}
    </h2>
  );
};

export const WrappedStoryView: React.FC<WrappedStoryViewProps> = ({
  attempt,
  allAttempts,
  talkConfig,
  customFillers = [],
  onSaveNextRunGoal,
  onPracticeAgain,
  onOpenFullData,
  onResolveWordIssue,
  onTrackDisagreeClick,
  onSaveWordReply,
  activeIntentionalRules = [],
  onUndoIntentionalRule,
}) => {
  const [screenIndex, setScreenIndex] = useState<number>(0);

  // Screen 1: Guess & Count-up Reveal
  const [guessInput, setGuessInput] = useState<string>('4');
  const [revealedGuess, setRevealedGuess] = useState<number | null>(null);
  const [animatedFillersCount, setAnimatedFillersCount] = useState<number>(0);

  // Screen 2: Audio-synced Replay + Anchored Highlight Speech Bubble
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const replayContainerRef = useRef<HTMLDivElement | null>(null);
  const snippetEndTimeRef = useRef<number | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const anchorElRef = useRef<HTMLElement | null>(null);
  const speechActiveRef = useRef<boolean>(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadTime, setPlayheadTime] = useState(0);
  const [audioLoadFailed, setAudioLoadFailed] = useState(false);
  const [audioPlaybackNotice, setAudioPlaybackNotice] = useState<string | null>(null);
  const [activeBubbleSeg, setActiveBubbleSeg] = useState<HighlightedReplaySegment | null>(null);
  const [bubbleAnchorLayout, setBubbleAnchorLayout] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    caretX: number;
    placement: 'above' | 'below';
    width: number;
  } | null>(null);
  const [showDisagreeReasons, setShowDisagreeReasons] = useState(false);
  const [resolvedStatusText, setResolvedStatusText] = useState<string | null>(null);
  const [askWordInput, setAskWordInput] = useState('');
  const [askWordLoading, setAskWordLoading] = useState(false);
  const [askWordError, setAskWordError] = useState<string | null>(null);
  const [localBubbleReplies, setLocalBubbleReplies] = useState<
    Record<string, { role: 'user' | 'assistant'; content: string }[]>
  >({});

  // Screen 3: Say it cleaner line redo states (keyed by line.id)
  const [lineRedos, setLineRedos] = useState<Record<string, LineRedoState>>({});
  const activeRecordingLineIdRef = useRef<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeMimeTypeRef = useRef<string>('audio/webm');
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const stopFallbackRef = useRef<number | null>(null);
  const startTimestampRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hasFinalizedRef = useRef<boolean>(false);
  const isStoppingRef = useRef<boolean>(false);
  const isUnmountedRef = useRef<boolean>(false);
  const createdAudioUrlsRef = useRef<string[]>([]);

  // Screen 4: Mission custom text input
  const [customMissionText, setCustomMissionText] = useState<string>(
    attempt.nextRunGoal?.isCustomText ? attempt.nextRunGoal.label : ''
  );

  // Gemini one-line captions (cached per attempt ID)
  const fallbackCaptions = useMemo(
    () => buildWrappedFallbackCaptions(attempt, talkConfig, allAttempts || [attempt]),
    [attempt, talkConfig, allAttempts]
  );
  const [captions, setCaptions] = useState<WrappedCaptions>(fallbackCaptions);
  const fetchedCaptionIdRef = useRef<string | null>(null);

  const totalDuration = Math.max(
    1,
    attempt.audioDuration || attempt.metrics?.duration?.rawNumericValue || 1
  );

  const replaySegments = useMemo(() => buildReplaySequence(attempt), [attempt]);
  const cleanerLines = useMemo(
    () => extractTopCleanerLines(attempt, customFillers),
    [attempt, customFillers]
  );
  const suppressedRuleMetricIds = useMemo(
    () => activeIntentionalRules.map((r) => r.metricId),
    [activeIntentionalRules]
  );
  const missionOptions = useMemo(
    () => generateNextRunGoalOptions(attempt, suppressedRuleMetricIds),
    [attempt, suppressedRuleMetricIds]
  );

  const stopLineMediaResources = () => {
    if (timerIntervalRef.current !== null) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (stopFallbackRef.current !== null) {
      clearTimeout(stopFallbackRef.current);
      stopFallbackRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    isUnmountedRef.current = false;
    if (attempt.isDemo && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices?.();
      } catch {
        // ignore
      }
    }
    return () => {
      isUnmountedRef.current = true;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      stopLineMediaResources();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore cleanup
        }
      }
      createdAudioUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      createdAudioUrlsRef.current = [];
    };
  }, []);

  // Reset audioLoadFailed cleanly whenever audioUrl updates (e.g. async IndexedDB hydration)
  useEffect(() => {
    setAudioLoadFailed(false);
    setAudioPlaybackNotice(null);
  }, [attempt.audioUrl]);

  // Reset state when viewing a different attempt
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    speechActiveRef.current = false;
    pendingSeekRef.current = null;
    setScreenIndex(0);
    setGuessInput('4');
    setRevealedGuess(null);
    setAnimatedFillersCount(0);
    setIsPlaying(false);
    setPlayheadTime(0);
    setAudioLoadFailed(false);
    setAudioPlaybackNotice(null);
    snippetEndTimeRef.current = null;
    setActiveBubbleSeg(null);
    setBubbleAnchorLayout(null);
    setShowDisagreeReasons(false);
    setResolvedStatusText(null);
    setAskWordInput('');
    setAskWordError(null);
    setLocalBubbleReplies({});
    setLineRedos({});
    setCustomMissionText(
      attempt.nextRunGoal?.isCustomText ? attempt.nextRunGoal.label : ''
    );
    setCaptions(fallbackCaptions);
    stopLineMediaResources();
  }, [attempt.id]);

  // Keep fallback synced if attempt edits happen
  useEffect(() => {
    if (fetchedCaptionIdRef.current !== attempt.id) {
      setCaptions(fallbackCaptions);
    }
  }, [fallbackCaptions, attempt.id]);

  // Fetch 5 grounded one-line captions from Gemini (never inventing numbers)
  useEffect(() => {
    if (fetchedCaptionIdRef.current === attempt.id) return;
    fetchedCaptionIdRef.current = attempt.id;

    let cancelled = false;
    const sortedRuns = [...(allAttempts && allAttempts.length > 0 ? allAttempts : [attempt])].sort(
      (a, b) => a.timestamp - b.timestamp
    );
    const comparableRuns = sortedRuns.filter((att) => {
      const cfg = TALK_TYPE_CONFIGS[att.talkTypeId];
      const dur = att.metrics.duration.rawNumericValue || att.audioDuration || 0;
      return dur >= 0.5 * cfg.targetDurationSeconds;
    });

    const firstComp = comparableRuns[0];
    const lastComp = comparableRuns[comparableRuns.length - 1];
    const fillerRateChange =
      comparableRuns.length >= 2 && firstComp && lastComp
        ? Number((lastComp.fillersPerMinute - firstComp.fillersPerMinute).toFixed(1))
        : null;

    const weakestMetricId = attempt.weakestMetricIds?.[0] || 'fillers';
    const weakestBreakdown = getCoachingMetricBreakdown(attempt, weakestMetricId);

    const payload = {
      attemptNumber: attempt.attemptNumber,
      talkType: talkConfig.name,
      durationFormatted: formatTime(attempt.metrics.duration.rawNumericValue || totalDuration),
      fillersCount: attempt.fillersCount,
      fillersPerMinute: attempt.fillersPerMinute,
      targetFillersPerMin: talkConfig.targetFillersPerMin,
      longestPauseSeconds: attempt.longestPauseSeconds,
      totalLongPauses: attempt.totalLongPauses,
      paceWpm: attempt.metrics.pace.rawNumericValue,
      idealPaceRange: talkConfig.idealPaceRange,
      topFillerWords: (attempt.fillerList || []).slice(0, 3),
      topWeakestMetric: weakestBreakdown?.metricName || weakestMetricId,
      comparableRunsCount: comparableRuns.length,
      fillerRateChangePerMin: fillerRateChange,
    };

    fetch('/api/wrapped-captions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stats: payload }),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (cancelled || !data || typeof data !== 'object') return;
        setCaptions({
          guessCaption: String(data.guessCaption || '').trim() || fallbackCaptions.guessCaption,
          replayCaption: String(data.replayCaption || '').trim() || fallbackCaptions.replayCaption,
          cleanerCaption: String(data.cleanerCaption || '').trim() || fallbackCaptions.cleanerCaption,
          missionCaption: String(data.missionCaption || '').trim() || fallbackCaptions.missionCaption,
          progressCaption: String(data.progressCaption || '').trim() || fallbackCaptions.progressCaption,
        });
      })
      .catch(() => {
        // Keep code-computed fallback captions cleanly on network failure
      });

    return () => {
      cancelled = true;
    };
  }, [attempt, allAttempts, talkConfig, totalDuration, fallbackCaptions]);

  // Arrow-key navigation (Left/Right)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setScreenIndex((prev) => Math.min(SCREEN_TITLES.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setScreenIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const stopSpeechFallback = () => {
    speechActiveRef.current = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };

  const canUseRealAudioElement =
    Boolean(attempt.audioUrl) && !audioLoadFailed && !attempt.isDemo;

  // Pause audio and close speech bubble if leaving Replay screen
  useEffect(() => {
    if (screenIndex !== 1) {
      if (isPlaying) {
        setIsPlaying(false);
        audioRef.current?.pause();
        stopSpeechFallback();
      }
      snippetEndTimeRef.current = null;
      setActiveBubbleSeg(null);
      setBubbleAnchorLayout(null);
    }
  }, [screenIndex, isPlaying]);

  // Measure and reposition Replay anchored speech bubble cleanly inside viewport
  const updateBubblePosition = (segOverride?: HighlightedReplaySegment | null) => {
    let el = anchorElRef.current;
    const targetSeg = segOverride ?? activeBubbleSeg;
    if ((!el || !el.isConnected) && targetSeg && replayContainerRef.current) {
      const selector =
        targetSeg.type === 'pause'
          ? `[data-seg-key="${targetSeg.key}"]`
          : `[data-seg-key="word-${targetSeg.wordIndices[0]}"]`;
      const fallback = replayContainerRef.current.querySelector(selector) as HTMLElement | null;
      if (fallback) {
        el = fallback;
        anchorElRef.current = fallback;
      }
    }
    if (!el || !el.isConnected || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(340, vw - 24);
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(12, Math.min(vw - width - 12, centerX - width / 2));
    const caretX = Math.max(18, Math.min(width - 18, centerX - left));
    const placeAbove = rect.top > 300;
    if (placeAbove) {
      setBubbleAnchorLayout({
        left,
        bottom: vh - rect.top + 10,
        caretX,
        placement: 'above',
        width,
      });
    } else {
      setBubbleAnchorLayout({
        left,
        top: rect.bottom + 10,
        caretX,
        placement: 'below',
        width,
      });
    }
  };

  useEffect(() => {
    if (!activeBubbleSeg) {
      setBubbleAnchorLayout(null);
      return;
    }
    updateBubblePosition();
    const handleScrollOrResize = () => updateBubblePosition();
    const container = replayContainerRef.current;
    window.addEventListener('resize', handleScrollOrResize);
    container?.addEventListener('scroll', handleScrollOrResize);

    const handleOutsideOrEsc = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') {
          setActiveBubbleSeg(null);
        }
        return;
      }
      const target = e.target as Node | null;
      if (
        bubbleRef.current?.contains(target) ||
        anchorElRef.current?.contains(target)
      ) {
        return;
      }
      setActiveBubbleSeg(null);
    };
    window.addEventListener('mousedown', handleOutsideOrEsc);
    window.addEventListener('keydown', handleOutsideOrEsc);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      container?.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('mousedown', handleOutsideOrEsc);
      window.removeEventListener('keydown', handleOutsideOrEsc);
    };
  }, [activeBubbleSeg]);

  // Screen 1: Count-up animation when revealed
  useEffect(() => {
    if (revealedGuess === null) {
      setAnimatedFillersCount(0);
      return;
    }

    const target = attempt.fillersCount;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || target <= 0) {
      setAnimatedFillersCount(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const durationMs = Math.min(900, Math.max(450, target * 45));

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedFillersCount(Math.round(eased * target));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setAnimatedFillersCount(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [revealedGuess, attempt.fillersCount]);

  // Screen 2: Playback clock sync (Audio element when real audio is playing, smooth timer otherwise)
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    let lastNow = performance.now();

    const tick = (now: number) => {
      const audio = audioRef.current;
      const snippetEnd = snippetEndTimeRef.current;

      if (audio && attempt.audioUrl && !audioLoadFailed && !speechActiveRef.current) {
        if (pendingSeekRef.current === null && audio.readyState >= 1 && !audio.seeking && !audio.paused) {
          const cur = audio.currentTime;
          setPlayheadTime(cur);
          if (snippetEnd !== null && cur >= snippetEnd) {
            audio.pause();
            snippetEndTimeRef.current = null;
            setIsPlaying(false);
            return;
          }
        }
        if (audio.ended) {
          snippetEndTimeRef.current = null;
          setIsPlaying(false);
          setPlayheadTime(0);
          return;
        }
      } else {
        const dt = (now - lastNow) / 1000;
        lastNow = now;
        setPlayheadTime((prev) => {
          const next = prev + dt;
          if (snippetEnd !== null && next >= snippetEnd) {
            snippetEndTimeRef.current = null;
            stopSpeechFallback();
            setIsPlaying(false);
            return snippetEnd;
          }
          if (next >= totalDuration) {
            snippetEndTimeRef.current = null;
            stopSpeechFallback();
            setIsPlaying(false);
            return totalDuration;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, attempt.audioUrl, audioLoadFailed, totalDuration]);

  // Identify currently active replay segment during playback
  const activeSegmentKey = useMemo(() => {
    if (playheadTime <= 0 && !isPlaying) return null;
    for (const seg of replaySegments) {
      if (playheadTime >= seg.startTime - 0.04 && playheadTime <= seg.endTime + 0.08) {
        return seg.key;
      }
    }
    // If slightly between tight words (<1s), keep highlight on most recent segment
    let latest: string | null = null;
    for (const seg of replaySegments) {
      if (seg.startTime <= playheadTime) {
        latest = seg.key;
      } else {
        break;
      }
    }
    return latest;
  }, [replaySegments, playheadTime, isPlaying]);

  // Auto-scroll active word/bubble into center of Screen 2 replay viewport
  useEffect(() => {
    if (screenIndex !== 1 || !isPlaying || !activeSegmentKey || !replayContainerRef.current) {
      return;
    }
    const el = replayContainerRef.current.querySelector(
      `[data-seg-key="${activeSegmentKey}"]`
    ) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [screenIndex, isPlaying, activeSegmentKey]);

  // Speaks transcript words from [startSeconds, endSeconds] when using demo or voice readback
  const startSpeechReadback = (startSeconds: number, endSeconds: number | null) => {
    stopSpeechFallback();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    const voices = window.speechSynthesis.getVoices?.() || [];
    if (voices.length === 0) {
      return false;
    }
    const wordsInRange = replaySegments.filter(
      (s): s is Exclude<ReplaySegment, { type: 'pause' }> =>
        s.type !== 'pause' &&
        s.endTime >= startSeconds - 0.1 &&
        (endSeconds === null || s.startTime <= endSeconds + 0.1)
    );
    const spokenText =
      wordsInRange.map((w) => w.text).join(' ').trim() ||
      (startSeconds <= 0.5 ? attempt.transcript : '');
    if (!spokenText) return false;

    try {
      const utterance = new SpeechSynthesisUtterance(spokenText);
      const actualWpm = attempt.metrics?.pace?.rawNumericValue || 140;
      utterance.rate = Math.max(0.85, Math.min(1.25, actualWpm / 145));
      utterance.volume = 1;
      utterance.onerror = () => {
        speechActiveRef.current = false;
      };
      speechActiveRef.current = true;
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      speechActiveRef.current = false;
      return false;
    }
  };

  // Unified play helper: real recordings ALWAYS play original <audio> synchronously in click gesture (never TTS replacement)
  const startReplayAt = (startSeconds: number, endSeconds: number | null = null) => {
    const start = Math.max(0, Math.min(totalDuration, startSeconds));
    snippetEndTimeRef.current = endSeconds;
    setPlayheadTime(start);
    setAudioPlaybackNotice(null);

    const audio = audioRef.current;

    // Real recordings / uploaded audio: strictly play original recorded voice, never substitute TTS
    if (!attempt.isDemo) {
      stopSpeechFallback();
      if (canUseRealAudioElement && audio) {
        audio.muted = false;
        audio.volume = 1;
        audio.defaultPlaybackRate = 1.0;
        audio.playbackRate = 1.0;
        if ('preservesPitch' in audio) {
          audio.preservesPitch = true;
        }

        if (audio.readyState >= 1) {
          pendingSeekRef.current = null;
          try {
            if (Math.abs(audio.currentTime - start) > 0.08) {
              audio.currentTime = start;
            }
          } catch {
            // ignore pre-seek issue
          }
        } else {
          // Defer seek until metadata arrives while calling play() synchronously in user click
          pendingSeekRef.current = start;
        }

        setIsPlaying(true);
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            console.warn('Replay audio play error:', err);
            pendingSeekRef.current = null;
            setIsPlaying(false);
            setAudioLoadFailed(true);
            setAudioPlaybackNotice(
              'Press Play in the audio bar below to hear your original recording.'
            );
          });
        }
        return;
      }

      // Visual transcript sync only if audio blob URL is missing or needs native <audio controls>
      setIsPlaying(true);
      setAudioPlaybackNotice(
        attempt.audioUrl
          ? 'Press Play in the audio bar below to hear your original recording.'
          : 'Original audio is unavailable for this older saved run — playing visual highlight.'
      );
      return;
    }

    // Demo session only: try spoken demo readback first, then synthesized demo <audio>
    const spoke = startSpeechReadback(start, endSeconds);
    if (spoke) {
      setAudioPlaybackNotice('Playing spoken demo voice synced with your transcript.');
      setIsPlaying(true);
      return;
    }

    if (audio && attempt.audioUrl && !audioLoadFailed) {
      audio.muted = false;
      audio.volume = 1;
      try {
        audio.currentTime = start;
      } catch {
        // ignore
      }
      setIsPlaying(true);
      audio.play().catch(() => {});
      return;
    }

    setAudioPlaybackNotice('No audio device available — playing visual word highlight.');
    setIsPlaying(true);
  };

  const handleToggleReplayPlay = () => {
    const audio = audioRef.current;
    if (isPlaying) {
      snippetEndTimeRef.current = null;
      setIsPlaying(false);
      audio?.pause();
      stopSpeechFallback();
      return;
    }
    const startAt = playheadTime >= totalDuration - 0.15 ? 0 : playheadTime;
    startReplayAt(startAt, null);
  };

  const handleReplayRestart = () => {
    startReplayAt(0, null);
  };

  const handleSeekReplay = (seconds: number) => {
    snippetEndTimeRef.current = null;
    const clamped = Math.max(0, Math.min(totalDuration, seconds));
    setPlayheadTime(clamped);
    if (audioRef.current && attempt.audioUrl && !audioLoadFailed && audioRef.current.readyState >= 1) {
      audioRef.current.currentTime = clamped;
    }
    if (isPlaying && speechActiveRef.current) {
      startSpeechReadback(clamped, null);
    }
  };

  const handlePlayMomentSnippet = (startSeconds: number, endSeconds: number) => {
    const start = Math.max(0, startSeconds - 1.5);
    const end = Math.min(totalDuration, endSeconds + 2.0);
    startReplayAt(start, end);
  };

  const handleOpenHighlightBubble = (
    seg: HighlightedReplaySegment,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (activeBubbleSeg?.key === seg.key) {
      setActiveBubbleSeg(null);
      return;
    }
    anchorElRef.current = e.currentTarget;
    setActiveBubbleSeg(seg);
    setShowDisagreeReasons(false);
    setResolvedStatusText(null);
    setAskWordInput('');
    setAskWordError(null);
    handleSeekReplay(seg.startTime);
  };

  const getMetricIdForSegment = (seg: HighlightedReplaySegment): string =>
    seg.type === 'filler'
      ? 'fillers'
      : seg.type === 'repetition'
      ? 'repetition'
      : 'pauses';

  const handleIntentionalAction = (seg: HighlightedReplaySegment) => {
    onResolveWordIssue?.({
      threadId: seg.threadId,
      wordIndices: seg.type === 'pause' ? [seg.afterWordIndex] : seg.wordIndices,
      spanType: seg.type,
      afterWordIndex: seg.type === 'pause' ? seg.afterWordIndex : undefined,
      action: 'intentional',
      reason: 'Intentional',
      note: seg.note,
      timestampSeconds: seg.startTime,
    });
    setShowDisagreeReasons(false);
    setResolvedStatusText('Marked intentional — removed from score.');
  };

  const handleDisagreeReasonSelect = (seg: HighlightedReplaySegment, reason: string) => {
    onResolveWordIssue?.({
      threadId: seg.threadId,
      wordIndices: seg.type === 'pause' ? [seg.afterWordIndex] : seg.wordIndices,
      spanType: seg.type,
      afterWordIndex: seg.type === 'pause' ? seg.afterWordIndex : undefined,
      action: 'disagree',
      reason,
      note: seg.note,
      timestampSeconds: seg.startTime,
    });
    setShowDisagreeReasons(false);
    setResolvedStatusText(`Disagreed (${reason}) — removed from score.`);
  };

  const handleAskWordSubmit = async (
    e: React.FormEvent,
    seg: HighlightedReplaySegment
  ) => {
    e.preventDefault();
    const question = askWordInput.trim();
    if (!question || askWordLoading) return;

    setAskWordLoading(true);
    setAskWordError(null);

    const { words, stats } = buildReplayMomentContext(attempt, seg);

    try {
      const res = await fetch('/api/comment-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          threadObservation: seg.note,
          timestampSeconds: seg.startTime,
          words,
          stats,
          maxWords: 40,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server returned ${res.status}`);
      }

      const data = await res.json();
      const answer = String(data.answer || '').trim() || "I can't tell from this recording.";

      setAskWordInput('');
      setLocalBubbleReplies((prev) => ({
        ...prev,
        [seg.threadId]: [
          ...(prev[seg.threadId] || []),
          { role: 'user', content: question },
          { role: 'assistant', content: answer },
        ],
      }));
      onSaveWordReply?.({
        threadId: seg.threadId,
        metricId: getMetricIdForSegment(seg),
        timestampSeconds: seg.startTime,
        observation: seg.note,
        userText: question,
        assistantText: answer,
      });
    } catch (err: any) {
      setAskWordError(err?.message || 'Could not reach coach.');
    } finally {
      setAskWordLoading(false);
    }
  };

  // Screen 3: Record this line using exact existing /api/transcribe + analyzeAudioBlob + analyzeTranscriptWords pipeline
  const updateLineRedo = (lineId: string, patch: Partial<LineRedoState>) => {
    setLineRedos((prev) => {
      const current: LineRedoState = prev[lineId] || {
        isRecording: false,
        elapsedSeconds: 0,
        volumeLevel: 0,
        isTranscribing: false,
        transcribeStage: '',
        error: null,
        lastBlob: null,
        afterResult: null,
        afterAudioUrl: null,
      };
      return {
        ...prev,
        [lineId]: { ...current, ...patch },
      };
    });
  };

  const processLineBlob = async (lineId: string, audioBlob: Blob) => {
    updateLineRedo(lineId, {
      lastBlob: audioBlob,
      isTranscribing: true,
      error: null,
      transcribeStage: 'Measuring pauses and rhythm...',
    });

    const playbackUrl = URL.createObjectURL(audioBlob);
    createdAudioUrlsRef.current.push(playbackUrl);

    try {
      const audioMetrics = await analyzeAudioBlob(audioBlob);
      updateLineRedo(lineId, {
        transcribeStage: 'Transcribing your line with Gemini...',
      });

      const base64Audio = await blobToBase64(audioBlob);
      let words: TranscriptWord[] = [];

      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          audioBase64: base64Audio,
          mimeType: audioBlob.type || 'audio/webm',
          customFillers,
          stream: true,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let receivedResult = false;

        const processSseBlock = (block: string) => {
          const lines = block.split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payloadStr = trimmed.slice(5).trim();
            if (!payloadStr) continue;
            const event = JSON.parse(payloadStr);
            if (event.type === 'status' && typeof event.message === 'string') {
              updateLineRedo(lineId, { transcribeStage: event.message });
            } else if (event.type === 'result') {
              words = Array.isArray(event.words) ? event.words : [];
              receivedResult = true;
            } else if (event.type === 'error') {
              throw new Error(event.error || `Server returned ${event.status || 500}`);
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (buffer.trim()) processSseBlock(buffer);
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';
          for (const block of blocks) processSseBlock(block);
        }

        if (!receivedResult) {
          throw new Error('Transcription stream ended unexpectedly.');
        }
      } else {
        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `Server returned ${response.status}`);
        }
        const data = await response.json();
        words = Array.isArray(data.words) ? data.words : [];
      }

      if (!words || words.length === 0) {
        throw new Error('No spoken words were detected. Please speak clearly closer to your microphone.');
      }

      const analysis = analyzeTranscriptWords(words, audioMetrics.durationSeconds, customFillers);
      updateLineRedo(lineId, {
        isTranscribing: false,
        transcribeStage: '',
        error: null,
        lastBlob: null,
        afterResult: analysis,
        afterAudioUrl: playbackUrl,
      });
    } catch (err: any) {
      URL.revokeObjectURL(playbackUrl);
      updateLineRedo(lineId, {
        isTranscribing: false,
        transcribeStage: '',
        error: err?.message || 'Could not transcribe this line. You can retry without re-recording.',
      });
    }
  };

  const finalizeLineRecording = (lineId: string, mimeType: string) => {
    if (hasFinalizedRef.current) return;
    hasFinalizedRef.current = true;
    stopLineMediaResources();
    isStoppingRef.current = false;
    activeRecordingLineIdRef.current = null;
    updateLineRedo(lineId, { isRecording: false, volumeLevel: 0 });

    if (isUnmountedRef.current) return;
    const chunks = audioChunksRef.current;
    if (!chunks || chunks.length === 0) {
      updateLineRedo(lineId, {
        error: 'No audio was captured. Please check your microphone and try again.',
      });
      return;
    }

    const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
    if (blob.size === 0) {
      updateLineRedo(lineId, { error: 'Recorded audio was empty. Please try again.' });
      return;
    }
    processLineBlob(lineId, blob);
  };

  const handleStopLineRecording = (lineId: string) => {
    if (isStoppingRef.current || hasFinalizedRef.current) return;
    isStoppingRef.current = true;
    const recorder = mediaRecorderRef.current;
    const mimeType = recorder?.mimeType || activeMimeTypeRef.current || 'audio/webm';

    if (recorder && recorder.state !== 'inactive') {
      stopFallbackRef.current = window.setTimeout(() => {
        finalizeLineRecording(lineId, mimeType);
      }, 1200);
      try {
        recorder.stop();
      } catch {
        finalizeLineRecording(lineId, mimeType);
      }
    } else {
      finalizeLineRecording(lineId, mimeType);
    }
  };

  const handleStartLineRecording = async (lineId: string) => {
    // Prevent concurrent recordings across the two line cards
    if (activeRecordingLineIdRef.current) return;
    hasFinalizedRef.current = false;
    isStoppingRef.current = false;
    activeRecordingLineIdRef.current = lineId;
    audioChunksRef.current = [];
    stopLineMediaResources();

    updateLineRedo(lineId, {
      error: null,
      afterResult: null,
      afterAudioUrl: null,
      elapsedSeconds: 0,
      volumeLevel: 0,
    });

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Audio recording is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });

      if (isUnmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const supportedMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? mimeCandidates.find((type) => MediaRecorder.isTypeSupported(type))
          : undefined;

      const mediaRecorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      activeMimeTypeRef.current = mediaRecorder.mimeType || supportedMime || 'audio/webm';
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mediaRecorder.onstop = () => {
        finalizeLineRecording(lineId, mediaRecorder.mimeType || activeMimeTypeRef.current);
      };
      mediaRecorder.onerror = () => {
        finalizeLineRecording(lineId, mediaRecorder.mimeType || activeMimeTypeRef.current);
      };

      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioContextClass();
      audioCtxRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      analyserRef.current = analyser;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      const updateVol = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
        const avg = sum / dataArr.length;
        updateLineRedo(lineId, { volumeLevel: Math.min(100, Math.round((avg / 128) * 100)) });
        animFrameRef.current = requestAnimationFrame(updateVol);
      };
      updateVol();

      mediaRecorder.start(250);
      startTimestampRef.current = Date.now();
      updateLineRedo(lineId, { isRecording: true });
      timerIntervalRef.current = window.setInterval(() => {
        updateLineRedo(lineId, {
          elapsedSeconds: Math.floor((Date.now() - startTimestampRef.current) / 1000),
        });
      }, 250);
    } catch (err: any) {
      activeRecordingLineIdRef.current = null;
      stopLineMediaResources();
      updateLineRedo(lineId, {
        isRecording: false,
        error: err?.message || 'Could not access your microphone.',
      });
    }
  };

  // Screen 5: Progress chart geometry (filler rate / min, greying out short runs < 50% of target)
  const progressChart = useMemo(() => {
    const sourceRuns = [...(allAttempts && allAttempts.length > 0 ? allAttempts : [attempt])].sort(
      (a, b) => a.timestamp - b.timestamp
    );

    const pointsData = sourceRuns.map((att) => {
      const cfg = TALK_TYPE_CONFIGS[att.talkTypeId];
      const dur = att.metrics.duration.rawNumericValue || att.audioDuration || 0;
      const isShort = dur < 0.5 * cfg.targetDurationSeconds;
      const durMin = Math.max(0.1, dur / 60);
      const fillerRate =
        att.fillersPerMinute ?? Number(((att.fillersCount || 0) / durMin).toFixed(1));
      return {
        attempt: att,
        isShort,
        fillerRate,
        durationSeconds: dur,
      };
    });

    const width = 680;
    const height = 270;
    const pad = { top: 36, right: 36, bottom: 56, left: 52 };
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;

    const maxRate = Math.max(
      talkConfig.targetFillersPerMin + 2,
      ...pointsData.map((p) => p.fillerRate),
      6
    );
    const maxY = Math.ceil(maxRate + 1);
    const minY = 0;
    const rangeY = maxY - minY || 1;

    const coords = pointsData.map((pt, idx) => {
      const x =
        pointsData.length === 1
          ? pad.left + innerW / 2
          : pad.left + (idx / (pointsData.length - 1)) * innerW;
      const y = pad.top + innerH - ((pt.fillerRate - minY) / rangeY) * innerH;
      return { ...pt, x, y };
    });

    const comparableCoords = coords.filter((c) => !c.isShort);
    const comparablePathD =
      comparableCoords.length <= 1
        ? ''
        : comparableCoords.reduce(
            (acc, p, idx) => (idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`),
            ''
          );

    const targetY =
      pad.top + innerH - ((talkConfig.targetFillersPerMin - minY) / rangeY) * innerH;

    return {
      width,
      height,
      pad,
      innerW,
      innerH,
      maxY,
      coords,
      comparableCoords,
      comparablePathD,
      targetY,
    };
  }, [allAttempts, attempt, talkConfig.targetFillersPerMin]);

  // Tap navigation on non-interactive stage surface
  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, input, textarea, select, a, audio, label, [data-no-tap-nav="true"]'
      )
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.25) {
      setScreenIndex((prev) => Math.max(0, prev - 1));
    } else {
      setScreenIndex((prev) => Math.min(SCREEN_TITLES.length - 1, prev + 1));
    }
  };

  const renderLineWithFillerBubbles = (line: CleanerLineCandidate) => {
    const text = line.youSaidText;
    if (line.fillerSpansRelative.length === 0) return text;
    const sorted = [...line.fillerSpansRelative].sort((a, b) => a.startIdx - b.startIdx);
    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    sorted.forEach((span, idx) => {
      if (span.startIdx > cursor) {
        nodes.push(<span key={`plain-${idx}`}>{text.slice(cursor, span.startIdx)}</span>);
      }
      nodes.push(
        <mark
          key={`bub-${idx}`}
          className="inline-block px-2.5 py-0.5 mx-0.5 rounded-full bg-[#22D3EE]/20 border border-[#22D3EE]/40 text-[#22D3EE] font-bold"
        >
          {text.slice(span.startIdx, span.endIdx)}
        </mark>
      );
      cursor = Math.max(cursor, span.endIdx);
    });
    if (cursor < text.length) {
      nodes.push(<span key="plain-end">{text.slice(cursor)}</span>);
    }
    return nodes;
  };

  const handleSaveCustomMission = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customMissionText.trim();
    if (!trimmed || !onSaveNextRunGoal) return;
    onSaveNextRunGoal({
      id: `goal-custom-${Date.now()}`,
      metricId: 'custom',
      label: trimmed,
      isCustomText: true,
    });
  };

  const guessGap =
    revealedGuess !== null ? attempt.fillersCount - revealedGuess : 0;
  const theme = STORY_SCREEN_THEMES[screenIndex] || STORY_SCREEN_THEMES[0];

  return (
    <div
      onClick={handleStageTap}
      className={`flex-1 w-full h-[calc(100dvh-65px)] min-h-[540px] flex flex-col font-story-body transition-colors duration-200 ${theme.bg} ${theme.text} overflow-hidden select-none sm:select-auto`}
      role="region"
      aria-label="Your Talk, Wrapped"
    >
      {/* Preload Replay audio immediately across story screens */}
      {attempt.audioUrl && (
        <audio
          ref={audioRef}
          src={attempt.audioUrl}
          preload="auto"
          onLoadedMetadata={() => {
            const audio = audioRef.current;
            if (!audio) return;
            audio.defaultPlaybackRate = 1.0;
            audio.playbackRate = 1.0;
            if ('preservesPitch' in audio) {
              audio.preservesPitch = true;
            }
            if (pendingSeekRef.current !== null) {
              try {
                audio.currentTime = pendingSeekRef.current;
              } catch {
                // ignore seek error
              }
              pendingSeekRef.current = null;
            }
          }}
          onCanPlay={() => {
            const audio = audioRef.current;
            if (!audio || pendingSeekRef.current === null || audio.readyState < 1) return;
            try {
              audio.currentTime = pendingSeekRef.current;
            } catch {
              // ignore seek error
            }
            pendingSeekRef.current = null;
          }}
          onEnded={() => {
            snippetEndTimeRef.current = null;
            pendingSeekRef.current = null;
            setIsPlaying(false);
            setPlayheadTime(0);
          }}
          onError={() => {
            pendingSeekRef.current = null;
            setAudioLoadFailed(true);
          }}
        />
      )}

      {/* Story Sub-bar: Title + Dot Progress Bar + Full data pill */}
      <div className="relative z-20 shrink-0 w-full max-w-5xl mx-auto px-6 pt-4 pb-2 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className={`font-story-display text-[16px] sm:text-[20px] font-extrabold tracking-tight ${theme.text} whitespace-nowrap`}>
            Your Talk, Wrapped
          </h1>
          <p className={`text-[14px] ${theme.muted} truncate tabular-nums font-medium`}>
            Run #{attempt.attemptNumber} · {talkConfig.name} ·{' '}
            {formatTime(attempt.metrics.duration.rawNumericValue || totalDuration)}
          </p>
        </div>

        {/* Dot Progress Bar */}
        <nav
          aria-label="Story progress"
          className="flex items-center gap-2 shrink-0"
          data-no-tap-nav="true"
        >
          {SCREEN_TITLES.map((s, idx) => {
            const isCurrent = idx === screenIndex;
            const isPast = idx < screenIndex;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setScreenIndex(idx)}
                aria-label={`Screen ${idx + 1}: ${s.label}`}
                aria-current={isCurrent ? 'step' : undefined}
                title={`${idx + 1}. ${s.label}`}
                className="p-1.5 cursor-pointer flex items-center justify-center group rounded-full"
              >
                <span
                  className={`block rounded-full transition-transform duration-200 ${
                    isCurrent
                      ? `w-8 h-3 ${theme.dotActive}`
                      : isPast
                      ? `w-3 h-3 ${theme.dotPast}`
                      : `w-3 h-3 ${theme.dotFuture} group-hover:opacity-80`
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Small "Full data" button */}
        <button
          type="button"
          onClick={onOpenFullData}
          className={`${theme.secondaryBtn} px-5 text-[14px] whitespace-nowrap shrink-0`}
        >
          Full data
        </button>
      </div>

      {/* Main Story Stage (scrollable internally so Back/Next stay pinned) */}
      <div className="relative z-10 flex-1 overflow-y-auto w-full">
        <div className="w-full max-w-4xl mx-auto px-6 py-4 sm:py-6 min-h-full flex flex-col justify-center">
        {/* Adaptive 2-Run Intentional Suppression Notice + Undo */}
        {activeIntentionalRules.length > 0 && (
          <div
            data-no-tap-nav="true"
            role="status"
            className="mb-5 space-y-2 story-pop-in"
          >
            {activeIntentionalRules.map((rule) => (
              <div
                key={rule.metricId}
                className="ds-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-[#15151C] text-[#F4F4F8] border border-white/[0.08]"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <ShieldCheck className="w-4 h-4 text-[#34D399] shrink-0" />
                  <p className="text-[14px] font-semibold text-[#F4F4F8] leading-snug">
                    {rule.message}
                  </p>
                </div>
                {onUndoIntentionalRule && (
                  <button
                    type="button"
                    onClick={() => onUndoIntentionalRule(rule.metricId)}
                    className="ds-btn-secondary px-5 text-[14px] font-bold shrink-0"
                  >
                    Undo
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* SCREEN (1): GUESS */}
        {screenIndex === 0 && (
          <section key="screen-0" className="space-y-6">
            <div className="space-y-4 max-w-3xl">
              <p className={`text-[14px] font-bold tracking-wide ${theme.kicker} story-pop-in`}>
                01. Guess
              </p>
              <StoryHeadingWords
                text="How many filler words did you use?"
                className={theme.text}
              />
              <p
                className={`text-[16px] sm:text-[20px] ${theme.muted} leading-relaxed story-pop-in`}
                style={{ animationDelay: '140ms' }}
              >
                {captions.guessCaption}
              </p>
            </div>

            {revealedGuess === null ? (
              <div
                data-no-tap-nav="true"
                className={`${theme.card} p-6 sm:p-8 max-w-2xl space-y-6 story-pop-in`}
                style={{ animationDelay: '180ms' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {[0, 2, 4, 6, 9, 12, 16].map((preset) => {
                    const selected = Number(guessInput) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGuessInput(String(preset))}
                        className={`min-h-[48px] px-5 rounded-full text-[14px] font-bold tabular-nums border transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'border-2 border-[#6366F1] bg-[#6366F1]/15 text-[#F4F4F8]'
                            : 'bg-[#1E1E28] border-white/[0.08] text-[#F4F4F8] hover:bg-[#282836]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setGuessInput((prev) =>
                          String(Math.max(0, (Number(prev) || 0) - 1))
                        )
                      }
                      aria-label="Decrease guess"
                      className="ds-btn-secondary w-12 h-12 px-0 text-[20px] font-bold"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min="0"
                      max="300"
                      value={guessInput}
                      onChange={(e) => setGuessInput(e.target.value)}
                      aria-label="Your filler count guess"
                      className="ds-input w-24 h-12 text-center font-story-display text-[20px] font-extrabold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setGuessInput((prev) =>
                          String(Math.max(0, (Number(prev) || 0) + 1))
                        )
                      }
                      aria-label="Increase guess"
                      className="ds-btn-secondary w-12 h-12 px-0 text-[20px] font-bold"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setRevealedGuess(Math.max(0, Math.round(Number(guessInput) || 0)))
                    }
                    className="ds-btn-primary px-8 text-[16px] whitespace-nowrap"
                  >
                    Reveal real number
                  </button>
                </div>
              </div>
            ) : (
              <div
                data-no-tap-nav="true"
                className={`${theme.card} p-6 sm:p-8 max-w-2xl space-y-6 story-pop-in`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
                  <div className="story-pop-in" style={{ animationDelay: '40ms' }}>
                    <span className="text-[14px] font-semibold text-[#A1A1B5] block">
                      You picked
                    </span>
                    <span className="font-story-display text-[32px] font-extrabold text-[#F4F4F8] tabular-nums mt-1 block">
                      {revealedGuess}
                    </span>
                  </div>

                  <div className="story-pop-in" style={{ animationDelay: '100ms' }}>
                    <span className="text-[14px] font-bold text-[#F4F4F8] block">
                      Real number
                    </span>
                    <span className="font-story-display text-[60px] font-extrabold text-[#F4F4F8] tabular-nums leading-none mt-1 block">
                      {animatedFillersCount}
                    </span>
                  </div>

                  <div className="story-pop-in" style={{ animationDelay: '160ms' }}>
                    <span className="text-[14px] font-semibold text-[#A1A1B5] block">
                      The gap
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-story-display text-[20px] font-extrabold tabular-nums mt-2 px-4 py-1.5 rounded-full border ${
                        guessGap === 0
                          ? STATUS_TOKENS.green.badgeClass
                          : guessGap > 0
                          ? 'bg-[#FB7185]/15 text-[#FB7185] border-[#FB7185]/30'
                          : 'bg-[#FBBF24]/15 text-[#FBBF24] border-[#FBBF24]/30'
                      }`}
                    >
                      {guessGap === 0
                        ? '0 (spot on)'
                        : guessGap > 0
                        ? `+${guessGap} more`
                        : `${Math.abs(guessGap)} fewer`}
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-[14px] text-[#A1A1B5]">
                  <span className="tabular-nums">
                    Rate: <strong className="text-[#F4F4F8]">{attempt.fillersPerMinute}/min</strong> across{' '}
                    {formatTime(attempt.metrics.duration.rawNumericValue || totalDuration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRevealedGuess(null)}
                    className="ds-btn-secondary px-5 text-[14px]"
                  >
                    Guess again
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* SCREEN (2): REPLAY */}
        {screenIndex === 1 && (
          <section key="screen-1" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <p className={`text-[14px] font-bold tracking-wide ${theme.kicker} story-pop-in`}>
                  02. Replay
                </p>
                <StoryHeadingWords
                  text="Hear your words and pauses live"
                  className={theme.text}
                />
                <p
                  className={`text-[16px] ${theme.muted} font-medium story-pop-in`}
                  style={{ animationDelay: '130ms' }}
                >
                  {captions.replayCaption}
                </p>
              </div>

              {/* Audio transport controls */}
              <div
                data-no-tap-nav="true"
                className="flex items-center gap-2 shrink-0 story-pop-in"
                style={{ animationDelay: '160ms' }}
              >
                <button
                  type="button"
                  onClick={handleToggleReplayPlay}
                  className="ds-btn-primary gap-2 px-7 text-[16px] whitespace-nowrap"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                  <span>{isPlaying ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReplayRestart}
                  aria-label="Restart replay"
                  className="ds-btn-secondary w-12 h-12 px-0"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <span className="text-[14px] font-mono font-bold text-[#F4F4F8] tabular-nums ml-1">
                  {formatTime(playheadTime)} / {formatTime(totalDuration)}
                </span>
              </div>
            </div>

            {/* Progress scrubber */}
            <div
              data-no-tap-nav="true"
              className="space-y-2 story-pop-in"
              style={{ animationDelay: '180ms' }}
            >
              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.1}
                value={Math.min(totalDuration, playheadTime)}
                onChange={(e) => handleSeekReplay(Number(e.target.value))}
                aria-label="Replay audio scrubber"
                className="w-full accent-[#22D3EE] cursor-pointer"
              />
              <div className="flex flex-wrap items-center gap-4 text-[14px] text-[#A1A1B5] font-medium">
                <span className="inline-flex items-center gap-2">
                  <span className="px-3 py-0.5 rounded-full bg-[#FBBF24]/20 border border-[#FBBF24]/40 text-[#FBBF24] font-bold">
                    filler
                  </span>
                  <span>Tap to inspect or dismiss</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="px-3 py-0.5 rounded-full bg-[#A855F7]/20 border border-[#A855F7]/40 text-[#A855F7] font-bold">
                    repeat
                  </span>
                  <span>Tap highlighted repeat</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="px-3 py-0.5 rounded-full border border-dashed border-white/20 bg-[#1E1E28] text-[#22D3EE] font-mono text-[12px] font-bold">
                    1.5s pause
                  </span>
                  <span>Tap pause over 1s</span>
                </span>
                {audioPlaybackNotice ? (
                  <span className="font-bold text-[#22D3EE] underline underline-offset-2">
                    {audioPlaybackNotice}
                  </span>
                ) : attempt.isDemo ? (
                  <span>
                    Demo session — press Play to hear spoken words live
                  </span>
                ) : !attempt.audioUrl ? (
                  <span>
                    Original audio unavailable for this saved run
                  </span>
                ) : (
                  <span>
                    Original recording ready — press Play to hear your voice
                  </span>
                )}
              </div>

              {audioLoadFailed && attempt.audioUrl && (
                <div className="pt-1">
                  <audio controls src={attempt.audioUrl} className="w-full h-10" />
                </div>
              )}
            </div>

            {/* Large-Type Audio-Synced Transcript */}
            <div
              ref={replayContainerRef}
              data-no-tap-nav="true"
              className={`${theme.card} p-6 sm:p-8 max-h-[42vh] overflow-y-auto text-[20px] sm:text-[26px] leading-[1.95] text-[#F4F4F8] font-medium story-pop-in`}
              style={{ animationDelay: '200ms' }}
            >
              {replaySegments.length === 0 ? (
                <p className="text-[16px] text-[#A1A1B5]">
                  No transcript words available for replay.
                </p>
              ) : (
                <div className="flex flex-wrap items-baseline gap-y-2">
                  {replaySegments.map((seg) => {
                    const isActive = activeSegmentKey === seg.key;

                    if (seg.type === 'pause') {
                      const gapWidthPx = Math.min(
                        220,
                        Math.max(88, Math.round(seg.duration * 46))
                      );
                      const isBubbleOpen = activeBubbleSeg?.key === seg.key;
                      return (
                        <button
                          key={seg.key}
                          type="button"
                          data-seg-key={seg.key}
                          aria-expanded={isBubbleOpen}
                          onClick={(e) => handleOpenHighlightBubble(seg, e)}
                          style={{ minWidth: `${gapWidthPx}px` }}
                          className={`inline-flex items-center justify-center mx-2 px-4 py-1 rounded-full border text-[14px] font-mono font-bold tabular-nums transition-transform cursor-pointer align-middle ${
                            isBubbleOpen || isActive
                              ? 'bg-[#6366F1]/30 border-[#6366F1] text-[#22D3EE] scale-105 ring-2 ring-[#6366F1]/50'
                              : seg.ignored
                              ? 'bg-[#34D399]/15 border-[#34D399] text-[#34D399]'
                              : 'border-dashed border-white/20 bg-[#1E1E28] text-[#A1A1B5] hover:text-[#F4F4F8] hover:bg-[#252535]'
                          }`}
                          title="Tap pause for note, Intentional, I disagree, or Ask about this"
                        >
                          {seg.ignored
                            ? `${seg.duration.toFixed(1)}s pause · intentional`
                            : `${seg.duration.toFixed(1)}s pause`}
                        </button>
                      );
                    }

                    if (seg.type === 'filler' || seg.type === 'repetition') {
                      const isBubbleOpen = activeBubbleSeg?.key === seg.key;
                      const isFiller = seg.type === 'filler';
                      return (
                        <button
                          key={seg.key}
                          type="button"
                          data-seg-key={seg.key}
                          aria-expanded={isBubbleOpen}
                          onClick={(e) => handleOpenHighlightBubble(seg, e)}
                          className={`inline-block mx-1 px-4 py-0.5 rounded-full border transition-transform cursor-pointer font-bold ${
                            isBubbleOpen || isActive
                              ? 'bg-[#6366F1]/30 border-[#6366F1] text-[#22D3EE] scale-105 ring-2 ring-[#6366F1]/50'
                              : isFiller
                              ? 'bg-[#FBBF24]/20 border-[#FBBF24]/50 text-[#FBBF24] hover:bg-[#FBBF24]/30'
                              : 'bg-[#A855F7]/20 border-[#A855F7]/50 text-[#A855F7] hover:bg-[#A855F7]/30'
                          }`}
                          title="Tap for note, actions, or Ask about this"
                        >
                          {seg.text}
                        </button>
                      );
                    }

                    return (
                      <button
                        key={seg.key}
                        type="button"
                        data-seg-key={seg.key}
                        onClick={() => {
                          setActiveBubbleSeg(null);
                          handleSeekReplay(seg.startTime);
                        }}
                        className={`inline-block mr-1.5 px-2 py-0.5 rounded-[12px] transition-transform cursor-pointer ${
                          isActive
                            ? 'bg-[#6366F1]/30 text-[#22D3EE] font-extrabold scale-105 border border-[#6366F1]'
                            : 'text-[#F4F4F8] hover:bg-white/10'
                        }`}
                      >
                        {seg.text}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Anchored Speech Bubble Popover for Tapped Highlighted Word */}
            {activeBubbleSeg && bubbleAnchorLayout && (() => {
              const savedThread = (attempt.commentThreads || []).find(
                (t) => t.id === activeBubbleSeg.threadId
              );
              const mergedReplies = [
                ...(savedThread?.replies || []).map((r) => ({
                  role: r.role,
                  content: r.content,
                })),
                ...(localBubbleReplies[activeBubbleSeg.threadId] || []).filter(
                  (loc) =>
                    !(savedThread?.replies || []).some(
                      (sr) => sr.role === loc.role && sr.content === loc.content
                    )
                ),
              ];

              return (
                <div
                  ref={bubbleRef}
                  data-no-tap-nav="true"
                  role="dialog"
                  aria-label={`Moment note for ${activeBubbleSeg.text}`}
                  style={{
                    position: 'fixed',
                    left: `${bubbleAnchorLayout.left}px`,
                    width: `${bubbleAnchorLayout.width}px`,
                    ...(bubbleAnchorLayout.placement === 'above'
                      ? { bottom: `${bubbleAnchorLayout.bottom}px` }
                      : { top: `${bubbleAnchorLayout.top}px` }),
                    zIndex: 70,
                  }}
                  className="ds-card p-4 space-y-3 story-pop-in bg-[#15151C] border border-white/10 shadow-2xl"
                >
                  {/* Speech bubble caret pointer */}
                  <span
                    aria-hidden="true"
                    style={{ left: `${bubbleAnchorLayout.caretX - 6}px` }}
                    className={`absolute w-3 h-3 rotate-45 bg-[#15151C] border-white/10 ${
                      bubbleAnchorLayout.placement === 'above'
                        ? '-bottom-[7px] border-r border-b'
                        : '-top-[7px] border-l border-t'
                    }`}
                  />

                  {/* One-line code-computed note + Close */}
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[14px] font-bold text-[#F4F4F8] leading-snug tabular-nums">
                      &ldquo;{activeBubbleSeg.note}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveBubbleSeg(null)}
                      aria-label="Close note"
                      className="p-1.5 rounded-full text-[#A1A1B5] hover:text-[#F4F4F8] hover:bg-white/10 border border-transparent hover:border-white/10 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Three buttons: Play this, Intentional, I disagree */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handlePlayMomentSnippet(
                          activeBubbleSeg.startTime,
                          activeBubbleSeg.endTime
                        )
                      }
                      className="min-h-[48px] inline-flex items-center gap-1.5 px-4 rounded-full bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white hover:brightness-110 text-[14px] font-bold cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play this</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleIntentionalAction(activeBubbleSeg)}
                      className="min-h-[48px] inline-flex items-center gap-1.5 px-4 rounded-full bg-[#1E1E28] hover:bg-[#282838] border border-white/10 text-[14px] font-bold text-[#F4F4F8] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>Intentional</span>
                    </button>

                    <button
                      type="button"
                      aria-expanded={showDisagreeReasons}
                      onClick={() => {
                        if (!showDisagreeReasons) {
                          onTrackDisagreeClick?.({
                            threadId: activeBubbleSeg.threadId,
                            metricId: getMetricIdForSegment(activeBubbleSeg),
                            note: activeBubbleSeg.note,
                          });
                        }
                        setShowDisagreeReasons((prev) => !prev);
                      }}
                      className={`min-h-[48px] inline-flex items-center gap-1.5 px-4 rounded-full border text-[14px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                        showDisagreeReasons
                          ? 'bg-[#FB7185]/20 border-[#FB7185] text-[#FB7185]'
                          : 'bg-[#1E1E28] hover:bg-[#282838] border-white/10 text-[#F4F4F8]'
                      }`}
                    >
                      <span>I disagree</span>
                    </button>
                  </div>

                  {/* Inline reason chips for I disagree */}
                  {showDisagreeReasons && (
                    <div className="p-3 rounded-[16px] bg-[#1E1E28] border border-white/10 space-y-2">
                      <p className="text-[14px] font-semibold text-[#A1A1B5]">
                        Pick a reason:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(activeBubbleSeg.type === 'pause'
                          ? PAUSE_DISAGREE_REASONS
                          : REPLAY_DISAGREE_REASONS
                        ).map((reason) => (
                          <button
                            key={reason}
                            type="button"
                            onClick={() =>
                              handleDisagreeReasonSelect(activeBubbleSeg, reason)
                            }
                            className="min-h-[48px] px-4 rounded-full bg-[#15151C] hover:bg-[#252535] border border-white/10 text-[14px] font-semibold text-[#F4F4F8] cursor-pointer whitespace-nowrap"
                          >
                            {reason}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {resolvedStatusText && (
                    <div className={`text-[14px] font-bold rounded-[16px] px-3 py-2 border flex items-center gap-2 ${STATUS_TOKENS.green.badgeClass}`}>
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{resolvedStatusText}</span>
                    </div>
                  )}

                  {/* Grounded <40-word answers */}
                  {mergedReplies.length > 0 && (
                    <div className="max-h-28 overflow-y-auto space-y-2 pt-2 border-t border-white/10">
                      {mergedReplies.map((msg, idx) => (
                        <div
                          key={idx}
                          className={`text-[14px] leading-relaxed px-3 py-2 rounded-[16px] border ${
                            msg.role === 'user'
                              ? 'bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white ml-4 font-semibold border-transparent'
                              : 'bg-[#1E1E28] border-white/10 text-[#F4F4F8] mr-2'
                          }`}
                        >
                          {msg.content}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Ask about this */}
                  <form
                    onSubmit={(e) => handleAskWordSubmit(e, activeBubbleSeg)}
                    className="flex items-center gap-2 pt-2 border-t border-white/10"
                  >
                    <input
                      type="text"
                      value={askWordInput}
                      onChange={(e) => setAskWordInput(e.target.value)}
                      placeholder="Ask about this..."
                      aria-label="Ask about this"
                      className="ds-input flex-1 min-w-0 rounded-full px-4 py-2 text-[14px]"
                    />
                    <button
                      type="submit"
                      disabled={askWordLoading || !askWordInput.trim()}
                      aria-label="Send question about this word"
                      className="w-12 h-12 rounded-full bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white hover:brightness-110 disabled:opacity-45 cursor-pointer shrink-0 flex items-center justify-center shadow-sm"
                    >
                      {askWordLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </form>

                  {askWordError && (
                    <p className="text-[14px] text-[#FB7185] font-semibold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{askWordError}</span>
                    </p>
                  )}
                </div>
              );
            })()}
          </section>
        )}

        {/* SCREEN (3): SAY IT CLEANER (Deep Green #12372A) */}
        {screenIndex === 2 && (
          <section key="screen-2" className="space-y-6">
            <div className="space-y-2 max-w-3xl">
              <p className={`text-[14px] font-bold tracking-wide ${theme.kicker} story-pop-in`}>
                03. Say it cleaner
              </p>
              <StoryHeadingWords
                text="Your 2 heaviest filler lines, cleaned up"
                className={theme.text}
              />
              <p
                className={`text-[16px] ${theme.muted} story-pop-in`}
                style={{ animationDelay: '130ms' }}
              >
                {captions.cleanerCaption}
              </p>
            </div>

            {cleanerLines.length === 0 ? (
              <div className={`${theme.card} p-6 text-[16px] text-[#A1A1B5]`}>
                No lines detected in this transcript.
              </div>
            ) : (
              <div data-no-tap-nav="true" className="space-y-4">
                {cleanerLines.map((line, idx) => {
                  const redo = lineRedos[line.id];
                  const isBusyElsewhere =
                    activeRecordingLineIdRef.current !== null &&
                    activeRecordingLineIdRef.current !== line.id;

                  return (
                    <div
                      key={line.id}
                      className={`${theme.card} p-6 space-y-4 story-pop-in`}
                      style={{ animationDelay: `${160 + idx * 80}ms` }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                        <span className="font-bold text-[#F4F4F8] tabular-nums">
                          Line {idx + 1} · {line.fillersCount}{' '}
                          {line.fillersCount === 1 ? 'filler' : 'fillers'} ·{' '}
                          {line.pausesCount}{' '}
                          {line.pausesCount === 1 ? 'pause' : 'pauses'} (&gt;1s)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* You said */}
                        <div className="ds-subcard p-4 space-y-2 border-white/10">
                          <span className="text-[14px] font-bold text-[#A1A1B5] block">
                            You said
                          </span>
                          <p className="text-[16px] text-[#F4F4F8] leading-relaxed">
                            {renderLineWithFillerBubbles(line)}
                          </p>
                        </div>

                        {/* Try this */}
                        <div className="rounded-[16px] bg-[#34D399]/10 border border-[#34D399]/40 p-4 space-y-2">
                          <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#34D399]">
                            <Check className="w-4 h-4" />
                            <span>Try this</span>
                          </span>
                          <p className="text-[16px] text-[#F4F4F8] font-semibold leading-relaxed">
                            {line.tryThisText}
                          </p>
                        </div>
                      </div>

                      {/* Record this line control & before/after results */}
                      {redo?.isTranscribing ? (
                        <div className="flex items-center gap-3 p-4 rounded-[16px] bg-[#1E1E28] border border-white/10 text-[14px] font-semibold text-[#F4F4F8]">
                          <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0" />
                          <span>
                            {redo.transcribeStage || 'Transcribing your line with Gemini...'}
                          </span>
                        </div>
                      ) : redo?.isRecording ? (
                        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-[16px] bg-[#1E1E28] border border-[#FB7185] text-[#F4F4F8]">
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[16px] font-extrabold tabular-nums text-[#FB7185]">
                              {formatTime(redo.elapsedSeconds)}
                            </span>
                            <div className="w-28 h-3 rounded-full bg-[#15151C] border border-white/10 overflow-hidden">
                              <div
                                style={{ width: `${Math.max(6, redo.volumeLevel)}%` }}
                                className="h-full bg-gradient-to-r from-[#FB7185] to-[#E11D48] transition-all duration-75"
                              />
                            </div>
                            <span className="text-[14px] font-bold text-[#FB7185]">Recording line...</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleStopLineRecording(line.id)}
                            className="min-h-[48px] px-6 rounded-full bg-gradient-to-r from-[#FB7185] to-[#E11D48] text-white hover:brightness-110 font-bold gap-2 text-[14px] whitespace-nowrap inline-flex items-center justify-center cursor-pointer shadow-sm"
                          >
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span>Stop &amp; score</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <button
                            type="button"
                            disabled={isBusyElsewhere}
                            onClick={() => handleStartLineRecording(line.id)}
                            className="ds-btn-primary gap-2 px-6 text-[16px] whitespace-nowrap"
                          >
                            <Mic className="w-4 h-4 text-[#22D3EE]" />
                            <span>
                              {redo?.afterResult ? 'Record this line again' : 'Record this line'}
                            </span>
                          </button>

                          {redo?.afterAudioUrl && (
                            <audio controls src={redo.afterAudioUrl} className="h-10 max-w-xs" />
                          )}
                        </div>
                      )}

                      {redo?.error && (
                        <div className="p-4 rounded-[16px] bg-[#FB7185]/10 border border-[#FB7185]/40 text-[#FB7185] text-[14px] font-semibold flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{redo.error}</span>
                          </span>
                          {redo.lastBlob && (
                            <button
                              type="button"
                              onClick={() => processLineBlob(line.id, redo.lastBlob!)}
                              className="ds-btn-primary px-4 text-[14px] shrink-0"
                            >
                              Retry
                            </button>
                          )}
                        </div>
                      )}

                      {redo?.afterResult && (
                        <div className="ds-subcard p-4 space-y-3 border-white/10">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[14px]">
                            <div
                              className={`flex items-center justify-between gap-2 px-4 py-3 rounded-[16px] border ${
                                redo.afterResult.fillersCount <= line.fillersCount
                                  ? STATUS_TOKENS.green.badgeClass
                                  : STATUS_TOKENS.red.badgeClass
                              }`}
                            >
                              <span className="font-semibold">Fillers (before → after)</span>
                              <span className="font-story-display text-[16px] font-extrabold tabular-nums">
                                {line.fillersCount} → {redo.afterResult.fillersCount}
                              </span>
                            </div>

                            <div
                              className={`flex items-center justify-between gap-2 px-4 py-3 rounded-[16px] border ${
                                redo.afterResult.totalLongPauses <= line.pausesCount
                                  ? STATUS_TOKENS.green.badgeClass
                                  : STATUS_TOKENS.red.badgeClass
                              }`}
                            >
                              <span className="font-semibold">Pauses &gt;1s (before → after)</span>
                              <span className="font-story-display text-[16px] font-extrabold tabular-nums">
                                {line.pausesCount} → {redo.afterResult.totalLongPauses}
                              </span>
                            </div>
                          </div>
                          <p className="text-[14px] text-[#A1A1B5]">
                            <strong className="text-[#F4F4F8]">Heard:</strong> &ldquo;
                            {redo.afterResult.transcript}&rdquo;
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* SCREEN (4): YOUR MISSION (Yellow #FFD23F) */}
        {screenIndex === 3 && (
          <section key="screen-3" className="space-y-6">
            <div className="space-y-2 max-w-3xl">
              <p className={`text-[14px] font-bold tracking-wide ${theme.kicker} story-pop-in`}>
                04. Your mission
              </p>
              <StoryHeadingWords
                text={`Pick one focus for Run #${attempt.attemptNumber + 1}`}
                className={theme.text}
              />
              <p
                className={`text-[16px] ${theme.muted} font-medium story-pop-in`}
                style={{ animationDelay: '130ms' }}
              >
                {captions.missionCaption}
              </p>
            </div>

            <div data-no-tap-nav="true" className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {missionOptions.map((opt, idx) => {
                const breakdown = getCoachingMetricBreakdown(attempt, opt.metricId);
                const isSelected = Boolean(
                  attempt.nextRunGoal &&
                    !attempt.nextRunGoal.isCustomText &&
                    (attempt.nextRunGoal.id === opt.id ||
                      attempt.nextRunGoal.metricId === opt.metricId)
                );

                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSaveNextRunGoal?.(opt)}
                    className={`text-left rounded-[16px] p-6 transition-colors cursor-pointer flex flex-col justify-between gap-4 min-h-[180px] story-pop-in ${
                      isSelected
                        ? 'bg-[#6366F1]/15 border-2 border-[#6366F1] text-[#F4F4F8] shadow-sm'
                        : 'bg-[#15151C] text-[#F4F4F8] border border-white/10 hover:bg-[#1E1E28]'
                    }`}
                    style={{ animationDelay: `${160 + idx * 60}ms` }}
                  >
                    <div className="space-y-2">
                      <div
                        className={`flex items-center justify-between gap-2 text-[14px] font-semibold ${
                          isSelected ? 'text-[#22D3EE]' : 'text-[#A1A1B5]'
                        }`}
                      >
                        <span>
                          Focus {idx + 1} · {breakdown?.metricName || opt.metricId}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 font-bold text-[#22D3EE]">
                            <Check className="w-4 h-4" />
                            Chosen
                          </span>
                        )}
                      </div>
                      <div className="font-story-display text-[20px] font-extrabold leading-snug">
                        {opt.label}
                      </div>
                    </div>

                    {breakdown && (
                      <p
                        className={`text-[14px] tabular-nums pt-3 border-t ${
                          isSelected
                            ? 'text-[#A1A1B5] border-white/10'
                            : 'text-[#A1A1B5] border-white/10'
                        }`}
                      >
                        Now: {breakdown.measured}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Or type your own mission */}
            <form
              data-no-tap-nav="true"
              onSubmit={handleSaveCustomMission}
              className={`${theme.card} p-4 sm:p-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-4 story-pop-in`}
              style={{ animationDelay: '320ms' }}
            >
              <input
                type="text"
                value={customMissionText}
                onChange={(e) => setCustomMissionText(e.target.value)}
                placeholder="Or type your own mission for next run..."
                aria-label="Custom mission"
                className="ds-input flex-1 px-4 py-3 text-[16px]"
              />
              <button
                type="submit"
                disabled={!customMissionText.trim()}
                className="ds-btn-primary px-6 text-[16px] whitespace-nowrap shrink-0"
              >
                {attempt.nextRunGoal?.isCustomText &&
                attempt.nextRunGoal.label === customMissionText.trim()
                  ? 'Saved custom mission'
                  : 'Save custom mission'}
              </button>
            </form>
          </section>
        )}

        {/* SCREEN (5): PROGRESS (Ink #14141A) */}
        {screenIndex === 4 && (
          <section key="screen-4" className="space-y-6">
            <div className="space-y-2 max-w-3xl">
              <p className={`text-[14px] font-bold tracking-wide ${theme.kicker} story-pop-in`}>
                05. Progress
              </p>
              <StoryHeadingWords
                text="Filler rate per minute across runs"
                className={theme.text}
              />
              <p
                className={`text-[16px] ${theme.muted} story-pop-in`}
                style={{ animationDelay: '130ms' }}
              >
                {captions.progressCaption}
              </p>
            </div>

            <div
              data-no-tap-nav="true"
              className={`${theme.card} p-6 space-y-5 story-pop-in`}
              style={{ animationDelay: '180ms' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                <span className="inline-flex items-center gap-2 font-bold text-[#F4F4F8]">
                  <BarChart2 className="w-4 h-4 text-[#22D3EE]" />
                  <span>Filler words per minute (/min) — labelled directly below</span>
                </span>
              </div>

              {/* SVG Line Chart: Gradient line indigo to cyan, Cyan current run, Grey previous runs */}
              <div className="w-full overflow-x-auto">
                <div className="min-w-[520px]">
                  <svg
                    viewBox={`0 0 ${progressChart.width} ${progressChart.height}`}
                    className="w-full h-auto overflow-visible"
                    role="img"
                    aria-label="Filler rate per minute across runs"
                  >
                    <defs>
                      <linearGradient id="storyProgressGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#6366F1" />
                        <stop offset="100%" stopColor="#22D3EE" />
                      </linearGradient>
                    </defs>

                    {/* Gridlines */}
                    {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                      const y =
                        progressChart.pad.top + progressChart.innerH * (1 - pct);
                      const val = (progressChart.maxY * pct).toFixed(1);
                      return (
                        <g key={i}>
                          <line
                            x1={progressChart.pad.left}
                            y1={y}
                            x2={progressChart.width - progressChart.pad.right}
                            y2={y}
                            stroke="rgba(255, 255, 255, 0.08)"
                            strokeDasharray="4 4"
                          />
                          <text
                            x={progressChart.pad.left - 10}
                            y={y + 4}
                            textAnchor="end"
                            fill="#A1A1B5"
                            fontSize="12"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}

                    {/* Target threshold line with direct label */}
                    <line
                      x1={progressChart.pad.left}
                      y1={progressChart.targetY}
                      x2={progressChart.width - progressChart.pad.right}
                      y2={progressChart.targetY}
                      stroke="#34D399"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                    />
                    <text
                      x={progressChart.width - progressChart.pad.right}
                      y={progressChart.targetY - 6}
                      textAnchor="end"
                      fill="#34D399"
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      Target ≤ {talkConfig.targetFillersPerMin}/min
                    </text>

                    {/* Gradient trend line connecting comparable runs */}
                    {progressChart.comparablePathD && (
                      <path
                        d={progressChart.comparablePathD}
                        fill="none"
                        stroke="url(#storyProgressGrad)"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}

                    {/* All Run Points: Cyan = Current, Grey = Previous, Direct labels */}
                    {progressChart.coords.map((pt) => {
                      const isCurrent = pt.attempt.id === attempt.id;
                      return (
                        <g key={pt.attempt.id}>
                          {pt.isShort ? (
                            <>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="6"
                                fill="#1E1E28"
                                stroke="#64748B"
                                strokeWidth="2"
                              />
                              <text
                                x={pt.x}
                                y={pt.y - 12}
                                textAnchor="middle"
                                fill="#64748B"
                                fontSize="12"
                                fontFamily="JetBrains Mono, monospace"
                                fontWeight="600"
                              >
                                {pt.fillerRate}/min
                              </text>
                              <text
                                x={pt.x}
                                y={progressChart.height - 26}
                                textAnchor="middle"
                                fill="#64748B"
                                fontSize="12"
                                fontWeight="600"
                              >
                                {isCurrent ? `Run #${pt.attempt.attemptNumber} (Current)` : `Run #${pt.attempt.attemptNumber}`}
                              </text>
                              <text
                                x={pt.x}
                                y={progressChart.height - 13}
                                textAnchor="middle"
                                fill="#FB7185"
                                fontSize="10"
                                fontWeight="700"
                              >
                                <tspan x={pt.x} dy="0">
                                  short run,
                                </tspan>
                                <tspan x={pt.x} dy="11">
                                  not comparable
                                </tspan>
                              </text>
                            </>
                          ) : (
                            <>
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isCurrent ? 8 : 6}
                                fill={isCurrent ? '#22D3EE' : '#64748B'}
                                stroke="#15151C"
                                strokeWidth="2"
                              />
                              <text
                                x={pt.x}
                                y={pt.y - 14}
                                textAnchor="middle"
                                fill={isCurrent ? '#22D3EE' : '#F4F4F8'}
                                fontSize="13"
                                fontWeight="700"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {pt.fillerRate}/min
                              </text>
                              <text
                                x={pt.x}
                                y={progressChart.height - 18}
                                textAnchor="middle"
                                fill={isCurrent ? '#22D3EE' : '#A1A1B5'}
                                fontSize="12"
                                fontWeight={isCurrent ? '800' : '600'}
                              >
                                {isCurrent ? `Run #${pt.attempt.attemptNumber} (Current)` : `Run #${pt.attempt.attemptNumber}`}
                              </text>
                            </>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                <span className="text-[14px] text-[#A1A1B5]">
                  {attempt.nextRunGoal
                    ? `Next mission: ${attempt.nextRunGoal.label}`
                    : 'Ready for another run whenever you are.'}
                </span>

                <button
                  type="button"
                  onClick={onPracticeAgain}
                  className="ds-btn-primary gap-2 px-6 text-[16px] whitespace-nowrap"
                >
                  <PlayCircle className="w-4 h-4 text-white" />
                  <span>Practise Again</span>
                </button>
              </div>
            </div>
          </section>
        )}
        </div>
      </div>

      {/* Bottom Story Navigation: Big rounded Back / Next + Screen Hint (right-padded clear of floating coach button) */}
      <div
        data-no-tap-nav="true"
        className={`relative z-20 shrink-0 w-full max-w-5xl mx-auto pl-6 pr-24 sm:pr-28 pb-4 pt-3 flex items-center justify-between gap-4 border-t ${theme.borderSubtle}`}
      >
        <button
          type="button"
          onClick={() => setScreenIndex((prev) => Math.max(0, prev - 1))}
          disabled={screenIndex === 0}
          className={`${theme.secondaryBtn} gap-2 px-6 text-[14px] whitespace-nowrap shrink-0`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <span className={`hidden sm:inline text-[14px] font-medium ${theme.muted} tabular-nums`}>
          {screenIndex + 1} / {SCREEN_TITLES.length} · Tap or use arrow keys
        </span>

        {screenIndex < SCREEN_TITLES.length - 1 ? (
          <button
            type="button"
            onClick={() =>
              setScreenIndex((prev) => Math.min(SCREEN_TITLES.length - 1, prev + 1))
            }
            className={`${theme.primaryBtn} gap-2 px-8 text-[16px] whitespace-nowrap shrink-0`}
          >
            <span>Next</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenFullData}
            className={`${theme.secondaryBtn} gap-2 px-6 text-[14px] whitespace-nowrap shrink-0`}
          >
            <span>Full data</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
