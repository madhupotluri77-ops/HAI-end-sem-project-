import React from 'react';
import { TALK_TYPES_LIST, buildEffectiveTalkConfig, formatTime } from '../config/talkTypes';
import { TalkTypeId } from '../types/speech';
import {
  Mic,
  Upload,
  Sparkles,
  Clock,
  Gauge,
  MessageSquareX,
  PauseCircle,
  ChevronDown,
  SlidersHorizontal,
} from 'lucide-react';

interface SetupScreenProps {
  selectedTalkType: TalkTypeId;
  onSelectTalkType: (typeId: TalkTypeId) => void;
  targetDurationSeconds: number;
  onChangeTargetDuration: (seconds: number) => void;
  onStartRecording: () => void;
  onOpenUpload: () => void;
  onTryDemo: () => void;
}

const DURATION_PRESETS = [
  { label: '1 min', seconds: 60 },
  { label: '2 min', seconds: 120 },
  { label: '3 min', seconds: 180 },
  { label: '5 min', seconds: 300 },
  { label: '7 min', seconds: 420 },
  { label: '10 min', seconds: 600 },
];

export const SetupScreen: React.FC<SetupScreenProps> = ({
  selectedTalkType,
  onSelectTalkType,
  targetDurationSeconds,
  onChangeTargetDuration,
  onStartRecording,
  onOpenUpload,
  onTryDemo,
}) => {
  const currentConfig = buildEffectiveTalkConfig(selectedTalkType, targetDurationSeconds);

  const mins = Math.floor(targetDurationSeconds / 60);
  const secs = targetDurationSeconds % 60;

  const updateMinsSecs = (newMins: number, newSecs: number) => {
    const clampedMins = Math.max(0, Math.min(30, newMins));
    const clampedSecs = Math.max(0, Math.min(59, newSecs));
    const total = Math.max(15, clampedMins * 60 + clampedSecs);
    onChangeTargetDuration(total);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12 space-y-8 animate-in fade-in duration-300">
      {/* Title & One-line description */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-900 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Presentation Coach for Students</span>
        </div>

        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
          SpeakSharp
        </h1>

        <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 max-w-xl mx-auto font-normal">
          Practise your speech, catch filler words and awkward pauses, and get actionable coaching tips before you present.
        </p>
      </div>

      {/* Talk Type Selection & Configurable Target Duration */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-6 sm:p-7 border border-stone-200 dark:border-stone-800 shadow-sm space-y-6">
        <div>
          <label
            htmlFor="talk-type-select"
            className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-2"
          >
            Select Talk Format
          </label>

          <div className="relative">
            <select
              id="talk-type-select"
              value={selectedTalkType}
              onChange={(e) => onSelectTalkType(e.target.value as TalkTypeId)}
              className="w-full appearance-none bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 rounded-2xl px-4 py-3.5 text-base font-bold text-stone-900 dark:text-stone-100 pr-10 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer transition-all"
            >
              {TALK_TYPES_LIST.map((talk) => (
                <option key={talk.id} value={talk.id}>
                  {talk.name} — {talk.tagline} (Default: {formatTime(talk.targetDurationSeconds)})
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-stone-400 pointer-events-none" />
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400 mt-2">
            {currentConfig.description}
          </p>
        </div>

        {/* Configurable Target Duration */}
        <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/70 dark:border-stone-700/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
              <span>Configure Target Duration</span>
            </div>
            <span className="text-xs font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
              {formatTime(currentConfig.targetDurationSeconds)} (Ideal ±5%: {formatTime(currentConfig.durationRange[0])}–{formatTime(currentConfig.durationRange[1])})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {DURATION_PRESETS.map((preset) => {
                const isActive = targetDurationSeconds === preset.seconds;
                return (
                  <button
                    key={preset.seconds}
                    type="button"
                    onClick={() => onChangeTargetDuration(preset.seconds)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-indigo-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Custom Minutes & Seconds */}
            <div className="flex items-center gap-2 ml-auto">
              <label className="flex items-center gap-1 text-xs text-stone-600 dark:text-stone-300">
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={mins}
                  onChange={(e) => updateMinsSecs(Number(e.target.value) || 0, secs)}
                  aria-label="Target duration minutes"
                  className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-center font-mono font-bold text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
                <span>m</span>
              </label>
              <label className="flex items-center gap-1 text-xs text-stone-600 dark:text-stone-300">
                <input
                  type="number"
                  min={0}
                  max={59}
                  step={5}
                  value={secs}
                  onChange={(e) => updateMinsSecs(mins, Number(e.target.value) || 0)}
                  aria-label="Target duration seconds"
                  className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-center font-mono font-bold text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
                <span>s</span>
              </label>
            </div>
          </div>
        </div>

        {/* Target Ranges Grid from Config */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-3">
            Target Benchmarks for {currentConfig.name}
          </h4>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* Target Duration */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Target Time</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                {formatTime(currentConfig.targetDurationSeconds)}
              </p>
              <p className="text-[11px] text-stone-500">
                Ideal: {formatTime(currentConfig.durationRange[0])}–{formatTime(currentConfig.durationRange[1])}
              </p>
            </div>

            {/* Target Pace */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <Gauge className="w-3.5 h-3.5" />
                <span>Ideal Pace</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                120–150
              </p>
              <p className="text-[11px] text-stone-500">Words per minute</p>
            </div>

            {/* Fillers Limit */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <MessageSquareX className="w-3.5 h-3.5" />
                <span>Ideal Fillers</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                0–2 / min
              </p>
              <p className="text-[11px] text-stone-500">"um", "uh", "like"</p>
            </div>

            {/* Pauses Limit */}
            <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/50 border border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-1">
                <PauseCircle className="w-3.5 h-3.5" />
                <span>Natural Pauses</span>
              </div>
              <p className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                0.5–2.0s
              </p>
              <p className="text-[11px] text-stone-500">Not penalized</p>
            </div>
          </div>
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={onStartRecording}
            className="flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-base shadow-md hover:shadow-lg transition-all duration-150 active:scale-98 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Mic className="w-4 h-4" />
            </div>
            <span>Start Recording</span>
          </button>

          <button
            type="button"
            onClick={onOpenUpload}
            className="flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700 font-bold text-base shadow-xs hover:shadow-sm transition-all duration-150 active:scale-98 cursor-pointer"
          >
            <Upload className="w-5 h-5 text-stone-500" />
            <span>Upload an audio file</span>
          </button>
        </div>

        <div className="text-center pt-2">
          <button
            type="button"
            onClick={onTryDemo}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40 border border-stone-200/80 dark:border-stone-800 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>No mic right now? <strong>Try a demo session</strong> with sample audio &amp; insights</span>
          </button>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-stone-100/70 dark:bg-stone-900/40 border border-stone-200/60 dark:border-stone-800/60 text-xs text-stone-500 dark:text-stone-400 text-center leading-relaxed">
        <strong>How it works:</strong> SpeakSharp records your rehearsal, runs a verbatim transcription and clarity check with Gemini, and computes repeatable audio, pace, pause, and repetition metrics in code.
      </div>
    </div>
  );
};
