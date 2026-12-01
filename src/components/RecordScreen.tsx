import React, { useState, useEffect, useRef } from 'react';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { ErrorNotice, PreliminaryAudioInsights } from '../types/speech';
import {
  Mic,
  Square,
  AlertCircle,
  ArrowLeft,
  Loader2,
  Sparkles,
  Volume2,
  WifiOff,
  MicOff,
  CheckCircle2,
  Clock,
  Activity,
  Wind,
  RefreshCw,
  XCircle,
  MessageCircle,
} from 'lucide-react';

const SELF_FEELING_OPTIONS: { label: string; reaction: string }[] = [
  {
    label: 'Steady & clear',
    reaction: 'Great baseline — we will verify your pace and vocal emphasis against the target.',
  },
  {
    label: 'A bit rushed',
    reaction: 'Self-awareness is half the battle — we will check your WPM and natural pause spacing.',
  },
  {
    label: 'Too many pauses',
    reaction: 'Remember: brief pauses (< 2s) often sound deliberate to listeners rather than awkward.',
  },
  {
    label: 'Strong finish',
    reaction: 'Ending with vocal energy leaves a lasting impression — checking your emphasis peaks now.',
  },
];

const STAGE_INSIGHTS = [
  'Pauses between 0.5s and 1.5s give your audience time to absorb key ideas — they boost perceived confidence.',
  'Varying pitch by even 15–20 Hz on key phrases keeps listeners engaged twice as well as flat delivery.',
  'Replacing a single filler ("um" / "like") with a silent half-second breath immediately sharpens authority.',
  'The ideal presentation pace sits around 125–150 WPM — fast enough for momentum, slow enough for clarity.',
  'Opening and closing sentences carry the highest recall; intentional slow-downs there pay off most.',
];

const ANALYSIS_STEPS = [
  { id: 1, label: 'Acoustic & Pause Scan', detail: 'Reading waveform, silence gaps & vocal energy' },
  { id: 2, label: 'Verbatim Speech-to-Text', detail: 'Preserving fillers & exact word timing' },
  { id: 3, label: 'Metric & Filler Scoring', detail: 'Computing pace, repetitions & target match' },
  { id: 4, label: 'Tailored AI Coaching', detail: 'Reviewing clarity & personalizing feedback' },
] as const;

interface RecordScreenProps {
  participantId: string;
  talkConfig: TalkTypeConfig;
  onRecordingComplete: (audioBlob: Blob) => void;
  onCancel: () => void;
  onTryDemo?: () => void;
  isAnalysing: boolean;
  analysisStage: string;
  analysisStep?: 1 | 2 | 3 | 4;
  preliminaryInsights?: PreliminaryAudioInsights | null;
  selfFeeling?: string | null;
  onSelectSelfFeeling?: (feeling: string) => void;
  onCancelAnalysis?: () => void;
  analysisError: ErrorNotice | null;
  onClearError: () => void;
  onRetryTranscription?: () => void;
}

export const RecordScreen: React.FC<RecordScreenProps> = ({
  participantId,
  talkConfig,
  onRecordingComplete,
  onCancel,
  onTryDemo,
  isAnalysing,
  analysisStage,
  analysisStep = 1,
  preliminaryInsights = null,
  selfFeeling = null,
  onSelectSelfFeeling,
  onCancelAnalysis,
  analysisError,
  onClearError,
  onRetryTranscription,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [volumeLevel, setVolumeLevel] = useState(0); // 0 to 100
  const [micError, setMicError] = useState<ErrorNotice | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [activeWaitTab, setActiveWaitTab] = useState<'reflect' | 'breathe'>('reflect');
  const [breathTick, setBreathTick] = useState(0);
  const [insightIdx, setInsightIdx] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isStoppingRef = useRef(false);
  const stopFallbackTimerRef = useRef<number | null>(null);

  // Clean up Web Audio and media stream on unmount
  useEffect(() => {
    return () => {
      cleanupTimersAndAudio();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Track elapsed wait time & breathing pacer while AI analyses audio
  useEffect(() => {
    if (!isAnalysing) {
      setWaitSeconds(0);
      setBreathTick(0);
      return;
    }
    const timer = window.setInterval(() => {
      setWaitSeconds((s) => s + 1);
      setBreathTick((b) => (b + 1) % 10); // 0..3 inhale (4s), 4..5 hold (2s), 6..9 exhale (4s)
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isAnalysing]);

  const cleanupTimersAndAudio = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (stopFallbackTimerRef.current) {
      clearTimeout(stopFallbackTimerRef.current);
      stopFallbackTimerRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const startLiveVolumeMeter = (stream: MediaStream) => {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    const audioCtx = new AudioContextClass();
    audioCtxRef.current = audioCtx;
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.5;
    analyserRef.current = analyser;

    const source = audioCtx.createMediaStreamSource(stream);
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const updateVolume = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteFrequencyData(dataArray);

      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i];
      }
      const avg = sum / dataArray.length;
      const level = Math.min(100, Math.round((avg / 128) * 100));
      setVolumeLevel(level);

      animFrameRef.current = requestAnimationFrame(updateVolume);
    };

    updateVolume();
  };

  const finalizeRecording = (mimeType: string) => {
    if (stopFallbackTimerRef.current) {
      clearTimeout(stopFallbackTimerRef.current);
      stopFallbackTimerRef.current = null;
    }
    const chunks = audioChunksRef.current;
    cleanupTimersAndAudio();
    mediaRecorderRef.current = null;
    isStoppingRef.current = false;
    setVolumeLevel(0);
    setIsRecording(false);

    const finalBlob = new Blob(chunks, { type: mimeType });
    if (finalBlob.size === 0) {
      setMicError({
        kind: 'no_audio_detected',
        title: 'No Audio Detected',
        whatHappened: 'Your microphone did not capture any audio data during this recording.',
        nextStep:
          'Check that your microphone is unmuted in your system settings and try recording again, or try the Demo Session without a microphone.',
      });
      return;
    }

    onRecordingComplete(finalBlob);
  };

  const handleStartRecording = async () => {
    if (isRecording) return;
    setMicError(null);
    onClearError();
    audioChunksRef.current = [];
    isStoppingRef.current = false;

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Audio recording is not supported in this browser.');
      }
      if (typeof MediaRecorder === 'undefined') {
        throw new Error('MediaRecorder is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const supportedType = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type));

      const mediaRecorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);
      const actualMimeType = mediaRecorder.mimeType || supportedType || 'audio/webm';
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onerror = () => {
        cleanupTimersAndAudio();
        mediaRecorderRef.current = null;
        isStoppingRef.current = false;
        setVolumeLevel(0);
        setIsRecording(false);
        setMicError({
          kind: 'no_audio_detected',
          title: 'Recording Interrupted',
          whatHappened: 'Your browser stopped receiving audio from the microphone.',
          nextStep:
            'Make sure no other app is using your microphone, then tap Start again or upload an audio file.',
        });
      };

      mediaRecorder.onstop = () => {
        finalizeRecording(actualMimeType);
      };

      mediaRecorder.start(250);
      setIsRecording(true);
      setElapsedSeconds(0);

      startLiveVolumeMeter(stream);

      timerIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error('Microphone access failed:', err);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setMicError({
          kind: 'mic_permission_denied',
          title: 'Microphone Permission Denied',
          whatHappened: 'Your browser blocked access to the microphone.',
          nextStep:
            'Click the camera/lock icon in your browser address bar, allow Microphone access, and tap Start again — or upload an audio file or try the Demo Session.',
        });
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setMicError({
          kind: 'no_audio_detected',
          title: 'No Microphone Found',
          whatHappened: 'No active microphone input device was detected on your device.',
          nextStep:
            'Plug in or enable a microphone, upload a pre-recorded audio file, or use Try a Demo Session.',
        });
      } else {
        setMicError({
          kind: 'general',
          title: 'Could Not Start Microphone',
          whatHappened: err?.message || 'Microphone initialization failed.',
          nextStep:
            'Refresh the page, check browser microphone permissions, or upload an audio file instead.',
        });
      }
      setIsRecording(false);
      cleanupTimersAndAudio();
    }
  };

  const handleStopRecording = () => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      const mimeType = recorder.mimeType || 'audio/webm';
      try {
        if (recorder.state === 'recording') {
          recorder.requestData();
        }
      } catch {
        // ignore if requestData is unsupported
      }

      stopFallbackTimerRef.current = window.setTimeout(() => {
        if (isStoppingRef.current) {
          finalizeRecording(mimeType);
        }
      }, 1500);

      try {
        recorder.stop();
      } catch {
        finalizeRecording(mimeType);
      }
    } else {
      finalizeRecording(recorder?.mimeType || 'audio/webm');
    }
  };

  if (isAnalysing) {
    const selectedFeelingObj = SELF_FEELING_OPTIONS.find(
      (o) => o.label === selfFeeling
    );
    const breathPhase =
      breathTick < 4 ? 'Inhale slowly (4s)' : breathTick < 6 ? 'Hold gently (2s)' : 'Exhale & relax (4s)';
    const breathScale =
      breathTick < 4 ? 'scale-110' : breathTick < 6 ? 'scale-110' : 'scale-90';
    const previewPeaks =
      preliminaryInsights?.waveformPeaks && preliminaryInsights.waveformPeaks.length > 0
        ? preliminaryInsights.waveformPeaks.slice(0, 36)
        : [];

    return (
      <div className="max-w-xl mx-auto py-8 sm:py-12 px-4 space-y-5 animate-in fade-in duration-300">
        <div className="bg-white/92 dark:bg-stone-900/90 rounded-3xl p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-sm space-y-5">
          {/* Header with elapsed timer & live active status */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
                <Loader2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400 animate-spin" />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold text-stone-900 dark:text-stone-100 tracking-tight">
                  Analysing your speech
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {analysisStage || 'Processing audio and generating feedback...'}
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-xs font-mono font-bold text-stone-600 dark:text-stone-300">
              <Clock className="w-3.5 h-3.5 text-indigo-500" />
              <span>{waitSeconds}s</span>
            </span>
          </div>

          {/* HAI Principle 1: Transparent 4-Step Pipeline Progress */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ANALYSIS_STEPS.map((step) => {
              const isDone = analysisStep > step.id;
              const isActive = analysisStep === step.id;
              return (
                <div
                  key={step.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-2xl border text-left transition-colors ${
                    isDone
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                      : isActive
                      ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800'
                      : 'bg-stone-50/70 dark:bg-stone-800/40 border-stone-200/70 dark:border-stone-800 opacity-65'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : isActive ? (
                      <Loader2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 animate-spin" />
                    ) : (
                      <span className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-stone-300 dark:border-stone-600 text-[10px] font-bold text-stone-500">
                        {step.id}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-stone-800 dark:text-stone-100">
                      {step.label}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-tight">
                      {step.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* HAI Principle 2: Early Local Acoustic Preview (instant value while Gemini works) */}
          {preliminaryInsights && (
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  <Activity className="w-3.5 h-3.5" />
                  <span>Early Acoustic Scan Ready</span>
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-stone-700 dark:text-stone-200">
                  <span className="px-2 py-0.5 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
                    Duration: {formatTime(Math.round(preliminaryInsights.durationSeconds))}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
                    Pauses (&gt;0.5s): {preliminaryInsights.pausesCount}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700">
                    Vocal Energy: {preliminaryInsights.vocalDynamicScore}/100
                  </span>
                </div>
              </div>

              {previewPeaks.length > 0 && (
                <div
                  aria-label="Recorded voice waveform preview"
                  className="h-9 flex items-center gap-0.5 px-1"
                >
                  {previewPeaks.map((peak, idx) => {
                    const heightPct = Math.max(14, Math.min(100, Math.round(peak * 100)));
                    return (
                      <div
                        key={idx}
                        style={{ height: `${heightPct}%` }}
                        className={`flex-1 rounded-full transition-all duration-300 ${
                          idx % 3 === (waitSeconds % 3)
                            ? 'bg-indigo-500 dark:bg-indigo-400'
                            : 'bg-indigo-300/80 dark:bg-indigo-700/80'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* HAI Principle 3: Interactive Co-Reflection & Stage Reset (keeps wait engaging) */}
          <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>While AI Listens — Interactive Check-In</span>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-full bg-white dark:bg-stone-900 border border-indigo-200 dark:border-indigo-800">
                <button
                  type="button"
                  onClick={() => setActiveWaitTab('reflect')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                    activeWaitTab === 'reflect'
                      ? 'bg-indigo-600 text-white'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
                  }`}
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>Quick Self-Check</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWaitTab('breathe')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                    activeWaitTab === 'breathe'
                      ? 'bg-indigo-600 text-white'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
                  }`}
                >
                  <Wind className="w-3 h-3" />
                  <span>Breath Reset</span>
                </button>
              </div>
            </div>

            {activeWaitTab === 'reflect' ? (
              <div className="space-y-3 text-left">
                <div>
                  <p className="text-xs font-bold text-stone-800 dark:text-stone-100 mb-2">
                    How did that take feel to you? (We&apos;ll compare your take with the AI score)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SELF_FEELING_OPTIONS.map((option) => {
                      const active = selfFeeling === option.label;
                      return (
                        <button
                          key={option.label}
                          type="button"
                          onClick={() => onSelectSelfFeeling?.(option.label)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                              : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-indigo-400'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  {selectedFeelingObj && (
                    <p className="mt-2 text-xs text-indigo-800 dark:text-indigo-200 bg-white/80 dark:bg-stone-900/80 px-3 py-2 rounded-xl border border-indigo-200/70 dark:border-indigo-800">
                      {selectedFeelingObj.reaction}
                    </p>
                  )}
                </div>

                {/* Interactive Stage Insight Switcher */}
                <div className="pt-2.5 border-t border-indigo-200/70 dark:border-indigo-800/70 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      {talkConfig.name} Delivery Insight ({insightIdx + 1}/{STAGE_INSIGHTS.length})
                    </span>
                    <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                      {STAGE_INSIGHTS[insightIdx]}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setInsightIdx((prev) => (prev + 1) % STAGE_INSIGHTS.length)
                    }
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white dark:bg-stone-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Next</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-3 flex flex-col items-center text-center space-y-3">
                <div
                  className={`w-20 h-20 rounded-full bg-indigo-600/15 dark:bg-indigo-400/20 border-2 border-indigo-500 flex items-center justify-center transition-transform duration-1000 ${breathScale}`}
                >
                  <Wind className="w-7 h-7 text-indigo-600 dark:text-indigo-300" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-indigo-900 dark:text-indigo-100">
                    {breathPhase}
                  </p>
                  <p className="text-[11px] text-stone-600 dark:text-stone-400 mt-0.5">
                    Speakers who take one calm breath before reviewing feedback perform better on take 2.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* HAI Principle 4: User Agency — Cancel / Abort AI Wait Without Losing Audio */}
          {onCancelAnalysis && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-stone-500 dark:text-stone-400">
                Your recording is safe locally while AI processes.
              </span>
              <button
                type="button"
                onClick={onCancelAnalysis}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5 text-rose-500" />
                <span>Cancel &amp; Keep Audio</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isOverTarget = elapsedSeconds > talkConfig.durationRange[1];
  const activeNotice = micError || analysisError;

  return (
    <div className="max-w-xl mx-auto px-4 py-8 space-y-8 animate-in fade-in duration-200">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={isRecording}
          className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors disabled:opacity-30 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Change format</span>
        </button>

        <div className="flex items-center gap-2">
          {participantId.trim() && (
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
              {participantId.trim()}
            </span>
          )}
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
            {talkConfig.name} (Target: {formatTime(talkConfig.targetDurationSeconds)})
          </span>
        </div>
      </div>

      {/* Main Recording Workspace */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-8 sm:p-10 border border-stone-200 dark:border-stone-800 shadow-sm text-center space-y-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500 block mb-1">
            {isRecording ? 'Recording in progress' : 'Ready to record'}
          </span>
          <div
            className={`text-6xl sm:text-7xl font-extrabold font-mono tracking-tight transition-colors ${
              isRecording
                ? isOverTarget
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-stone-900 dark:text-stone-50'
                : 'text-stone-400 dark:text-stone-600'
            }`}
          >
            {formatTime(elapsedSeconds)}
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400 mt-2">
            Target: <strong>{formatTime(talkConfig.targetDurationSeconds)}</strong> (Window: {formatTime(talkConfig.durationRange[0])}–{formatTime(talkConfig.durationRange[1])})
          </p>
        </div>

        {/* Big Round Mic Button */}
        <div className="flex flex-col items-center justify-center">
          <div className="relative">
            {isRecording && (
              <>
                <div
                  className="pointer-events-none absolute inset-0 rounded-full bg-rose-500 animate-ping opacity-25"
                  style={{ transform: `scale(${1 + volumeLevel * 0.005})` }}
                />
                <div className="pointer-events-none absolute -inset-3 rounded-full border-2 border-rose-500/40 animate-pulse" />
              </>
            )}

            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white flex flex-col items-center justify-center shadow-lg hover:shadow-xl transition-all transform active:scale-95 cursor-pointer group"
              >
                <Mic className="w-10 h-10 group-hover:scale-110 transition-transform mb-1" />
                <span className="text-xs font-bold uppercase tracking-wider">Start</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="relative z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex flex-col items-center justify-center shadow-lg hover:shadow-xl transition-all transform active:scale-95 cursor-pointer group"
              >
                <Square className="w-9 h-9 fill-current group-hover:scale-110 transition-transform mb-1" />
                <span className="text-xs font-bold uppercase tracking-wider">Stop</span>
              </button>
            )}
          </div>

          <p className="text-xs font-semibold text-stone-500 dark:text-stone-400 mt-4">
            {isRecording
              ? 'Speaking... Tap Stop when finished.'
              : 'Tap to start speaking your presentation.'}
          </p>
        </div>

        {/* Live Volume Bar */}
        <div className="max-w-xs mx-auto space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-stone-400 dark:text-stone-500">
            <span className="flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5" />
              <span>Mic Input Level</span>
            </span>
            <span>{isRecording ? `${volumeLevel}%` : 'Idle'}</span>
          </div>

          <div className="h-2.5 w-full bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden p-0.5">
            <div
              style={{ width: `${isRecording ? Math.max(3, volumeLevel) : 0}%` }}
              className={`h-full rounded-full transition-all duration-75 ${
                volumeLevel > 80
                  ? 'bg-rose-500'
                  : volumeLevel > 40
                  ? 'bg-emerald-500'
                  : 'bg-indigo-500'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Clear Error Notice (what happened + what to do next) */}
      {activeNotice && (
        <div className="p-5 rounded-3xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200 space-y-3">
          <div className="flex items-start gap-3">
            {activeNotice.kind === 'slow_network' ? (
              <WifiOff className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            ) : activeNotice.kind === 'mic_permission_denied' ? (
              <MicOff className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            )}
            <div className="space-y-1 text-left">
              <h5 className="font-extrabold text-sm">{activeNotice.title}</h5>
              <p className="text-xs leading-relaxed">
                <strong>What happened:</strong> {activeNotice.whatHappened}
              </p>
              <p className="text-xs leading-relaxed">
                <strong>What you can do next:</strong> {activeNotice.nextStep}
              </p>
              {activeNotice.details && (
                <details className="pt-1 text-xs">
                  <summary className="cursor-pointer font-semibold underline underline-offset-2 select-none">
                    Details
                  </summary>
                  <p className="mt-1 text-[11px] opacity-90 break-words">
                    {activeNotice.details}
                  </p>
                </details>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pl-8">
            <button
              type="button"
              onClick={() => {
                setMicError(null);
                onClearError();
              }}
              className="px-3.5 py-1.5 rounded-full bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
            >
              Dismiss
            </button>
            {onRetryTranscription && (
              <button
                type="button"
                onClick={onRetryTranscription}
                className="px-3.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                Retry transcription
              </button>
            )}
            {onTryDemo && (
              <button
                type="button"
                onClick={onTryDemo}
                className="px-3.5 py-1.5 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 text-xs font-bold cursor-pointer"
              >
                Try Demo Session Instead
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
