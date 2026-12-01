import React, { useRef, useState, useEffect } from 'react';
import { PauseEvent } from '../types/speech';
import { formatTime } from '../config/talkTypes';
import { Play, Pause, RotateCcw, Volume2, Info } from 'lucide-react';
import { ProvenanceLabel } from './ProvenanceLabel';

interface WaveformViewerProps {
  peaks: number[];
  pauses: PauseEvent[];
  audioDuration: number;
  audioUrl?: string;
}

export const WaveformViewer: React.FC<WaveformViewerProps> = ({
  peaks,
  pauses,
  audioDuration,
  audioUrl,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [activePause, setActivePause] = useState<PauseEvent | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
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
  }, [audioUrl]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch((err) => console.warn('Playback error:', err));
    }
  };

  const handleRestart = () => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = 0;
    audioRef.current.play().catch((err) => console.warn('Playback error:', err));
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current || !audioDuration) return;
    const rect = containerRef.current.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const seekPercent = clickX / rect.width;
    const targetSeconds = seekPercent * audioDuration;

    if (audioRef.current) {
      audioRef.current.currentTime = targetSeconds;
      setCurrentTime(targetSeconds);
    }
  };

  const progressPercent = audioDuration > 0 ? (currentTime / audioDuration) * 100 : 0;

  return (
    <div className="bg-white dark:bg-stone-900 rounded-2xl p-5 border border-stone-200 dark:border-stone-800 shadow-sm">
      {/* Hidden audio element */}
      {audioUrl && <audio ref={audioRef} src={audioUrl} preload="auto" />}

      {/* Header with audio controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex flex-wrap items-center gap-2">
            <span>Speech Waveform &amp; Pauses</span>
            <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
              {pauses.length} {pauses.length === 1 ? 'pause' : 'pauses'} &ge; 0.5s
            </span>
            <ProvenanceLabel
              type="code"
              detail="Computed in code: Waveform amplitude peaks and silent pause boundaries (0.5s+, 2s+, 3s+) are measured directly from the decoded audio signal. Timestamps are approximate."
            />
          </h4>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Green marks natural pauses (0.5–2s), amber marks 2–3s pauses, and red marks pauses over 3s. Click waveform to seek.
          </p>
        </div>

        {/* Audio control buttons */}
        <div className="flex items-center gap-2">
          {audioUrl ? (
            <>
              <button
                type="button"
                onClick={togglePlay}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 text-xs font-semibold shadow-sm transition-transform active:scale-95 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span>{isPlaying ? 'Pause' : 'Play Audio'}</span>
              </button>

              <button
                type="button"
                onClick={handleRestart}
                title="Restart audio"
                className="p-1.5 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <span className="text-xs text-stone-400 flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5" />
              Preview mode
            </span>
          )}

          <div className="text-xs font-mono font-medium text-stone-600 dark:text-stone-400 ml-2">
            {formatTime(currentTime)} / {formatTime(audioDuration)}
          </div>
        </div>
      </div>

      {/* Waveform container */}
      <div
        ref={containerRef}
        onClick={handleSeek}
        className="relative h-24 w-full bg-stone-50 dark:bg-stone-950/60 rounded-xl border border-stone-200/80 dark:border-stone-800/80 cursor-pointer overflow-hidden select-none"
      >
        {/* Pause highlight zones on the waveform */}
        {pauses.map((pause, idx) => {
          const leftPercent = audioDuration > 0 ? (pause.start / audioDuration) * 100 : 0;
          const widthPercent =
            audioDuration > 0
              ? Math.max(1.5, ((pause.end - pause.start) / audioDuration) * 100)
              : 2;

          const isLong = pause.duration > 3.0;
          const isWarning = pause.duration > 2.0 && pause.duration <= 3.0;
          const zoneClass = isLong
            ? 'bg-rose-400/25 dark:bg-rose-500/25 border-rose-500/60 hover:bg-rose-400/40'
            : isWarning
              ? 'bg-amber-400/25 dark:bg-amber-400/25 border-amber-500/60 hover:bg-amber-400/40'
              : 'bg-emerald-400/15 dark:bg-emerald-400/20 border-emerald-500/40 hover:bg-emerald-400/30';
          const badgeClass = isLong
            ? 'text-rose-800 dark:text-rose-200 bg-rose-100/90 dark:bg-rose-950/90'
            : isWarning
              ? 'text-amber-800 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/90'
              : 'text-emerald-800 dark:text-emerald-200 bg-emerald-100/90 dark:bg-emerald-950/90';

          return (
            <div
              key={idx}
              style={{ left: `${leftPercent}%`, width: `${widthPercent}%` }}
              onMouseEnter={() => setActivePause(pause)}
              onMouseLeave={() => setActivePause(null)}
              className={`absolute top-0 bottom-0 border-l border-r transition-colors z-10 flex items-end justify-center pb-1 ${zoneClass}`}
            >
              <span
                className={`hidden sm:inline-block text-[9px] font-mono font-bold px-1 rounded shadow-xs ${badgeClass}`}
              >
                {pause.duration}s
              </span>
            </div>
          );
        })}

        {/* Playback Progress Line */}
        <div
          style={{ left: `${progressPercent}%` }}
          className="absolute top-0 bottom-0 w-0.5 bg-indigo-600 dark:bg-indigo-400 z-20 pointer-events-none transition-all duration-75"
        >
          <div className="w-2.5 h-2.5 -ml-1 rounded-full bg-indigo-600 dark:bg-indigo-400 shadow-sm" />
        </div>

        {/* Waveform Bars */}
        <div className="absolute inset-0 flex items-center justify-between px-2 gap-[2px]">
          {peaks.map((peak, idx) => {
            const barPercent = (idx / peaks.length) * 100;
            const isPlayed = barPercent <= progressPercent;

            return (
              <div
                key={idx}
                className="flex-1 flex flex-col justify-center items-center h-full"
              >
                <div
                  style={{ height: `${Math.max(6, peak * 80)}%` }}
                  className={`w-full max-w-[4px] rounded-full transition-colors duration-100 ${
                    isPlayed
                      ? 'bg-indigo-600 dark:bg-indigo-400'
                      : 'bg-stone-300 dark:bg-stone-700'
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Pause Tooltip / Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
        <div className="flex flex-wrap items-center gap-3.5">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-emerald-400/35 border border-emerald-500/60 inline-block" />
            <span>Natural (0.5–2s)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-amber-400/40 border border-amber-500/60 inline-block" />
            <span>Warning (2–3s)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-rose-400/40 border border-rose-500/60 inline-block" />
            <span>Long (&gt;3s)</span>
          </div>
        </div>

        {activePause ? (
          <div className="text-stone-700 dark:text-stone-200 font-semibold flex items-center gap-1">
            <Info className="w-3.5 h-3.5 text-amber-500" />
            <span>
              {activePause.duration > 3.0
                ? 'Long pause'
                : activePause.duration > 2.0
                  ? 'Warning pause'
                  : 'Natural pause'}
              : {activePause.duration}s ({formatTime(activePause.start)}–{formatTime(activePause.end)})
            </span>
          </div>
        ) : (
          <span>Hover a highlighted zone to inspect pause duration</span>
        )}
      </div>
    </div>
  );
};
