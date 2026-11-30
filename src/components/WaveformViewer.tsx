import React, { useRef, useState, useEffect, useMemo } from 'react';
import { MetricEvaluation, PersonalBestInfo, SpeechAttempt } from '../types/speech';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import {
  TimelineMetricKey,
  buildMappedTokens,
  computePaceWindows,
  extractFillerMarkers,
  extractPauseMarkers,
  extractRepeatMarkers,
  findNearestWordIndexAtTime,
  resolvePitchContour,
} from '../utils/timelineMetrics';
import { computeMetricRangeBar } from '../utils/scoreCalculator';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  Award,
  Repeat,
  Square,
} from 'lucide-react';

interface WaveformViewerProps {
  attempt: SpeechAttempt;
  talkConfig: TalkTypeConfig;
  activeMetric: TimelineMetricKey;
  customFillers?: string[];
  seekRequest?: { time: number; nonce: number } | null;
  jumpRequest?: {
    markerId?: string;
    time: number;
    wordIndices: number[];
    label: string;
    kind: TimelineMetricKey;
    nonce: number;
  } | null;
  playRangeRequest?: {
    start: number;
    end: number;
    label: string;
    nonce: number;
  } | null;
  selectedRange?: { start: number; end: number } | null;
  onRangeSelect?: (range: { start: number; end: number }) => void;
  onClearRange?: () => void;
  onSelectMarker?: (payload: {
    time: number;
    wordIndices: number[];
    label: string;
    kind: TimelineMetricKey;
  }) => void;
  onTimeChange?: (currentTime: number) => void;
  onOpenRepeatedDrawer?: () => void;
  personalBest?: PersonalBestInfo;
  overrideMetricEval?: MetricEvaluation;
}

const VIEW_DESCRIPTIONS: Record<TimelineMetricKey, string> = {
  pace: '10-second speaking speed windows against your shaded target WPM zone. Click any point to hear 5s, or drag to inspect a section.',
  fillers: 'Markers show every detected filler word or phrase. Click a marker to play 5s and jump to text, or drag across the timeline to select a section.',
  pauses: 'Highlighted bands mark pauses over 1 second. Click a band to play 5s and jump to text, or drag to inspect a section.',
  repetition: 'Markers show flagged repeated words and stammers. Click a marker to hear 5s, or drag to inspect a section.',
  vocal_variation: 'Fundamental frequency (Hz) pitch contour over time vs your median pitch. Click any point to hear 5s, or drag to inspect a section.',
  duration: 'Full speech timeline showing your recording length against the shaded target duration window. Drag to inspect any section.',
};

export const WaveformViewer: React.FC<WaveformViewerProps> = ({
  attempt,
  talkConfig,
  activeMetric,
  customFillers = [],
  seekRequest,
  jumpRequest,
  playRangeRequest,
  selectedRange,
  onRangeSelect,
  onClearRange,
  onSelectMarker,
  onTimeChange,
  onOpenRepeatedDrawer,
  personalBest,
  overrideMetricEval,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const clipEndRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [activeMarkerId, setActiveMarkerId] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<string | null>(null);
  const [clipWindow, setClipWindow] = useState<{
    start: number;
    end: number;
    label: string;
  } | null>(null);
  const [dragSelection, setDragSelection] = useState<{
    anchorTime: number;
    currentTime: number;
    active: boolean;
  } | null>(null);

  const audioDuration = Math.max(
    1,
    attempt.audioDuration || attempt.metrics?.duration?.rawNumericValue || 1
  );
  const peaks = attempt.waveformPeaks || [];

  const tokens = useMemo(() => buildMappedTokens(attempt), [attempt]);
  const paceWindows = useMemo(
    () => computePaceWindows(attempt, talkConfig, tokens, 10),
    [attempt, talkConfig, tokens]
  );
  const fillerMarkers = useMemo(
    () => extractFillerMarkers(attempt, tokens),
    [attempt, tokens]
  );
  const pauseMarkers = useMemo(
    () => extractPauseMarkers(attempt, tokens),
    [attempt, tokens]
  );
  const repeatMarkers = useMemo(
    () => extractRepeatMarkers(attempt, tokens, customFillers),
    [attempt, tokens, customFillers]
  );
  const pitchContour = useMemo(() => resolvePitchContour(attempt), [attempt]);

  useEffect(() => {
    setCurrentTime(0);
    setIsPlaying(false);
    setActiveMarkerId(null);
    setClipWindow(null);
    setHoverInfo(null);
    setDragSelection(null);
    clipEndRef.current = null;
  }, [attempt.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      const now = audio.currentTime;
      setCurrentTime(now);
      onTimeChange?.(now);
      if (clipEndRef.current !== null && now >= clipEndRef.current) {
        audio.pause();
        clipEndRef.current = null;
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      clipEndRef.current = null;
      onTimeChange?.(0);
    };

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
    };
  }, [attempt.audioUrl, onTimeChange]);

  // Handle external seek requests (e.g. clicking any word in the transcript)
  useEffect(() => {
    if (!seekRequest) return;
    const target = Math.max(0, Math.min(audioDuration, seekRequest.time));
    clipEndRef.current = null;
    setClipWindow(null);
    setCurrentTime(target);
    onTimeChange?.(target);
    if (audioRef.current) {
      audioRef.current.currentTime = target;
    }
  }, [seekRequest, audioDuration, onTimeChange]);

  // Handle Coach Cue "Show me where" jump requests
  useEffect(() => {
    if (!jumpRequest) return;
    activateSurroundingClip(
      jumpRequest.markerId || `jump-${jumpRequest.nonce}`,
      jumpRequest.time,
      jumpRequest.wordIndices,
      jumpRequest.label,
      jumpRequest.kind
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpRequest?.nonce]);

  // Handle playing an arbitrary dragged selection range or Guided Walk 5s moment
  useEffect(() => {
    if (!playRangeRequest) return;
    const clipStart = Math.max(0, Math.min(audioDuration, playRangeRequest.start));
    const clipEnd = Math.max(clipStart + 0.5, Math.min(audioDuration, playRangeRequest.end));
    setClipWindow({ start: clipStart, end: clipEnd, label: playRangeRequest.label });
    clipEndRef.current = clipEnd;
    setCurrentTime(clipStart);
    onTimeChange?.(clipStart);
    const audio = audioRef.current;
    if (!audio) return;

    const startClipPlayback = () => {
      audio.currentTime = clipStart;
      audio.play().catch((err) => console.warn('Playback error:', err));
    };

    if (audio.readyState >= 1) {
      startClipPlayback();
    } else {
      const onLoadedMetadata = () => {
        audio.removeEventListener('loadedmetadata', onLoadedMetadata);
        startClipPlayback();
      };
      audio.addEventListener('loadedmetadata', onLoadedMetadata);
      return () => audio.removeEventListener('loadedmetadata', onLoadedMetadata);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playRangeRequest?.nonce]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    clipEndRef.current = null;
    setClipWindow(null);
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch((err) => console.warn('Playback error:', err));
    }
  };

  const handleStopClip = () => {
    clipEndRef.current = null;
    setClipWindow(null);
    if (audioRef.current && isPlaying) {
      audioRef.current.pause();
    }
  };

  const handleRestart = () => {
    if (!audioRef.current) return;
    clipEndRef.current = null;
    setClipWindow(null);
    audioRef.current.currentTime = 0;
    setCurrentTime(0);
    audioRef.current.play().catch((err) => console.warn('Playback error:', err));
  };

  const seekToSeconds = (targetSeconds: number) => {
    clipEndRef.current = null;
    setClipWindow(null);
    setCurrentTime(targetSeconds);
    onTimeChange?.(targetSeconds);

    if (audioRef.current) {
      audioRef.current.currentTime = targetSeconds;
    }
  };

  const getTimeFromClientX = (clientX: number): number => {
    if (!containerRef.current || !audioDuration) return 0;
    const rect = containerRef.current.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(clientX - rect.left, rect.width));
    return (clickX / Math.max(1, rect.width)) * audioDuration;
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    if (!containerRef.current || !audioDuration) return;

    const startX = e.clientX;
    const anchorTime = getTimeFromClientX(e.clientX);
    let hasDragged = false;
    let latestTime = anchorTime;

    setDragSelection({ anchorTime, currentTime: anchorTime, active: false });

    const handleMove = (ev: PointerEvent) => {
      const dist = Math.abs(ev.clientX - startX);
      latestTime = getTimeFromClientX(ev.clientX);
      if (!hasDragged && dist > 6) {
        hasDragged = true;
      }
      if (hasDragged) {
        setDragSelection({ anchorTime, currentTime: latestTime, active: true });
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setDragSelection(null);

      if (hasDragged) {
        const rangeStart = Number(Math.min(anchorTime, latestTime).toFixed(1));
        const rangeEnd = Number(Math.max(anchorTime, latestTime).toFixed(1));
        if (rangeEnd - rangeStart >= 0.8) {
          onRangeSelect?.({ start: rangeStart, end: rangeEnd });
          return;
        }
      }
      seekToSeconds(anchorTime);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const activateSurroundingClip = (
    markerId: string,
    centerTime: number,
    wordIndices: number[],
    label: string,
    kind: TimelineMetricKey
  ) => {
    const clipDuration = Math.min(5, audioDuration);
    let clipStart = Math.max(0, centerTime - 2.5);
    let clipEnd = Math.min(audioDuration, clipStart + clipDuration);
    if (clipEnd - clipStart < clipDuration) {
      clipStart = Math.max(0, clipEnd - clipDuration);
    }

    setActiveMarkerId(markerId);
    setClipWindow({ start: clipStart, end: clipEnd, label });
    clipEndRef.current = clipEnd;
    setCurrentTime(clipStart);
    onTimeChange?.(clipStart);

    if (audioRef.current) {
      audioRef.current.currentTime = clipStart;
      audioRef.current.play().catch((err) => console.warn('Playback error:', err));
    }

    const resolvedIndices =
      wordIndices.length > 0
        ? wordIndices
        : (() => {
            const nearest = findNearestWordIndexAtTime(tokens, centerTime);
            return nearest !== null ? [nearest] : [];
          })();

    onSelectMarker?.({
      time: centerTime,
      wordIndices: resolvedIndices,
      label,
      kind,
    });
  };

  const progressPercent =
    audioDuration > 0 ? Math.min(100, Math.max(0, (currentTime / audioDuration) * 100)) : 0;

  const activeMetricEval = (() => {
    if (overrideMetricEval) return overrideMetricEval;
    switch (activeMetric) {
      case 'pace':
        return attempt.metrics.pace;
      case 'fillers':
        return attempt.metrics.fillers;
      case 'pauses':
        return attempt.metrics.pauses;
      case 'repetition':
        return attempt.metrics.repetition;
      case 'vocal_variation':
        return attempt.metrics.vocalVariation;
      case 'duration':
      default:
        return attempt.metrics.duration;
    }
  })();

  const displayedDragOrRange = dragSelection?.active
    ? {
        start: Math.min(dragSelection.anchorTime, dragSelection.currentTime),
        end: Math.max(dragSelection.anchorTime, dragSelection.currentTime),
        isPreview: true,
      }
    : selectedRange
    ? { start: selectedRange.start, end: selectedRange.end, isPreview: false }
    : null;

  const activeRangeBar = useMemo(() => {
    if (activeMetric === 'vocal_variation' && attempt.hasEnoughVoicedAudio === false) {
      return null;
    }
    return computeMetricRangeBar(activeMetricEval, attempt, talkConfig);
  }, [activeMetric, activeMetricEval, attempt, talkConfig]);

  // Precompute SVG geometry for Pace 10s WPM line chart
  const paceChart = useMemo(() => {
    if (paceWindows.length === 0) return null;
    const [idealMin, idealMax] = talkConfig.idealPaceRange;
    const allWpms = paceWindows.map((w) => w.wpm);
    const minVal = Math.max(0, Math.min(idealMin - 30, ...allWpms, 70));
    const maxVal = Math.max(idealMax + 30, ...allWpms, 180);
    const span = Math.max(20, maxVal - minVal);
    const toY = (wpm: number) => 100 - ((wpm - minVal) / span) * 86 - 7;

    const points = paceWindows.map((w) => ({
      ...w,
      xPct: (w.midTime / audioDuration) * 100,
      yPct: toY(w.wpm),
    }));

    const polylinePoints = points.map((p) => `${p.xPct.toFixed(2)},${p.yPct.toFixed(2)}`).join(' ');
    const targetTopY = toY(idealMax);
    const targetBottomY = toY(idealMin);

    return {
      points,
      polylinePoints,
      targetTopY,
      targetHeight: Math.max(4, targetBottomY - targetTopY),
      idealMin,
      idealMax,
    };
  }, [paceWindows, talkConfig.idealPaceRange, audioDuration]);

  // Precompute SVG geometry for Pitch contour (Vocal variation)
  const pitchChart = useMemo(() => {
    if (pitchContour.length === 0) return null;
    const hzValues = pitchContour.map((p) => p.hz);
    const medianHz = attempt.medianPitchHz || Math.round(hzValues.reduce((a, b) => a + b, 0) / hzValues.length);
    const minHz = Math.max(60, Math.min(...hzValues, medianHz - 25) - 10);
    const maxHz = Math.min(420, Math.max(...hzValues, medianHz + 25) + 10);
    const span = Math.max(30, maxHz - minHz);
    const toY = (hz: number) => 100 - ((hz - minHz) / span) * 82 - 9;

    const mapped = pitchContour.map((pt) => ({
      ...pt,
      xPct: Math.min(99, Math.max(1, (pt.time / audioDuration) * 100)),
      yPct: toY(pt.hz),
      semitonesFromMedian: medianHz > 0 ? Number((12 * Math.log2(pt.hz / medianHz)).toFixed(1)) : 0,
    }));

    const polylinePoints = mapped
      .map((p) => `${p.xPct.toFixed(2)},${p.yPct.toFixed(2)}`)
      .join(' ');

    // Sample clickable hotspots (~14 evenly distributed points)
    const step = Math.max(1, Math.floor(mapped.length / 14));
    const hotspots = mapped.filter((_, idx) => idx % step === 0);

    return {
      mapped,
      hotspots,
      polylinePoints,
      medianHz,
      medianY: toY(medianHz),
      minHz: Math.round(minHz),
      maxHz: Math.round(maxHz),
    };
  }, [pitchContour, attempt.medianPitchHz, audioDuration]);

  // Time ruler ticks (4 to 6 clean intervals)
  const rulerTicks = useMemo(() => {
    const count = 5;
    const ticks: { label: string; leftPct: number }[] = [];
    for (let i = 0; i <= count; i++) {
      const t = (i / count) * audioDuration;
      ticks.push({
        label: formatTime(t),
        leftPct: (i / count) * 100,
      });
    }
    return ticks;
  }, [audioDuration]);

  // Duration view scale
  const durationOverlay = useMemo(() => {
    const [minDur, maxDur] = talkConfig.durationRange;
    const maxScale = Math.max(audioDuration, maxDur);
    const startPct = Math.min(100, (minDur / maxScale) * 100);
    const endPct = Math.min(100, (maxDur / maxScale) * 100);
    const targetPct = Math.min(100, (talkConfig.targetDurationSeconds / maxScale) * 100);
    const actualEndPct = Math.min(100, (audioDuration / maxScale) * 100);
    return { startPct, widthPct: Math.max(2, endPct - startPct), targetPct, actualEndPct, maxScale };
  }, [talkConfig.durationRange, talkConfig.targetDurationSeconds, audioDuration]);

  const activeMarkersList =
    activeMetric === 'fillers'
      ? fillerMarkers
      : activeMetric === 'pauses'
      ? pauseMarkers
      : activeMetric === 'repetition'
      ? repeatMarkers
      : [];

  return (
    <div className="ds-card p-6 space-y-5">
      {attempt.audioUrl && <audio ref={audioRef} src={attempt.audioUrl} preload="auto" />}

      {/* Header + Selected Metric Summary + Audio Transport */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-[20px] font-bold text-[#14141A]">
              {activeMetricEval.name} Timeline
            </h3>
            <span className="text-[16px] font-bold text-[#14141A] bg-[#FFD23F] border border-[#14141A] px-3 py-0.5 rounded-full tabular-nums">
              {activeMetricEval.valueDisplay}
            </span>
            <span className="text-[14px] text-[#4A463F]">
              · Target: <strong className="text-[#14141A]">{activeMetricEval.targetDisplay}</strong>
            </span>
            {personalBest && (
              <span
                className={`text-[14px] font-semibold inline-flex items-center gap-1 tabular-nums ${
                  personalBest.beatsIt ? 'text-[#34D399]' : 'text-[#A1A1B5]'
                }`}
              >
                · <Award className="w-4 h-4" />
                {personalBest.beatsIt
                  ? 'New personal best'
                  : `Best: ${personalBest.valueDisplay}`}
              </span>
            )}
          </div>
          <p className="text-[14px] text-[#A1A1B5] leading-relaxed">
            {VIEW_DESCRIPTIONS[activeMetric]}
          </p>
        </div>

        {/* Audio Transport Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeMetric === 'repetition' && onOpenRepeatedDrawer && (
            <button
              type="button"
              onClick={onOpenRepeatedDrawer}
              className="ds-btn-secondary gap-2 px-4 text-[14px] whitespace-nowrap"
            >
              <Repeat className="w-4 h-4 text-[#22D3EE]" />
              <span>Repeated Words Drawer</span>
            </button>
          )}

          {attempt.audioUrl ? (
            <>
              <button
                type="button"
                onClick={togglePlay}
                className="ds-btn-primary gap-2 px-6 text-[14px] whitespace-nowrap"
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
                onClick={handleRestart}
                title="Restart audio"
                aria-label="Restart audio"
                className="ds-btn-secondary w-12 h-12 px-0"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          ) : (
            <span className="text-[14px] text-[#A1A1B5] inline-flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#22D3EE]" />
              <span>Visual timeline (no audio loaded)</span>
            </span>
          )}

          <div className="text-[14px] font-mono font-bold text-[#F4F4F8] ml-1 tabular-nums">
            {formatTime(currentTime)} / {formatTime(audioDuration)}
          </div>
        </div>
      </div>

      {/* 5-second clip indicator bar when playing from a marker */}
      {clipWindow && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-[16px] bg-[#1E1E28] border border-white/10 text-[14px]">
          <span className="text-[#F4F4F8] font-medium tabular-nums">
            Playing 5s clip around <strong className="font-bold text-[#22D3EE]">{clipWindow.label}</strong> (
            {formatTime(clipWindow.start)} – {formatTime(clipWindow.end)})
          </span>
          <button
            type="button"
            onClick={handleStopClip}
            className="ds-btn-secondary gap-1.5 px-4 text-[14px]"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop clip</span>
          </button>
        </div>
      )}

      {/* Central Large Interactive Timeline Stage */}
      <div className="space-y-2">
        <div
          ref={containerRef}
          onPointerDown={handleTrackPointerDown}
          className="relative h-52 sm:h-60 w-full rounded-[16px] bg-[#15151C] border border-white/10 cursor-crosshair overflow-hidden select-none touch-none"
        >
          {/* Dragged / Selected Section Highlight Bracket */}
          {displayedDragOrRange && (
            <div
              style={{
                left: `${(displayedDragOrRange.start / audioDuration) * 100}%`,
                width: `${Math.max(1, ((displayedDragOrRange.end - displayedDragOrRange.start) / audioDuration) * 100)}%`,
              }}
              className={`absolute top-0 bottom-0 pointer-events-none z-15 border-l-2 border-r-2 ${
                displayedDragOrRange.isPreview
                  ? 'bg-[#6366F1]/20 border-[#6366F1]'
                  : 'bg-[#22D3EE]/20 border-[#22D3EE]'
              }`}
            >
              <span className="absolute top-2 left-2 text-[12px] font-mono font-bold text-[#F4F4F8] bg-[#1E1E28] border border-white/10 px-2 py-0.5 rounded-[8px] whitespace-nowrap">
                {formatTime(displayedDragOrRange.start)} – {formatTime(displayedDragOrRange.end)}
              </span>
            </div>
          )}

          {/* Active 5-second surrounding clip highlight bracket */}
          {clipWindow && (
            <div
              style={{
                left: `${(clipWindow.start / audioDuration) * 100}%`,
                width: `${Math.max(1.5, ((clipWindow.end - clipWindow.start) / audioDuration) * 100)}%`,
              }}
              className="absolute top-0 bottom-0 bg-[#6366F1]/20 border-l border-r border-[#6366F1] pointer-events-none z-10"
            />
          )}

          {/* Base Audio Waveform Bars */}
          <div
            className={`absolute inset-0 flex items-center justify-between px-2 gap-[2px] pointer-events-none transition-opacity ${
              activeMetric === 'pace' || activeMetric === 'vocal_variation'
                ? 'opacity-30'
                : 'opacity-90'
            }`}
          >
            {peaks.map((peak, idx) => {
              const barPercent = peaks.length > 0 ? (idx / peaks.length) * 100 : 0;
              const isPlayed = barPercent <= progressPercent;

              return (
                <div
                  key={idx}
                  className="flex-1 flex flex-col justify-center items-center h-full"
                >
                  <div
                    style={{ height: `${Math.max(8, peak * 76)}%` }}
                    className={`w-full max-w-[4px] rounded-full transition-colors duration-100 ${
                      isPlayed ? 'bg-[#22D3EE]' : 'bg-white/15'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {/* VIEW: PAUSES (gap bands > 1s) */}
          {activeMetric === 'pauses' &&
            pauseMarkers.map((marker) => {
              const leftPercent = Math.min(98, Math.max(0, (marker.time / audioDuration) * 100));
              const rawWidth = ((marker.endTime - marker.time) / audioDuration) * 100;
              const widthPercent = Math.min(100 - leftPercent, Math.max(1.8, rawWidth));
              const isActive = activeMarkerId === marker.id;

              return (
                <button
                  key={marker.id}
                  type="button"
                  style={{ left: `${leftPercent}%`, width: `${widthPercent}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    activateSurroundingClip(
                      marker.id,
                      (marker.time + marker.endTime) / 2,
                      marker.wordIndices,
                      marker.label,
                      'pauses'
                    );
                  }}
                  onMouseEnter={() =>
                    setHoverInfo(
                      `${marker.label} (${formatTime(marker.time)} – ${formatTime(marker.endTime)}) · click to hear 5s`
                    )
                  }
                  onMouseLeave={() => setHoverInfo(null)}
                  aria-label={`${marker.label} at ${formatTime(marker.time)}`}
                  className={`absolute top-0 bottom-0 z-20 flex flex-col items-center justify-between py-2 transition-colors cursor-pointer border-l border-r ${
                    isActive
                      ? 'bg-[#6366F1]/30 border-[#6366F1]'
                      : 'bg-[#FBBF24]/20 border-[#FBBF24]/50 hover:bg-[#FBBF24]/30'
                  }`}
                >
                  <span className="text-[11px] font-mono font-bold text-[#F4F4F8] bg-[#1E1E28] border border-white/10 px-1.5 py-0.5 rounded whitespace-nowrap">
                    {marker.label.replace(' pause', '')}
                  </span>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FBBF24] border border-white/10" />
                </button>
              );
            })}

          {/* VIEW: FILLERS (interactive marker pins) */}
          {activeMetric === 'fillers' &&
            fillerMarkers.map((marker, idx) => {
              const leftPercent = Math.min(97.5, Math.max(2, (marker.time / audioDuration) * 100));
              const isActive = activeMarkerId === marker.id;
              const laneTop = (idx % 3) * 24 + 14;

              return (
                <button
                  key={marker.id}
                  type="button"
                  style={{ left: `${leftPercent}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    activateSurroundingClip(
                      marker.id,
                      marker.time,
                      marker.wordIndices,
                      `"${marker.label}" at ${formatTime(marker.time)}`,
                      'fillers'
                    );
                  }}
                  onMouseEnter={() =>
                    setHoverInfo(
                      `Filler "${marker.label}" at ${formatTime(marker.time)} · click to play 5s & scroll transcript`
                    )
                  }
                  onMouseLeave={() => setHoverInfo(null)}
                  aria-label={`Filler ${marker.label} at ${formatTime(marker.time)}`}
                  className="group absolute top-0 bottom-0 -translate-x-1/2 z-20 px-1.5 cursor-pointer flex flex-col items-center"
                >
                  <div
                    className={`w-0.5 h-full transition-colors ${
                      isActive ? 'bg-[#22D3EE]' : 'bg-[#6366F1] group-hover:bg-[#22D3EE]'
                    }`}
                  />
                  <span
                    style={{ top: `${laneTop}%` }}
                    className={`absolute px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap border border-white/10 transition-transform group-hover:scale-105 ${
                      isActive
                        ? 'bg-[#6366F1]/30 border-[#6366F1] text-[#22D3EE] scale-110'
                        : 'bg-[#FBBF24]/20 border-[#FBBF24]/50 text-[#FBBF24]'
                    }`}
                  >
                    {marker.label}
                  </span>
                </button>
              );
            })}

          {/* VIEW: REPEATS (interactive marker pins for repeated words & stammers) */}
          {activeMetric === 'repetition' &&
            repeatMarkers.map((marker, idx) => {
              const leftPercent = Math.min(97.5, Math.max(2, (marker.time / audioDuration) * 100));
              const isActive = activeMarkerId === marker.id;
              const laneTop = (idx % 3) * 24 + 14;

              return (
                <button
                  key={marker.id}
                  type="button"
                  style={{ left: `${leftPercent}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    activateSurroundingClip(
                      marker.id,
                      marker.time,
                      marker.wordIndices,
                      `"${marker.label}" at ${formatTime(marker.time)}`,
                      'repetition'
                    );
                  }}
                  onMouseEnter={() =>
                    setHoverInfo(
                      `${marker.detail}: "${marker.label}" at ${formatTime(marker.time)} · click to play 5s & jump`
                    )
                  }
                  onMouseLeave={() => setHoverInfo(null)}
                  aria-label={`${marker.detail} ${marker.label} at ${formatTime(marker.time)}`}
                  className="group absolute top-0 bottom-0 -translate-x-1/2 z-20 px-1.5 cursor-pointer flex flex-col items-center"
                >
                  <div
                    className={`w-0.5 h-full transition-colors ${
                      isActive ? 'bg-[#22D3EE]' : 'bg-[#6366F1] group-hover:bg-[#22D3EE]'
                    }`}
                  />
                  <span
                    style={{ top: `${laneTop}%` }}
                    className={`absolute px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap border border-white/10 transition-transform group-hover:scale-105 ${
                      isActive
                        ? 'bg-[#6366F1]/30 border-[#6366F1] text-[#22D3EE] scale-110'
                        : 'bg-[#A855F7]/20 border-[#A855F7]/50 text-[#A855F7]'
                    }`}
                  >
                    {marker.label}
                  </span>
                </button>
              );
            })}

          {/* VIEW: PACE (10-second WPM line + shaded target range) */}
          {activeMetric === 'pace' && paceChart && (
            <div className="absolute inset-0 z-20">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="w-full h-full pointer-events-none"
              >
                {/* Shaded target WPM range */}
                <rect
                  x="0"
                  y={paceChart.targetTopY}
                  width="100"
                  height={paceChart.targetHeight}
                  fill="#1F9D6B"
                  fillOpacity="0.16"
                />
                <line
                  x1="0"
                  y1={paceChart.targetTopY}
                  x2="100"
                  y2={paceChart.targetTopY}
                  stroke="#1F9D6B"
                  strokeOpacity="0.8"
                  strokeWidth="0.6"
                  strokeDasharray="1.5 1.5"
                />
                <line
                  x1="0"
                  y1={paceChart.targetTopY + paceChart.targetHeight}
                  x2="100"
                  y2={paceChart.targetTopY + paceChart.targetHeight}
                  stroke="#1F9D6B"
                  strokeOpacity="0.8"
                  strokeWidth="0.6"
                  strokeDasharray="1.5 1.5"
                />

                {/* Gradient/Cyan WPM polyline */}
                <polyline
                  fill="none"
                  stroke="#22D3EE"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  points={paceChart.polylinePoints}
                />
              </svg>

              {/* Direct target band label */}
              <div
                style={{ top: `${Math.max(4, paceChart.targetTopY)}%` }}
                className="absolute right-2 text-[11px] font-mono font-bold text-[#34D399] bg-[#34D399]/15 px-2.5 py-0.5 rounded-full border border-[#34D399]/40 pointer-events-none"
              >
                Target {paceChart.idealMin}–{paceChart.idealMax} WPM
              </div>

              {/* Clickable 10s window points */}
              {paceChart.points.map((pt) => {
                const markerId = `pace-${pt.index}`;
                const isActive = activeMarkerId === markerId;
                const dotColor =
                  pt.status === 'green'
                    ? 'bg-[#34D399]'
                    : pt.status === 'amber'
                    ? 'bg-[#FBBF24]'
                    : 'bg-[#FB7185]';

                return (
                  <button
                    key={markerId}
                    type="button"
                    style={{ left: `${pt.xPct}%`, top: `${pt.yPct}%` }}
                    onClick={(e) => {
                      e.stopPropagation();
                      activateSurroundingClip(
                        markerId,
                        pt.midTime,
                        [pt.anchorWordIndex],
                        `${pt.wpm} WPM (${formatTime(pt.start)}–${formatTime(pt.end)})`,
                        'pace'
                      );
                    }}
                    onMouseEnter={() =>
                      setHoverInfo(
                        `${formatTime(pt.start)}–${formatTime(pt.end)}: ${pt.wpm} WPM (${pt.wordCount} words) · click to hear 5s`
                      )
                    }
                    onMouseLeave={() => setHoverInfo(null)}
                    aria-label={`${formatTime(pt.start)} to ${formatTime(pt.end)}: ${pt.wpm} WPM`}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 p-1.5 cursor-pointer z-30"
                  >
                    <span
                      className={`block w-3.5 h-3.5 rounded-full border border-white/20 transition-transform group-hover:scale-125 ${
                        isActive ? 'bg-[#22D3EE] scale-150 ring-2 ring-[#6366F1]' : dotColor
                      }`}
                    />
                    <span className="hidden sm:block absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-mono font-bold text-[#F4F4F8] bg-[#1E1E28] border border-white/10 px-1.5 rounded whitespace-nowrap pointer-events-none">
                      {pt.wpm}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* VIEW: VOCAL VARIATION (pitch contour Hz) */}
          {activeMetric === 'vocal_variation' && (
            <div className="absolute inset-0 z-20">
              {attempt.hasEnoughVoicedAudio === false ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 bg-[#15151C]/90">
                  <p className="font-display text-[16px] font-bold text-[#FBBF24]">
                    Not enough voiced audio to measure
                  </p>
                  <p className="text-[14px] text-[#A1A1B5] mt-1">
                    Fewer than 50 voiced 40ms frames (70–400 Hz) were detected in this clip.
                  </p>
                </div>
              ) : pitchChart ? (
                <>
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="w-full h-full pointer-events-none"
                  >
                    {/* Median pitch reference line */}
                    <line
                      x1="0"
                      y1={pitchChart.medianY}
                      x2="100"
                      y2={pitchChart.medianY}
                      stroke="#64748B"
                      strokeOpacity="0.8"
                      strokeWidth="0.6"
                      strokeDasharray="1.5 1.5"
                    />
                    <polyline
                      fill="none"
                      stroke="#22D3EE"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                      points={pitchChart.polylinePoints}
                    />
                  </svg>

                  <div
                    style={{ top: `${Math.max(6, Math.min(82, pitchChart.medianY - 8))}%` }}
                    className="absolute right-2 text-[11px] font-mono font-bold text-[#F4F4F8] bg-[#1E1E28] px-2.5 py-0.5 rounded-full border border-white/10 pointer-events-none"
                  >
                    Median {pitchChart.medianHz} Hz
                  </div>

                  {pitchChart.hotspots.map((pt, idx) => {
                    const markerId = `pitch-${idx}`;
                    const isActive = activeMarkerId === markerId;
                    const stSign = pt.semitonesFromMedian >= 0 ? '+' : '';
                    return (
                      <button
                        key={markerId}
                        type="button"
                        style={{ left: `${pt.xPct}%`, top: `${pt.yPct}%` }}
                        onClick={(e) => {
                          e.stopPropagation();
                          activateSurroundingClip(
                            markerId,
                            pt.time,
                            [],
                            `${pt.hz} Hz at ${formatTime(pt.time)}`,
                            'vocal_variation'
                          );
                        }}
                        onMouseEnter={() =>
                          setHoverInfo(
                            `Pitch at ${formatTime(pt.time)}: ${pt.hz} Hz (${stSign}${pt.semitonesFromMedian} semitones vs median) · click to hear 5s`
                          )
                        }
                        onMouseLeave={() => setHoverInfo(null)}
                        aria-label={`Pitch ${pt.hz} Hz at ${formatTime(pt.time)}`}
                        className="group absolute -translate-x-1/2 -translate-y-1/2 p-1.5 cursor-pointer z-30"
                      >
                        <span
                          className={`block w-3 h-3 rounded-full border border-white/20 transition-transform group-hover:scale-150 ${
                            isActive
                              ? 'bg-[#22D3EE] scale-150 ring-2 ring-[#6366F1]'
                              : 'bg-[#6366F1]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[14px] text-[#A1A1B5] bg-[#15151C]/80">
                  Pitch spread: {attempt.metrics.vocalVariation.valueDisplay} (median{' '}
                  {attempt.medianPitchHz || '—'} Hz)
                </div>
              )}
            </div>
          )}

          {/* VIEW: DURATION (target duration range shaded + target line) */}
          {activeMetric === 'duration' && (
            <div className="absolute inset-0 z-20 pointer-events-none">
              <div
                style={{
                  left: `${durationOverlay.startPct}%`,
                  width: `${durationOverlay.widthPct}%`,
                }}
                className="absolute top-0 bottom-0 bg-[#34D399]/15 border-l border-r border-[#34D399]/50"
              />
              <div
                style={{ left: `${durationOverlay.targetPct}%` }}
                className="absolute top-0 bottom-0 border-l-2 border-dashed border-[#34D399]"
              >
                <span className="absolute top-2 left-1.5 text-[11px] font-mono font-bold text-[#34D399] bg-[#34D399]/15 border border-[#34D399]/40 px-2 py-0.5 rounded-full whitespace-nowrap">
                  Target {formatTime(talkConfig.targetDurationSeconds)}
                </span>
              </div>
              <div
                style={{ left: `${Math.min(94, durationOverlay.actualEndPct)}%` }}
                className="absolute bottom-2 -translate-x-1/2 text-[11px] font-mono font-bold text-[#F4F4F8] bg-[#6366F1] border border-white/20 px-2.5 py-0.5 rounded-full whitespace-nowrap"
              >
                Actual {formatTime(audioDuration)}
              </div>
            </div>
          )}

          {/* Live Cyan Playhead Line */}
          <div
            style={{ left: `${progressPercent}%` }}
            className="absolute top-0 bottom-0 w-0.5 bg-[#22D3EE] z-30 pointer-events-none transition-all duration-75"
          >
            <div className="w-3 h-3 -ml-[5px] rounded-full bg-[#22D3EE] border border-white/20 shadow-sm" />
          </div>
        </div>

        {/* Time Ruler */}
        <div className="relative h-5 w-full text-[12px] font-mono font-semibold text-[#A1A1B5] tabular-nums select-none">
          {rulerTicks.map((tick, idx) => (
            <span
              key={idx}
              style={{
                left: `${tick.leftPct}%`,
                transform:
                  idx === 0
                    ? 'translateX(0)'
                    : idx === rulerTicks.length - 1
                    ? 'translateX(-100%)'
                    : 'translateX(-50%)',
              }}
              className="absolute top-0"
            >
              {tick.label}
            </span>
          ))}
        </div>
      </div>

      {/* Interactive Marker Quick-Jump Strip (for Fillers / Pauses / Repeats) */}
      {activeMarkersList.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[14px] font-semibold text-[#A1A1B5] mr-1">
            Jump to event:
          </span>
          {activeMarkersList.slice(0, 12).map((marker) => {
            const isActive = activeMarkerId === marker.id;
            return (
              <button
                key={marker.id}
                type="button"
                onClick={() =>
                  activateSurroundingClip(
                    marker.id,
                    marker.kind === 'pauses' ? (marker.time + marker.endTime) / 2 : marker.time,
                    marker.wordIndices,
                    marker.kind === 'pauses'
                      ? marker.label
                      : `"${marker.label}" at ${formatTime(marker.time)}`,
                    activeMetric
                  )
                }
                className={`min-h-[48px] px-4 rounded-full text-[14px] font-semibold transition-colors cursor-pointer tabular-nums ${
                  isActive
                    ? 'bg-[#6366F1]/20 border-2 border-[#6366F1] text-[#22D3EE] shadow-sm'
                    : 'bg-[#1E1E28] text-[#F4F4F8] border border-white/10 hover:bg-[#252535]'
                }`}
              >
                {marker.label} · {formatTime(marker.time)}
              </button>
            );
          })}
          {activeMarkersList.length > 12 && (
            <span className="text-[14px] text-[#A1A1B5]">
              +{activeMarkersList.length - 12} more on timeline
            </span>
          )}
        </div>
      )}

      {/* Compact Range Bar + Hover Details Footer */}
      <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-[14px] text-[#A1A1B5]">
        {activeRangeBar ? (
          <div className="flex items-center gap-3 min-w-[220px] flex-1 max-w-sm">
            <span className="text-[14px] font-semibold text-[#F4F4F8] whitespace-nowrap">
              Target zone
            </span>
            <div className="relative h-3 flex-1 rounded-full bg-[#1E1E28] border border-white/10">
              <div
                style={{
                  left: `${activeRangeBar.targetStartPercent}%`,
                  width: `${activeRangeBar.targetWidthPercent}%`,
                }}
                className="absolute top-0 bottom-0 rounded-full bg-[#34D399]/25 border border-[#34D399]/50"
              />
              <div
                style={{ left: `${activeRangeBar.dotPercent}%` }}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-[#0A0A0F] ${
                  activeRangeBar.inTarget
                    ? 'bg-[#34D399]'
                    : activeMetricEval.status === 'red'
                    ? 'bg-[#FB7185]'
                    : 'bg-[#FBBF24]'
                }`}
              />
            </div>
          </div>
        ) : (
          <span className="text-[14px] text-[#A1A1B5]">{activeMetricEval.feedbackLabel}</span>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {selectedRange && onClearRange && (
            <button
              type="button"
              onClick={onClearRange}
              className="text-[14px] font-bold text-[#22D3EE] underline underline-offset-2 cursor-pointer"
            >
              Clear selection ({formatTime(selectedRange.start)}–{formatTime(selectedRange.end)})
            </button>
          )}
          <span className="text-[14px] text-[#A1A1B5] tabular-nums">
            {hoverInfo ||
              'Click markers to hear 5s · Drag across timeline to select a section · Click words to seek'}
          </span>
        </div>
      </div>
    </div>
  );
};
