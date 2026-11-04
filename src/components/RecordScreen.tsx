import React, { useState, useEffect, useRef } from 'react';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { Mic, Square, AlertCircle, ArrowLeft, Loader2, Sparkles, Volume2 } from 'lucide-react';

interface RecordScreenProps {
  talkConfig: TalkTypeConfig;
  onRecordingComplete: (audioBlob: Blob) => void;
  onCancel: () => void;
  isAnalysing: boolean;
  analysisStage: string;
  analysisError: string | null;
  onClearError: () => void;
}

export const RecordScreen: React.FC<RecordScreenProps> = ({
  talkConfig,
  onRecordingComplete,
  onCancel,
  isAnalysing,
  analysisStage,
  analysisError,
  onClearError,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [volumeLevel, setVolumeLevel] = useState(0); // 0 to 100
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Clean up Web Audio and media stream on unmount
  useEffect(() => {
    return () => {
      stopMediaStream();
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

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
    setMicError(null);
    onClearError();
    audioChunksRef.current = [];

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

      streamRef.current = stream;

      // Determine supported mimeType
      let mimeType = 'audio/webm';
      if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
        mimeType = 'audio/webm;codecs=opus';
      } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
        mimeType = 'audio/mp4';
      } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
        mimeType = 'audio/ogg';
      }

      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const finalBlob = new Blob(audioChunksRef.current, { type: mimeType });
        stopMediaStream();
        if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        setVolumeLevel(0);
        setIsRecording(false);

        // Pass to parent handler for analysis
        onRecordingComplete(finalBlob);
      };

      mediaRecorder.start(250); // collect chunks every 250ms
      setIsRecording(true);
      setElapsedSeconds(0);

      // Start live volume meter
      startLiveVolumeMeter(stream);

      // Start live timer
      timerIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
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
      stopMediaStream();
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  // If in analyzing state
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
          <p>• Extracting pauses and silence intervals &gt; 1s</p>
          <p>• Retaining all fillers ("um", "uh", "basically") without smoothing</p>
          <p>• Selecting weakest metrics in code and tailoring coaching tips</p>
        </div>
      </div>
    );
  }

  const isOverTarget = elapsedSeconds > talkConfig.durationRange[1];

  return (
    <div className="max-w-xl mx-auto px-4 py-8 space-y-8 animate-in fade-in duration-200">
      {/* Top bar with back button & format indicator */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onCancel}
          disabled={isRecording}
          className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors disabled:opacity-30 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Change format</span>
        </button>

        <span className="text-xs font-bold px-3 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
          {talkConfig.name} (Target: {formatTime(talkConfig.targetDurationSeconds)})
        </span>
      </div>

      {/* Main Recording Workspace */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-8 sm:p-10 border border-stone-200 dark:border-stone-800 shadow-sm text-center space-y-8">
        {/* Live Timer (clean & prominent) */}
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
            {/* Subtle pulse rings when active */}
            {isRecording && (
              <>
                <div
                  className="absolute inset-0 rounded-full bg-rose-500 animate-ping opacity-25"
                  style={{ transform: `scale(${1 + volumeLevel * 0.005})` }}
                />
                <div
                  className="absolute -inset-3 rounded-full border-2 border-rose-500/40 animate-pulse"
                />
              </>
            )}

            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                className="w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white flex flex-col items-center justify-center shadow-lg hover:shadow-xl transition-all transform active:scale-95 cursor-pointer group"
              >
                <Mic className="w-10 h-10 group-hover:scale-110 transition-transform mb-1" />
                <span className="text-xs font-bold uppercase tracking-wider">Start</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex flex-col items-center justify-center shadow-lg hover:shadow-xl transition-all transform active:scale-95 cursor-pointer group"
              >
                <Square className="w-9 h-9 fill-current group-hover:scale-110 transition-transform mb-1" />
                <span className="text-xs font-bold uppercase tracking-wider">Stop</span>
              </button>
            )}
          </div>

          <p className="text-xs font-semibold text-stone-500 dark:text-stone-400 mt-4">
            {isRecording
              ? 'Speaking... No feedback shown while speaking.'
              : 'Tap to start speaking your presentation.'}
          </p>
        </div>

        {/* Live Volume Bar (Web Audio API) */}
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

      {/* Error messages if mic denied or transcription fails */}
      {(micError || analysisError) && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300 text-sm flex items-start gap-3">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
          <div className="space-y-1 text-left">
            <h5 className="font-bold text-xs uppercase tracking-wider">
              {micError ? 'Microphone Access Required' : 'Analysis Notice'}
            </h5>
            <p className="text-xs">{micError || analysisError}</p>
          </div>
        </div>
      )}
    </div>
  );
};
