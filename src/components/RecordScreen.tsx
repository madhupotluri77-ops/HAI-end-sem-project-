import React, { useState, useEffect, useRef } from 'react';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { Mic, Square, AlertCircle, ArrowLeft, Loader2, Sparkles, Volume2, Timer, RotateCcw } from 'lucide-react';

interface RecordScreenProps {
  talkConfig: TalkTypeConfig;
  onRecordingComplete: (audioBlob: Blob) => void;
  onCancel: () => void;
  isAnalysing: boolean;
  analysisStage: string;
  analysisError: string | null;
  onClearError: () => void;
  canRetryTranscription?: boolean;
  onRetryTranscription?: () => void;
}

export const RecordScreen: React.FC<RecordScreenProps> = ({
  talkConfig,
  onRecordingComplete,
  onCancel,
  isAnalysing,
  analysisStage,
  analysisError,
  onClearError,
  canRetryTranscription = false,
  onRetryTranscription,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [volumeLevel, setVolumeLevel] = useState(0); // 0 to 100
  const [micError, setMicError] = useState<string | null>(null);
  const [autoStopAtTarget, setAutoStopAtTarget] = useState(true);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeMimeTypeRef = useRef<string>('audio/webm');
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const stopFallbackTimeoutRef = useRef<number | null>(null);
  const startTimestampRef = useRef<number>(0);

  const isStartingRef = useRef(false);
  const isStoppingRef = useRef(false);
  const hasFinalizedRef = useRef(false);
  const isUnmountedRef = useRef(false);

  const autoStopRef = useRef(autoStopAtTarget);
  autoStopRef.current = autoStopAtTarget;
  const targetDurationRef = useRef(talkConfig.targetDurationSeconds);
  targetDurationRef.current = talkConfig.targetDurationSeconds;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const clearTimersAndMeters = () => {
    if (timerIntervalRef.current !== null) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (stopFallbackTimeoutRef.current !== null) {
      clearTimeout(stopFallbackTimeoutRef.current);
      stopFallbackTimeoutRef.current = null;
    }
    analyserRef.current = null;
  };

  const stopMediaStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  // Clean up Web Audio, recorder, and media stream on unmount
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      clearTimersAndMeters();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
      }
      stopMediaStream();
    };
  }, []);

  const finalizeRecording = (mimeType: string) => {
    if (hasFinalizedRef.current) return;
    hasFinalizedRef.current = true;

    clearTimersAndMeters();
    stopMediaStream();
    setVolumeLevel(0);
    setIsRecording(false);
    isStoppingRef.current = false;
    isStartingRef.current = false;

    if (isUnmountedRef.current) return;

    const chunks = audioChunksRef.current;
    if (!chunks || chunks.length === 0) {
      setMicError('No audio was captured. Please check your microphone and try again.');
      return;
    }

    const finalBlob = new Blob(chunks, { type: mimeType || 'audio/webm' });
    if (finalBlob.size === 0) {
      setMicError('Recorded audio was empty. Please check your microphone input and try again.');
      return;
    }

    onRecordingComplete(finalBlob);
  };

  const handleStopRecording = () => {
    if (isStoppingRef.current || hasFinalizedRef.current) return;
    isStoppingRef.current = true;

    // Immediately stop timer & live meter so UI responds instantaneously
    if (timerIntervalRef.current !== null) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    analyserRef.current = null;
    setVolumeLevel(0);
    setIsRecording(false);

    const recorder = mediaRecorderRef.current;
    const mimeType = recorder?.mimeType || activeMimeTypeRef.current || 'audio/webm';

    if (recorder && recorder.state !== 'inactive') {
      // Safety fallback in case browser MediaRecorder fails to emit onstop
      stopFallbackTimeoutRef.current = window.setTimeout(() => {
        finalizeRecording(mimeType);
      }, 1200);

      try {
        recorder.stop();
      } catch (err) {
        console.warn('MediaRecorder.stop() threw, finalizing directly:', err);
        finalizeRecording(mimeType);
      }
    } else {
      finalizeRecording(mimeType);
    }
  };

  const handleStopRecordingRef = useRef(handleStopRecording);
  handleStopRecordingRef.current = handleStopRecording;

  const startLiveVolumeMeter = (stream: MediaStream) => {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    const audioCtx = new AudioContextClass();
    audioCtxRef.current = audioCtx;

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
      // Map avg (0-255) to 0-100 percentage
      const level = Math.min(100, Math.round((avg / 128) * 100));
      setVolumeLevel(level);

      animFrameRef.current = requestAnimationFrame(updateVolume);
    };

    updateVolume();
  };

  const handleStartRecording = async () => {
    if (isStartingRef.current || isRecording) return;
    isStartingRef.current = true;
    isStoppingRef.current = false;
    hasFinalizedRef.current = false;

    setMicError(null);
    onClearError();
    audioChunksRef.current = [];
    clearTimersAndMeters();
    stopMediaStream();

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Audio recording is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false, // keep natural vocal sound
          autoGainControl: true,
        },
      });

      if (isUnmountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      // Determine supported mimeType safely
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

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        finalizeRecording(mediaRecorder.mimeType || activeMimeTypeRef.current);
      };

      mediaRecorder.onerror = (event: any) => {
        console.error('MediaRecorder error:', event?.error || event);
        finalizeRecording(mediaRecorder.mimeType || activeMimeTypeRef.current);
      };

      mediaRecorder.start(250); // collect chunks every 250ms
      isStartingRef.current = false;
      setIsRecording(true);
      setElapsedSeconds(0);
      startTimestampRef.current = Date.now();

      // Start live volume meter
      startLiveVolumeMeter(stream);

      // Wall-clock timer so auto-stop is accurate even if browser throttles intervals
      timerIntervalRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTimestampRef.current) / 1000);
        setElapsedSeconds(elapsed);

        if (autoStopRef.current && elapsed >= targetDurationRef.current) {
          handleStopRecordingRef.current();
        }
      }, 250);
    } catch (err: any) {
      console.error('Microphone access failed:', err);
      let errorMsg = 'Could not access your microphone.';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        errorMsg = 'Microphone permission was denied. Please allow microphone access in your browser settings to record.';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        errorMsg = 'No microphone was found on your system. Please connect an audio input device.';
      } else {
        errorMsg = err.message || errorMsg;
      }
      setMicError(errorMsg);
      setIsRecording(false);
      isStartingRef.current = false;
      clearTimersAndMeters();
      stopMediaStream();
    }
  };

  // If in analyzing state
  if (isAnalysing) {
    return (
      <div className="max-w-md mx-auto py-16 px-6 text-center space-y-6">
        <div className="w-24 h-24 mx-auto rounded-full bg-gradient-to-r from-[#6366F1]/20 to-[#A855F7]/20 border border-[#6366F1]/30 flex items-center justify-center">
          <Loader2 className="w-10 h-10 text-[#22D3EE] animate-spin" />
        </div>

        <div className="space-y-2">
          <h2 className="font-display text-[32px] font-bold text-[#F4F4F8] tracking-tight">
            Analysing your speech...
          </h2>
          <p className="text-[16px] text-[#A1A1B5]">
            {analysisStage || 'Transcribing words and evaluating pauses, pace & vocal dynamics'}
          </p>
        </div>

        <div className="ds-card p-6 text-[14px] text-[#F4F4F8] space-y-2 text-left">
          <div className="flex items-center gap-2 font-bold text-[#22D3EE]">
            <Sparkles className="w-4 h-4 text-[#22D3EE]" />
            <span>Verbatim speech processing:</span>
          </div>
          <p className="text-[#A1A1B5]">• Extracting pauses and silence intervals &gt; 1s</p>
          <p className="text-[#A1A1B5]">• Retaining all fillers (&ldquo;um&rdquo;, &ldquo;uh&rdquo;, &ldquo;basically&rdquo;) without smoothing</p>
          <p className="text-[#A1A1B5]">• Selecting weakest metrics in code and tailoring coaching tips</p>
        </div>
      </div>
    );
  }

  const isOverTarget = elapsedSeconds > talkConfig.durationRange[1];
  const reactiveOrbScale = 1 + (volumeLevel / 100) * 0.16;

  return (
    <div className="max-w-2xl mx-auto px-6 py-8 space-y-6">
      {/* Top bar with back button & format indicator */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onCancel}
          disabled={isRecording}
          className="ds-btn-secondary gap-2 px-4 text-[14px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Change format</span>
        </button>

        <span className="text-[14px] font-bold px-4 py-2 rounded-full bg-[#15151C] border border-white/[0.08] text-[#F4F4F8]">
          {talkConfig.name} (Target: {formatTime(talkConfig.targetDurationSeconds)})
        </span>
      </div>

      {/* Main Recording Workspace */}
      <div className="ds-card p-6 sm:p-8 text-center space-y-8 overflow-hidden">
        <span className="text-[14px] font-bold uppercase tracking-wider text-[#A1A1B5] block">
          {isRecording ? 'Listening to your voice' : 'Ready to record'}
        </span>

        {/* 200px Recording Circle */}
        <div className="relative flex items-center justify-center py-8">
          <div className="relative w-[200px] h-[200px] flex items-center justify-center">
            {/* Concentric Outward Rippling Rings while Recording */}
            {isRecording && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full border border-[#6366F1] orb-ripple-1"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full border border-[#A855F7] orb-ripple-2"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full border border-[#22D3EE] orb-ripple-3"
                />
              </>
            )}

            {/* Main 200px Circle */}
            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                aria-label="Start recording"
                className="orb-breathe relative z-10 w-[200px] h-[200px] rounded-full bg-gradient-to-r from-[#6366F1] to-[#A855F7] hover:opacity-95 text-white flex flex-col items-center justify-center border border-white/20 shadow-xl shadow-indigo-500/25 cursor-pointer transition-all group"
              >
                <div className="w-12 h-12 rounded-full bg-white/15 border border-white/20 flex items-center justify-center mb-2">
                  <Mic className="w-6 h-6 text-white" />
                </div>
                <span className="font-display text-[16px] font-bold tracking-wide text-white">
                  Tap to Start
                </span>
              </button>
            ) : (
              <div
                style={{
                  transform: `scale(${reactiveOrbScale})`,
                }}
                className="relative z-10 w-[200px] h-[200px] rounded-full bg-[#15151C] text-[#F4F4F8] flex flex-col items-center justify-center border-2 border-[#6366F1] shadow-xl shadow-indigo-500/30 transition-transform duration-75 ease-out select-none"
              >
                <Mic className="w-8 h-8 text-[#FB7185] mb-2 animate-pulse" />
                <span className="font-display text-[14px] font-bold uppercase tracking-widest text-[#F4F4F8]">
                  Recording
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Large Display Timer Below Orb */}
        <div className="space-y-2">
          <div
            className={`font-display text-[60px] font-extrabold font-mono leading-none tracking-tight tabular-nums ${
              isRecording && isOverTarget ? 'text-[#FB7185]' : 'text-[#F4F4F8]'
            }`}
          >
            {formatTime(elapsedSeconds)}
          </div>

          <p className="text-[14px] text-[#A1A1B5]">
            Target: <strong className="text-[#F4F4F8]">{formatTime(talkConfig.targetDurationSeconds)}</strong> (Window: {formatTime(talkConfig.durationRange[0])}–{formatTime(talkConfig.durationRange[1])})
            {isRecording && isOverTarget && (
              <span className="ml-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FB7185]/15 border border-[#FB7185]/30 text-[#FB7185] font-bold text-[12px]">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Over target</span>
              </span>
            )}
          </p>
        </div>

        {/* Stop Pill Button when Recording */}
        {isRecording && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={handleStopRecording}
              className="min-h-[48px] inline-flex items-center gap-2 px-8 rounded-full bg-gradient-to-r from-[#FB7185] to-[#E11D48] hover:brightness-105 text-white font-display text-[16px] font-bold border border-rose-400/30 shadow-lg shadow-rose-500/25 transition-transform active:scale-95 cursor-pointer"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>Stop Recording</span>
            </button>
          </div>
        )}

        {/* Auto-stop toggle */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            role="switch"
            aria-checked={autoStopAtTarget}
            onClick={() => setAutoStopAtTarget((prev) => !prev)}
            className="min-h-[48px] inline-flex items-center gap-3 px-5 rounded-full bg-[#1E1E28] border border-white/[0.08] text-[14px] font-semibold text-[#F4F4F8] hover:bg-[#282836] transition-colors cursor-pointer"
          >
            <Timer className="w-4 h-4 text-[#22D3EE]" />
            <span>Auto-stop at {formatTime(talkConfig.targetDurationSeconds)}</span>
            <span
              className={`w-10 h-6 rounded-full p-0.5 border border-white/[0.12] transition-colors flex items-center ${
                autoStopAtTarget ? 'bg-[#34D399] justify-end' : 'bg-[#15151C] justify-start'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white" />
            </span>
          </button>
        </div>

        {/* Live Volume Bar (Web Audio API) */}
        <div className="max-w-xs mx-auto space-y-2">
          <div className="flex items-center justify-between text-[14px] font-semibold text-[#A1A1B5]">
            <span className="flex items-center gap-2 text-[#F4F4F8]">
              <Volume2 className="w-4 h-4 text-[#22D3EE]" />
              <span>Mic Input Level</span>
            </span>
            <span className="tabular-nums font-bold text-[#F4F4F8]">
              {isRecording ? `${volumeLevel}%${volumeLevel > 80 ? ' Peak' : volumeLevel > 40 ? ' Clear' : ''}` : 'Idle'}
            </span>
          </div>

          <div className="h-3 w-full bg-[#1E1E28] border border-white/[0.08] rounded-full overflow-hidden p-0.5">
            <div
              style={{ width: `${isRecording ? Math.max(4, volumeLevel) : 0}%` }}
              className={`h-full rounded-full transition-all duration-75 ${
                volumeLevel > 80
                  ? 'bg-[#FB7185]'
                  : volumeLevel > 40
                  ? 'bg-[#34D399]'
                  : 'bg-gradient-to-r from-[#6366F1] to-[#22D3EE]'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Error messages if mic denied or transcription fails */}
      {(micError || analysisError) && (
        <div className="rounded-[16px] p-6 border border-[#FB7185]/30 bg-[#FB7185]/10 text-[#F4F4F8] text-[14px] flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#FB7185]" />
          <div className="space-y-3 text-left flex-1">
            <div className="space-y-1">
              <h5 className="font-display font-bold text-[14px] uppercase tracking-wider text-[#FB7185]">
                {micError ? 'Microphone Access Required' : 'Analysis Notice'}
              </h5>
              <p className="text-[14px] leading-relaxed text-[#F4F4F8]">{micError || analysisError}</p>
            </div>
            {!micError && analysisError && canRetryTranscription && onRetryTranscription && (
              <div className="pt-1 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onRetryTranscription}
                  className="ds-btn-primary gap-2 px-5 text-[14px]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Retry transcription</span>
                </button>
                <span className="text-[14px] text-[#A1A1B5]">
                  Recorded audio saved in memory
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
