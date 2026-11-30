import React, { useState, useEffect, useRef } from 'react';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { TranscriptWord } from '../types/speech';
import { analyzeAudioBlob, blobToBase64 } from '../utils/audioAnalysis';
import { analyzeTranscriptWords, TextAnalysisResult } from '../utils/textAnalysis';
import {
  X,
  Mic,
  Square,
  Loader2,
  AlertCircle,
  RotateCcw,
  Volume2,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';

interface SectionRedoModalProps {
  isOpen: boolean;
  onClose: () => void;
  sectionText: string;
  beforeMetrics: TextAnalysisResult;
  talkConfig: TalkTypeConfig;
  customFillers: string[];
}

export const SectionRedoModal: React.FC<SectionRedoModalProps> = ({
  isOpen,
  onClose,
  sectionText,
  beforeMetrics,
  talkConfig,
  customFillers,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [volumeLevel, setVolumeLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribeStage, setTranscribeStage] = useState('');
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [lastSectionBlob, setLastSectionBlob] = useState<Blob | null>(null);

  const [afterResult, setAfterResult] = useState<TextAnalysisResult | null>(null);
  const [afterAudioUrl, setAfterAudioUrl] = useState<string | null>(null);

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

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const afterAudioUrlRef = useRef<string | null>(null);

  afterAudioUrlRef.current = afterAudioUrl;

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
      if (afterAudioUrlRef.current) {
        URL.revokeObjectURL(afterAudioUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearTimersAndMeters();
      stopMediaStream();
      setIsRecording(false);
      setElapsedSeconds(0);
      setVolumeLevel(0);
      setMicError(null);
      setIsTranscribing(false);
      setTranscribeStage('');
      setTranscribeError(null);
      setLastSectionBlob(null);
      setAfterResult(null);
      if (afterAudioUrlRef.current) {
        URL.revokeObjectURL(afterAudioUrlRef.current);
        setAfterAudioUrl(null);
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const processSectionBlob = async (audioBlob: Blob) => {
    setLastSectionBlob(audioBlob);
    setIsTranscribing(true);
    setTranscribeError(null);
    setTranscribeStage('Measuring section duration and rhythm...');

    const playbackUrl = URL.createObjectURL(audioBlob);

    try {
      const audioMetrics = await analyzeAudioBlob(audioBlob);

      setTranscribeStage('Transcribing your redo section with Gemini...');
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
              setTranscribeStage(event.message);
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
            if (buffer.trim()) {
              processSseBlock(buffer);
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';
          for (const block of blocks) {
            processSseBlock(block);
          }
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
        throw new Error('No spoken words were detected in this redo recording. Please speak closer to the mic.');
      }

      const sectionAnalysis = analyzeTranscriptWords(
        words,
        audioMetrics.durationSeconds,
        customFillers
      );

      if (afterAudioUrlRef.current) {
        URL.revokeObjectURL(afterAudioUrlRef.current);
      }
      setAfterAudioUrl(playbackUrl);
      setAfterResult(sectionAnalysis);
      setLastSectionBlob(null);
      setIsTranscribing(false);
    } catch (err: any) {
      URL.revokeObjectURL(playbackUrl);
      setTranscribeError(
        err?.message || 'Could not transcribe this section. Your recording is saved in memory so you can retry.'
      );
      setIsTranscribing(false);
    }
  };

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
      setMicError('Recorded audio was empty. Please try again.');
      return;
    }

    processSectionBlob(finalBlob);
  };

  const handleStopRecording = () => {
    if (isStoppingRef.current || hasFinalizedRef.current) return;
    isStoppingRef.current = true;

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
      stopFallbackTimeoutRef.current = window.setTimeout(() => {
        finalizeRecording(mimeType);
      }, 1200);

      try {
        recorder.stop();
      } catch {
        finalizeRecording(mimeType);
      }
    } else {
      finalizeRecording(mimeType);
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
      for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
      const avg = sum / dataArray.length;
      setVolumeLevel(Math.min(100, Math.round((avg / 128) * 100)));
      animFrameRef.current = requestAnimationFrame(updateVolume);
    };
    updateVolume();
  };

  const handleStartRecording = async () => {
    if (isStartingRef.current || isRecording || isTranscribing) return;
    isStartingRef.current = true;
    isStoppingRef.current = false;
    hasFinalizedRef.current = false;

    setMicError(null);
    setTranscribeError(null);
    setAfterResult(null);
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

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        finalizeRecording(mediaRecorder.mimeType || activeMimeTypeRef.current);
      };

      mediaRecorder.onerror = () => {
        finalizeRecording(mediaRecorder.mimeType || activeMimeTypeRef.current);
      };

      mediaRecorder.start(250);
      isStartingRef.current = false;
      setIsRecording(true);
      setElapsedSeconds(0);
      startTimestampRef.current = Date.now();
      startLiveVolumeMeter(stream);

      timerIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds(Math.floor((Date.now() - startTimestampRef.current) / 1000));
      }, 250);
    } catch (err: any) {
      setMicError(err?.message || 'Could not access your microphone.');
      setIsRecording(false);
      isStartingRef.current = false;
      clearTimersAndMeters();
      stopMediaStream();
    }
  };

  const renderAfterHighlights = (result: TextAnalysisResult) => {
    const fillerSpans = result.highlightSpans.filter((s) => s.type === 'filler');
    if (fillerSpans.length === 0) return result.transcript;

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    fillerSpans.forEach((span, idx) => {
      if (span.startIdx > cursor) {
        nodes.push(<span key={`t-${idx}`}>{result.transcript.slice(cursor, span.startIdx)}</span>);
      }
      nodes.push(
        <mark
          key={`f-${idx}`}
          className="px-1.5 py-0.5 rounded bg-[#FBBF24]/20 text-[#FBBF24] border border-[#FBBF24]/50 font-semibold"
        >
          {result.transcript.slice(span.startIdx, span.endIdx)}
        </mark>
      );
      cursor = span.endIdx;
    });
    if (cursor < result.transcript.length) {
      nodes.push(<span key="t-end">{result.transcript.slice(cursor)}</span>);
    }
    return nodes;
  };

  const fillerDelta = afterResult ? afterResult.fillersCount - beforeMetrics.fillersCount : 0;
  const paceDelta = afterResult ? afterResult.wordsPerMinute - beforeMetrics.wordsPerMinute : 0;
  const pauseDelta = afterResult ? afterResult.totalLongPauses - beforeMetrics.totalLongPauses : 0;
  const [idealPaceMin, idealPaceMax] = talkConfig.idealPaceRange;
  const afterPaceInRange =
    afterResult &&
    afterResult.wordsPerMinute >= idealPaceMin &&
    afterResult.wordsPerMinute <= idealPaceMax;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Redo section mini recorder"
    >
      <div className="ds-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#22D3EE]">
              Section Practice
            </span>
            <h3 className="font-display text-[24px] font-bold text-[#F4F4F8] mt-0.5">
              Redo this section
            </h3>
            <p className="text-[14px] text-[#A1A1B5] mt-1">
              Read the selected passage aloud cleanly, then compare fillers, pace, and pauses before vs after.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isRecording || isTranscribing}
            aria-label="Close section recorder"
            className="w-12 h-12 rounded-full bg-[#1E1E28] hover:bg-[#252535] border border-white/10 text-[#F4F4F8] inline-flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Original Selected Text */}
        <div className="ds-subcard p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#A1A1B5]">
              Original Text ({beforeMetrics.wordCount} words)
            </span>
            <span className="text-[12px] font-semibold text-[#F4F4F8] tabular-nums">
              Before: {beforeMetrics.fillersCount} fillers • {beforeMetrics.wordsPerMinute} WPM •{' '}
              {beforeMetrics.totalLongPauses} pauses (&gt;1s)
            </span>
          </div>
          <p className="text-[16px] leading-relaxed text-[#F4F4F8] font-medium">
            "{sectionText}"
          </p>
        </div>

        {/* Mini Recorder or Transcribing State */}
        {isTranscribing ? (
          <div className="ds-subcard p-6 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-[#22D3EE] animate-spin mx-auto" />
            <div>
              <p className="font-display text-[16px] font-bold text-[#F4F4F8]">
                Transcribing section redo...
              </p>
              <p className="text-[14px] text-[#A1A1B5] mt-1">
                {transcribeStage || 'Processing audio with Gemini...'}
              </p>
            </div>
          </div>
        ) : !afterResult ? (
          <div className="ds-subcard p-6 text-center space-y-5">
            <div className="font-display text-[48px] font-bold leading-none font-mono text-[#F4F4F8] tabular-nums">
              {formatTime(elapsedSeconds)}
            </div>

            <div className="flex justify-center">
              <div className="relative">
                {isRecording && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-full border border-[#FB7185] orb-ripple-1"
                    style={{ transform: `scale(${1 + volumeLevel * 0.005})` }}
                  />
                )}
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="relative z-10 w-24 h-24 rounded-full bg-gradient-to-r from-[#6366F1] to-[#A855F7] text-white hover:brightness-110 flex flex-col items-center justify-center transition-transform active:scale-95 cursor-pointer shadow-lg"
                  >
                    <Mic className="w-6 h-6 mb-1" />
                    <span className="font-display text-[12px] font-bold uppercase tracking-wider">Record</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="relative z-10 w-24 h-24 rounded-full bg-gradient-to-r from-[#FB7185] to-[#E11D48] text-white hover:brightness-110 flex flex-col items-center justify-center transition-transform active:scale-95 cursor-pointer shadow-lg"
                  >
                    <Square className="w-6 h-6 fill-current mb-1" />
                    <span className="font-display text-[12px] font-bold uppercase tracking-wider">Stop</span>
                  </button>
                )}
              </div>
            </div>

            <div className="max-w-xs mx-auto space-y-1.5">
              <div className="flex items-center justify-between text-[12px] font-semibold text-[#A1A1B5]">
                <span className="flex items-center gap-1">
                  <Volume2 className="w-4 h-4 text-[#22D3EE]" />
                  <span>Mic Level</span>
                </span>
                <span className="tabular-nums">{isRecording ? `${volumeLevel}%` : 'Ready'}</span>
              </div>
              <div className="h-2.5 w-full bg-[#15151C] border border-white/10 rounded-full overflow-hidden">
                <div
                  style={{ width: `${isRecording ? Math.max(4, volumeLevel) : 0}%` }}
                  className="h-full bg-gradient-to-r from-[#FB7185] to-[#E11D48] rounded-full transition-all duration-75"
                />
              </div>
            </div>
          </div>
        ) : (
          /* Before vs After Comparison */
          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#34D399]" />
              <h4 className="font-display text-[16px] font-bold text-[#F4F4F8]">
                Before vs After (Selected Section Only)
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Fillers Comparison */}
              <div className="ds-subcard p-4 space-y-2">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#A1A1B5]">
                  Fillers
                </span>
                <div className="flex items-center gap-2 font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums">
                  <span>{beforeMetrics.fillersCount}</span>
                  <ArrowRight className="w-4 h-4 text-[#A1A1B5]" />
                  <span>{afterResult.fillersCount}</span>
                </div>
                <div className="text-[12px] text-[#A1A1B5] tabular-nums">
                  {beforeMetrics.fillersPerMinute}/min → {afterResult.fillersPerMinute}/min
                </div>
                <span
                  className={`inline-block text-[12px] font-bold px-2.5 py-0.5 rounded-full border ${
                    fillerDelta < 0
                      ? STATUS_TOKENS.green.badgeClass
                      : fillerDelta > 0
                      ? STATUS_TOKENS.red.badgeClass
                      : 'bg-[#1E1E28] text-[#F4F4F8] border-white/10'
                  }`}
                >
                  {fillerDelta < 0
                    ? `${fillerDelta} fewer fillers`
                    : fillerDelta > 0
                    ? `+${fillerDelta} more fillers`
                    : 'No change'}
                </span>
              </div>

              {/* Pace Comparison */}
              <div className="ds-subcard p-4 space-y-2">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#A1A1B5]">
                  Pace
                </span>
                <div className="flex items-center gap-2 font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums">
                  <span>{beforeMetrics.wordsPerMinute}</span>
                  <ArrowRight className="w-4 h-4 text-[#A1A1B5]" />
                  <span>{afterResult.wordsPerMinute} WPM</span>
                </div>
                <div className="text-[12px] text-[#A1A1B5] tabular-nums">
                  Target: {idealPaceMin}–{idealPaceMax} WPM
                </div>
                <span
                  className={`inline-block text-[12px] font-bold px-2.5 py-0.5 rounded-full border ${
                    afterPaceInRange
                      ? STATUS_TOKENS.green.badgeClass
                      : STATUS_TOKENS.amber.badgeClass
                  }`}
                >
                  {paceDelta >= 0 ? `+${paceDelta}` : paceDelta} WPM{' '}
                  {afterPaceInRange ? '• In target' : '• Adjust pace'}
                </span>
              </div>

              {/* Pauses Comparison */}
              <div className="ds-subcard p-4 space-y-2">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#A1A1B5]">
                  Pauses (&gt;1s)
                </span>
                <div className="flex items-center gap-2 font-display text-[20px] font-bold text-[#F4F4F8] tabular-nums">
                  <span>{beforeMetrics.totalLongPauses}</span>
                  <ArrowRight className="w-4 h-4 text-[#A1A1B5]" />
                  <span>{afterResult.totalLongPauses}</span>
                </div>
                <div className="text-[12px] text-[#A1A1B5] tabular-nums">
                  Max: {beforeMetrics.longestPauseSeconds}s → {afterResult.longestPauseSeconds}s
                </div>
                <span
                  className={`inline-block text-[12px] font-bold px-2.5 py-0.5 rounded-full border ${
                    pauseDelta < 0
                      ? STATUS_TOKENS.green.badgeClass
                      : pauseDelta > 0
                      ? STATUS_TOKENS.red.badgeClass
                      : 'bg-[#1E1E28] text-[#F4F4F8] border-white/10'
                  }`}
                >
                  {pauseDelta < 0
                    ? `${pauseDelta} pauses`
                    : pauseDelta > 0
                    ? `+${pauseDelta} pauses`
                    : 'No change'}
                </span>
              </div>
            </div>

            {/* New Section Transcript & Playback */}
            <div className="ds-subcard p-4 space-y-3">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#A1A1B5] block">
                Your Redo Transcript ({afterResult.wordCount} words • {afterResult.durationSeconds}s)
              </span>
              <p className="text-[16px] leading-relaxed text-[#F4F4F8]">
                {renderAfterHighlights(afterResult)}
              </p>
              {afterAudioUrl && (
                <audio controls src={afterAudioUrl} className="w-full h-10" />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAfterResult(null);
                  if (afterAudioUrlRef.current) {
                    URL.revokeObjectURL(afterAudioUrlRef.current);
                    setAfterAudioUrl(null);
                  }
                }}
                className="ds-btn-secondary gap-2 text-[14px]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Redo section again</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="ds-btn-primary text-[14px]"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* Error Alert with Retry Transcription */}
        {(micError || transcribeError) && (
          <div className="p-4 rounded-[16px] bg-[#FB7185]/10 border border-[#FB7185]/40 text-[#FB7185] text-[14px] flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#FB7185]" />
            <div className="space-y-2 flex-1">
              <p className="font-medium">{micError || transcribeError}</p>
              {!micError && transcribeError && lastSectionBlob && (
                <button
                  type="button"
                  onClick={() => processSectionBlob(lastSectionBlob)}
                  className="ds-btn-primary gap-1.5 text-[14px]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Retry transcription</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
