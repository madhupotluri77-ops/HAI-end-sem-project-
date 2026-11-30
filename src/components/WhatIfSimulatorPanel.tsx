import React, { useState, useEffect, useMemo } from 'react';
import { SpeechAttempt } from '../types/speech';
import { TalkTypeConfig } from '../config/talkTypes';
import { WhatIfSimulationResult, simulateWhatIfScores } from '../utils/scoreCalculator';
import { Sliders, RotateCcw, TrendingUp, Info } from 'lucide-react';

interface WhatIfSimulatorPanelProps {
  attempt: SpeechAttempt;
  talkConfig: TalkTypeConfig;
  onSimulationChange?: (simulation: WhatIfSimulationResult | null) => void;
}

export const WhatIfSimulatorPanel: React.FC<WhatIfSimulatorPanelProps> = ({
  attempt,
  talkConfig,
  onSimulationChange,
}) => {
  const baselineFillers = Math.max(0, attempt.fillersCount);
  const baselineLongestPause = Number(Math.max(0, attempt.longestPauseSeconds).toFixed(1));
  const baselinePaceWpm = Math.max(40, Math.round(attempt.metrics.pace.rawNumericValue || 130));

  const minPauseSlider = baselineLongestPause > 0 ? Math.min(0.8, baselineLongestPause) : 0;
  const minPaceSlider = Math.min(70, baselinePaceWpm);
  const maxPaceSlider = Math.max(220, baselinePaceWpm);

  const [removeFillers, setRemoveFillers] = useState(0);
  const [targetLongestPause, setTargetLongestPause] = useState(baselineLongestPause);
  const [paceWpm, setPaceWpm] = useState(baselinePaceWpm);

  useEffect(() => {
    setRemoveFillers(0);
    setTargetLongestPause(baselineLongestPause);
    setPaceWpm(baselinePaceWpm);
  }, [attempt.id, baselineLongestPause, baselinePaceWpm]);

  const isModified =
    removeFillers > 0 ||
    Math.abs(targetLongestPause - baselineLongestPause) >= 0.05 ||
    paceWpm !== baselinePaceWpm;

  const simulation = useMemo(
    () =>
      simulateWhatIfScores(attempt, talkConfig, {
        removeFillers,
        targetLongestPauseSeconds: targetLongestPause,
        paceWpm,
      }),
    [attempt, talkConfig, removeFillers, targetLongestPause, paceWpm]
  );

  useEffect(() => {
    onSimulationChange?.(isModified ? simulation : null);
  }, [isModified, simulation, onSimulationChange]);

  const handleReset = () => {
    setRemoveFillers(0);
    setTargetLongestPause(baselineLongestPause);
    setPaceWpm(baselinePaceWpm);
  };

  return (
    <div className="ds-card p-6 space-y-6">
      {/* Header + Score Transition */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#FFF4E0] border border-[#14141A] text-[#14141A] inline-flex items-center justify-center shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#14141A]">
              What if? Score Simulator
            </h3>
            <p className="text-[14px] text-[#4A463F] mt-1">
              Drag the sliders to see how changing fillers, pauses, or pace affects your score and metric chips in real time.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="ds-subcard px-4 py-2 flex items-center gap-3">
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#4A463F]">
              Score
            </span>
            <span className="font-display text-[20px] font-bold text-[#14141A] tabular-nums">
              {isModified
                ? `${simulation.baselineScore} to ${simulation.simulatedScore}`
                : `${simulation.baselineScore}`}
            </span>
            {isModified && (
              <span
                className={`inline-flex items-center gap-1 text-[12px] font-bold px-2.5 py-0.5 rounded-full border tabular-nums ${
                  simulation.scoreDelta > 0
                    ? 'bg-[#E7F6EF] text-[#125E40] border-[#1F9D6B]'
                    : simulation.scoreDelta < 0
                    ? 'bg-[#FDECEC] text-[#9B1C20] border-[#E5484D]'
                    : 'bg-[#FFF9EE] text-[#4A463F] border-[#D6CCBA]'
                }`}
              >
                {simulation.scoreDelta > 0 ? `+${simulation.scoreDelta}` : simulation.scoreDelta} pts
                {simulation.scoreDelta > 0 ? ' up' : simulation.scoreDelta < 0 ? ' down' : ''}
              </span>
            )}
          </div>

          {isModified && (
            <button
              type="button"
              onClick={handleReset}
              className="ds-btn-secondary gap-2 text-[14px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Biggest Potential Gain Callout */}
      <div className="px-4 py-3 rounded-[16px] bg-[#E7F6EF] border border-[#1F9D6B] flex flex-wrap items-center justify-between gap-2 text-[14px]">
        <div className="flex items-center gap-2 text-[#14141A]">
          <TrendingUp className="w-4 h-4 text-[#125E40] shrink-0" />
          <span>
            <strong className="text-[#14141A]">Biggest potential gain:</strong>{' '}
            {simulation.biggestGain.gainPoints > 0 ? (
              <>
                <span className="font-bold text-[#125E40]">
                  {simulation.biggestGain.metricName} (+{simulation.biggestGain.gainPoints} pts)
                </span>{' '}
                by {simulation.biggestGain.targetSummary}.
              </>
            ) : (
              <span className="font-semibold text-[#125E40]">
                All metrics are already near or at peak target scores.
              </span>
            )}
          </span>
        </div>
      </div>

      {/* 3 Interactive Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Slider 1: Remove X fillers */}
        <div className="ds-subcard p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="whatif-fillers"
              className="text-[14px] font-semibold text-[#14141A]"
            >
              Remove {removeFillers} {removeFillers === 1 ? 'filler' : 'fillers'}
            </label>
            <span className="text-[12px] font-mono font-bold text-[#14141A] tabular-nums">
              {simulation.simulatedFillersCount} left ({simulation.simulatedFillersPerMinute}/m)
            </span>
          </div>
          <input
            id="whatif-fillers"
            type="range"
            min={0}
            max={baselineFillers}
            step={1}
            disabled={baselineFillers === 0}
            value={removeFillers}
            onChange={(e) => setRemoveFillers(Number(e.target.value))}
            className="w-full accent-[#FF6B5B] cursor-pointer disabled:opacity-40"
          />
          <div className="flex items-center justify-between text-[12px] text-[#4A463F] tabular-nums">
            <span>0 removed</span>
            <span>{baselineFillers} total</span>
          </div>
        </div>

        {/* Slider 2: Shorten longest pause */}
        <div className="ds-subcard p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="whatif-pause"
              className="text-[14px] font-semibold text-[#14141A]"
            >
              Shorten the longest pause
            </label>
            <span className="text-[12px] font-mono font-bold text-[#12372A] tabular-nums">
              {targetLongestPause.toFixed(1)}s
            </span>
          </div>
          <input
            id="whatif-pause"
            type="range"
            min={minPauseSlider}
            max={baselineLongestPause}
            step={0.1}
            disabled={baselineLongestPause <= minPauseSlider}
            value={targetLongestPause}
            onChange={(e) => setTargetLongestPause(Number(e.target.value))}
            className="w-full accent-[#14141A] cursor-pointer disabled:opacity-40"
          />
          <div className="flex items-center justify-between text-[12px] text-[#4A463F] tabular-nums">
            <span>{minPauseSlider.toFixed(1)}s</span>
            <span>Actual: {baselineLongestPause.toFixed(1)}s</span>
          </div>
        </div>

        {/* Slider 3: Change pace to N WPM */}
        <div className="ds-subcard p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="whatif-pace"
              className="text-[14px] font-semibold text-[#14141A]"
            >
              Change pace to {paceWpm} WPM
            </label>
            <span className="text-[12px] font-mono font-bold text-[#125E40] tabular-nums">
              Target {talkConfig.idealPaceRange[0]}–{talkConfig.idealPaceRange[1]}
            </span>
          </div>
          <input
            id="whatif-pace"
            type="range"
            min={minPaceSlider}
            max={maxPaceSlider}
            step={1}
            value={paceWpm}
            onChange={(e) => setPaceWpm(Number(e.target.value))}
            className="w-full accent-[#12372A] cursor-pointer"
          />
          <div className="flex items-center justify-between text-[12px] text-[#4A463F] tabular-nums">
            <span>{minPaceSlider} WPM</span>
            <span>Actual: {baselinePaceWpm} WPM</span>
          </div>
        </div>
      </div>

      {/* Required Disclaimer Label */}
      <div className="flex items-center gap-2 text-[14px] text-[#4A463F] pt-3 border-t border-[#D6CCBA]">
        <Info className="w-4 h-4 text-[#4A463F] shrink-0" />
        <span>Estimated from our scoring rules, not a prediction of your next run.</span>
      </div>
    </div>
  );
};
