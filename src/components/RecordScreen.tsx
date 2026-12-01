import React, { useState, useEffect, useRef } from 'react';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { ErrorNotice } from '../types/speech';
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
} from 'lucide-react';

interface RecordScreenProps {
  participantId: string;
  talkConfig: TalkTypeConfig;
  onRecordingComplete: (audioBlob: Blob) => void;
  onCancel: () => void;
  onTryDemo?: () => void;
  isAnalysing: boolean;
  analysisStage: string;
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
  analysisError,
  onClearError,
  onRetryTranscription,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [volumeLevel, setVolumeLevel] = useState(0); // 0 to 100
  const [micError, setMicError] = useState<ErrorNotice | null>(null);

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
    return (
      <div className="max-w-md mx-auto py-20 px-4 text-center space-y-6 animate-in fade-in duration-300">
        <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-4 border-indigo-200 dark:border-indigo-950 animate-ping opacity-30" />
          <div className="w-20 h-20 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border-2 border-indigo-500/30 flex items-center justify-center">
            <Loader2 className="w-10 h-10 text-indigo-600 dark:text-indigo-400 animate-spin" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl font-extrabold text-stone-900 dark:text-stone-100 tracking-tight">
            Analysing your speech...
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {analysisStage || 'Transcribing words and evaluating pauses, pace & vocal dynamics'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs text-stone-500 space-y-2 text-left">
          <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>Verbatim speech processing:</span>
          </div>
          <p>• Extracting pauses and silence intervals &gt; 0.5s</p>
          <p>• Retaining all fillers (&quot;um&quot;, &quot;uh&quot;, &quot;basically&quot;) without smoothing</p>
          <p>• Selecting weakest metrics in code and tailoring coaching tips</p>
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
