import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NextRunGoal, SpeechAttempt } from '../types/speech';
import { TalkTypeConfig, formatTime } from '../config/talkTypes';
import { generateNextRunGoalOptions } from '../utils/scoreCalculator';
import { ProblemMoment, extractTopTwoProblemMoments } from '../utils/timelineMetrics';
import {
  Sparkles,
  ArrowRight,
  SkipForward,
  Play,
  Pause,
  RotateCcw,
  Target,
  Check,
  CheckCircle2,
  Eye,
  Compass,
  LayoutGrid,
} from 'lucide-react';

interface GuidedDebriefProps {
  attempt: SpeechAttempt;
  talkConfig: TalkTypeConfig;
  customFillers?: string[];
  onSaveNextRunGoal?: (goal: NextRunGoal) => void;
  onStartGuidedWalk?: () => void;
  onCompleteOrSkip: () => void;
}

export const GuidedDebrief: React.FC<GuidedDebriefProps> = ({
  attempt,
  talkConfig,
  customFillers = [],
  onSaveNextRunGoal,
  onStartGuidedWalk,
  onCompleteOrSkip,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Predict-then-reveal fillers
  const [guessInput, setGuessInput] = useState<string>('3');
  const [revealedGuess, setRevealedGuess] = useState<number | null>(null);

  // Step 2: Auto-play 2 biggest problem moments
  const moments: ProblemMoment[] = useMemo(
    () => extractTopTwoProblemMoments(attempt, talkConfig, customFillers),
    [attempt, talkConfig, customFillers]
  );
  const [activeMomentIndex, setActiveMomentIndex] = useState<number>(0);
  const [isSequencePlaying, setIsSequencePlaying] = useState<boolean>(false);
  const [playheadTime, setPlayheadTime] = useState<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Step 3: Goal options
  const goalOptions = useMemo(() => generateNextRunGoalOptions(attempt), [attempt]);
  const [selectedGoal, setSelectedGoal] = useState<NextRunGoal | null>(
    attempt.nextRunGoal || null
  );

  const audioDuration = Math.max(
    1,
    attempt.audioDuration || attempt.metrics?.duration?.rawNumericValue || 1
  );

  // Reset state when attempt changes
  useEffect(() => {
    setStep(1);
    setGuessInput('3');
    setRevealedGuess(null);
    setActiveMomentIndex(0);
    setIsSequencePlaying(false);
    setPlayheadTime(0);
    setSelectedGoal(attempt.nextRunGoal || null);
  }, [attempt.id]);

  // Keep selectedGoal synced if saved externally
  useEffect(() => {
    if (attempt.nextRunGoal) {
      setSelectedGoal(attempt.nextRunGoal);
    }
  }, [attempt.nextRunGoal]);

  // Automatically start playing Moment 1 when entering Step 2
  useEffect(() => {
    if (step !== 2) {
      setIsSequencePlaying(false);
      if (audioRef.current) {
        audioRef.current.pause();
      }
      return;
    }

    if (moments.length > 0) {
      startMomentPlayback(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const startMomentPlayback = (idx: number) => {
    const moment = moments[idx];
    if (!moment) return;

    setActiveMomentIndex(idx);
    setPlayheadTime(moment.startClip);
    setIsSequencePlaying(true);

    if (audioRef.current && attempt.audioUrl) {
      try {
        audioRef.current.currentTime = moment.startClip;
        audioRef.current.play().catch(() => {
          // Visual playhead timer continues cleanly if autoplay is blocked
        });
      } catch {
        // ignore seek errors
      }
    }
  };

  // Advance playhead automatically across Moment 1 -> Moment 2
  useEffect(() => {
    if (step !== 2 || !isSequencePlaying) return;
    const activeMoment = moments[activeMomentIndex];
    if (!activeMoment) return;

    const timer = window.setInterval(() => {
      const audio = audioRef.current;
      const audioActive = audio && attempt.audioUrl && !audio.paused;

      setPlayheadTime((prev) => {
        const next = audioActive ? audio.currentTime : prev + 0.1;
        if (next >= activeMoment.endClip) {
          if (activeMomentIndex + 1 < moments.length) {
            // Auto-advance to Moment 2
            const nextIdx = activeMomentIndex + 1;
            const nextMoment = moments[nextIdx];
            setActiveMomentIndex(nextIdx);
            if (audio && attempt.audioUrl) {
              try {
                audio.currentTime = nextMoment.startClip;
                audio.play().catch(() => {});
              } catch {
                // ignore
              }
            }
            return nextMoment.startClip;
          } else {
            // Finished playing both moments
            setIsSequencePlaying(false);
            if (audio) audio.pause();
            return activeMoment.endClip;
          }
        }
        return next;
      });
    }, 100);

    return () => window.clearInterval(timer);
  }, [step, isSequencePlaying, activeMomentIndex, moments, attempt.audioUrl]);

  const handleRevealPrediction = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsed = Math.max(0, Math.round(Number(guessInput) || 0));
    setRevealedGuess(parsed);
  };

  const handleTogglePlaySequence = () => {
    if (isSequencePlaying) {
      setIsSequencePlaying(false);
      if (audioRef.current) audioRef.current.pause();
    } else {
      const activeMoment = moments[activeMomentIndex] || moments[0];
      if (!activeMoment) return;
      if (playheadTime >= activeMoment.endClip - 0.1) {
        startMomentPlayback(0);
      } else {
        setIsSequencePlaying(true);
        if (audioRef.current && attempt.audioUrl) {
          audioRef.current.currentTime = playheadTime;
          audioRef.current.play().catch(() => {});
        }
      }
    }
  };

  const handleChooseGoal = (goal: NextRunGoal) => {
    setSelectedGoal(goal);
    onSaveNextRunGoal?.(goal);
  };

  const actualFillers = attempt.fillersCount;
  const guessDiff = revealedGuess !== null ? actualFillers - revealedGuess : 0;

  const currentMoment = moments[activeMomentIndex] || moments[0];
  const peaks = attempt.waveformPeaks || [];
  const chosenGoalLabel =
    selectedGoal?.label || goalOptions[0]?.label || 'Reduce fillers on your next run';

  const oneLineSummary = `Run #${attempt.attemptNumber} scored ${attempt.overallScore}/100 (${attempt.fillersCount} fillers, ${attempt.metrics.pace.rawNumericValue} WPM, ${attempt.longestPauseSeconds}s max pause) — next goal: ${chosenGoalLabel}.`;

  return (
    <div className="ds-card p-6 sm:p-8 space-y-6">
      {attempt.audioUrl && <audio ref={audioRef} src={attempt.audioUrl} preload="auto" />}

      {/* Top Debrief Progress Bar & Skip Button */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#D6CCBA]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-[#FFD23F] border border-[#14141A] text-[#14141A] inline-flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#12372A]">
                Guided Debrief · Step {step} of 4
              </span>
              <span className="text-[14px] text-[#4A463F]">Run #{attempt.attemptNumber}</span>
            </div>
            <h2 className="font-display text-[20px] sm:text-[24px] font-bold text-[#14141A]">
              {step === 1
                ? '1. Predict Before You See'
                : step === 2
                ? '2. Replay Your 2 Biggest Moments'
                : step === 3
                ? '3. Pick One Goal for Next Time'
                : '4. Your Debrief Summary'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onStartGuidedWalk && (
            <button
              type="button"
              onClick={onStartGuidedWalk}
              className="ds-btn-primary gap-2 text-[14px] whitespace-nowrap shrink-0"
            >
              <Compass className="w-4 h-4 text-[#FFD23F]" />
              <span>Yes, walk me through it</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCompleteOrSkip}
            className="ds-btn-secondary gap-2 text-[14px] whitespace-nowrap shrink-0"
          >
            <LayoutGrid className="w-4 h-4 text-[#14141A]" />
            <span>Data view</span>
          </button>
          <button
            type="button"
            onClick={onCompleteOrSkip}
            className="ds-btn-secondary gap-2 text-[14px] whitespace-nowrap shrink-0"
          >
            <SkipForward className="w-4 h-4 text-[#4A463F]" />
            <span>Skip to full dashboard</span>
          </button>
        </div>
      </div>

      {/* Stepper Dots */}
      <div className="grid grid-cols-4 gap-2">
        {[1, 2, 3, 4].map((num) => (
          <div
            key={num}
            className={`h-2 rounded-full transition-colors border border-[#14141A] ${
              num <= step ? 'bg-[#FF6B5B]' : 'bg-[#FFF9EE]'
            }`}
          />
        ))}
      </div>

      {/* STEP 1: Predict-then-reveal question */}
      {step === 1 && (
        <div className="space-y-6 py-2">
          <div className="ds-subcard p-6 space-y-5 max-w-2xl">
            <div>
              <h3 className="font-display text-[20px] font-bold text-[#14141A]">
                How many fillers do you think you used?
              </h3>
              <p className="text-[14px] text-[#4A463F] mt-1">
                Estimating first sharpens your awareness before seeing the exact count.
              </p>
            </div>

            {revealedGuess === null ? (
              <form onSubmit={handleRevealPrediction} className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setGuessInput((prev) => String(Math.max(0, (Number(prev) || 0) - 1)))
                    }
                    className="ds-btn-secondary w-12 px-0 font-bold text-[16px]"
                    aria-label="Decrease estimate"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={guessInput}
                    onChange={(e) => setGuessInput(e.target.value)}
                    aria-label="Estimated filler count"
                    className="ds-input w-24 px-3 py-2 text-center font-display text-[20px] font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setGuessInput((prev) => String((Number(prev) || 0) + 1))}
                    className="ds-btn-secondary w-12 px-0 font-bold text-[16px]"
                    aria-label="Increase estimate"
                  >
                    +
                  </button>
                </div>

                <button
                  type="submit"
                  className="ds-btn-primary gap-2 text-[14px]"
                >
                  <Eye className="w-4 h-4" />
                  <span>Reveal real number</span>
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-[16px] bg-[#FFFFFF] border border-[#14141A]">
                    <span className="text-[12px] font-bold uppercase tracking-wider text-[#4A463F] block">
                      Your guess
                    </span>
                    <span className="font-display text-[32px] font-bold text-[#14141A] tabular-nums mt-1 block">
                      {revealedGuess}
                    </span>
                  </div>

                  <div className="p-4 rounded-[16px] bg-[#FFD23F] border border-[#14141A]">
                    <span className="text-[12px] font-bold uppercase tracking-wider text-[#14141A] block">
                      Real number
                    </span>
                    <span className="font-display text-[32px] font-bold text-[#14141A] tabular-nums mt-1 block">
                      {actualFillers}
                    </span>
                    <span className="text-[14px] text-[#14141A] tabular-nums">
                      ({attempt.fillersPerMinute}/min across {formatTime(audioDuration)})
                    </span>
                  </div>
                </div>

                <p className="text-[16px] text-[#14141A] font-medium">
                  {guessDiff === 0
                    ? `Spot on! You estimated ${revealedGuess} and used ${actualFillers}.`
                    : guessDiff > 0
                    ? `You guessed ${revealedGuess}, and the recording had ${actualFillers} (${guessDiff} more than estimated).`
                    : `Nice awareness — you guessed ${revealedGuess}, and only used ${actualFillers} (${Math.abs(guessDiff)} fewer).`}
                </p>

                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="ds-btn-primary gap-2 text-[14px]"
                >
                  <span>Next: Play 2 key moments</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Auto-play the 2 biggest problem moments on the timeline */}
      {step === 2 && (
        <div className="space-y-6">
          {/* Interactive Debrief Timeline Strip */}
          <div className="ds-subcard p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[14px] font-semibold text-[#14141A]">
                Playing Moment {activeMomentIndex + 1} of {moments.length} automatically
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlaySequence}
                  className="ds-btn-primary gap-2 text-[14px]"
                >
                  {isSequencePlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                  <span>{isSequencePlaying ? 'Pause' : 'Play moments'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => startMomentPlayback(0)}
                  className="ds-btn-secondary gap-2 text-[14px]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Replay both</span>
                </button>
              </div>
            </div>

            {/* Waveform & Moments Track */}
            <div className="relative h-28 w-full rounded-[16px] bg-[#FFFFFF] border border-[#14141A] overflow-hidden">
              <div className="absolute inset-0 flex items-center justify-between px-2 gap-[2px]">
                {peaks.map((peak, idx) => (
                  <div key={idx} className="flex-1 flex items-center justify-center h-full">
                    <div
                      style={{ height: `${Math.max(10, peak * 76)}%` }}
                      className="w-full max-w-[4px] rounded-full bg-[#D6CCBA]"
                    />
                  </div>
                ))}
              </div>

              {moments.map((m, idx) => {
                const leftPct = (m.startClip / audioDuration) * 100;
                const widthPct = Math.max(
                  3,
                  ((m.endClip - m.startClip) / audioDuration) * 100
                );
                const isActive = idx === activeMomentIndex;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => startMomentPlayback(idx)}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute top-0 bottom-0 z-10 border-l-2 border-r-2 transition-colors cursor-pointer flex items-start justify-center pt-2 ${
                      isActive
                        ? 'bg-[#FF6B5B]/25 border-[#FF6B5B]'
                        : 'bg-[#FFD23F]/30 border-[#14141A] hover:bg-[#FFD23F]/45'
                    }`}
                  >
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#14141A] text-[#FFF4E0] whitespace-nowrap">
                      #{idx + 1} · {formatTime(m.time)}
                    </span>
                  </button>
                );
              })}

              {/* Moving Playhead */}
              <div
                style={{
                  left: `${Math.min(100, Math.max(0, (playheadTime / audioDuration) * 100))}%`,
                }}
                className="absolute top-0 bottom-0 w-0.5 bg-[#FF6B5B] z-20 pointer-events-none"
              />
            </div>

            {currentMoment && (
              <div className="p-4 rounded-[16px] bg-[#FFFFFF] border border-[#14141A] text-[14px] text-[#14141A] font-medium">
                <span className="text-[#12372A] font-bold mr-2">
                  Moment #{activeMomentIndex + 1}:
                </span>
                {currentMoment.caption}
              </div>
            )}
          </div>

          {/* 2 Moment Cards with Short Captions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {moments.map((m, idx) => {
              const isActive = idx === activeMomentIndex;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => startMomentPlayback(idx)}
                  className={`text-left p-4 rounded-[16px] border transition-colors cursor-pointer space-y-2 ${
                    isActive
                      ? 'bg-[#FFD23F] border-[#14141A] text-[#14141A]'
                      : 'bg-[#FFFFFF] border-[#14141A] hover:bg-[#FFF9EE] text-[#14141A]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[14px]">
                    <span className="font-bold text-[#14141A]">
                      Moment #{idx + 1} · {m.label}
                    </span>
                    <span className="text-[12px] font-mono text-[#4A463F]">
                      {formatTime(m.startClip)}–{formatTime(m.endClip)}
                    </span>
                  </div>
                  <p className="text-[14px] text-[#14141A] leading-relaxed">
                    {m.caption}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="ds-btn-secondary text-[14px]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="ds-btn-primary gap-2 text-[14px]"
            >
              <span>Next: Choose 1 goal</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Choose 1 of 3 next goals */}
      {step === 3 && (
        <div className="space-y-6">
          <p className="text-[16px] text-[#4A463F]">
            Pick one concrete target from your top 3 areas to focus on in Run #{attempt.attemptNumber + 1}.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {goalOptions.map((opt, idx) => {
              const isSelected =
                selectedGoal &&
                (selectedGoal.id === opt.id || selectedGoal.metricId === opt.metricId);

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChooseGoal(opt)}
                  className={`text-left rounded-[16px] p-5 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-[#14141A] bg-[#FFD23F] text-[#14141A]'
                      : 'border-[#14141A] bg-[#FFFFFF] hover:bg-[#FFF9EE] text-[#14141A]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold uppercase tracking-wider text-[#4A463F]">
                      Goal #{idx + 1}
                    </span>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#14141A] text-[#FFF4E0]">
                        <Check className="w-3.5 h-3.5" />
                        Selected
                      </span>
                    )}
                  </div>
                  <div className="font-display text-[18px] font-bold text-[#14141A] flex items-center gap-2">
                    <Target className="w-4 h-4 text-[#FF6B5B] shrink-0" />
                    <span>{opt.label}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="ds-btn-secondary text-[14px]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                if (!selectedGoal && goalOptions[0]) {
                  handleChooseGoal(goalOptions[0]);
                }
                setStep(4);
              }}
              className="ds-btn-primary gap-2 text-[14px]"
            >
              <span>Next: One-line summary</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: One-line summary */}
      {step === 4 && (
        <div className="space-y-6">
          <div className="p-6 rounded-[16px] border border-[#1F9D6B] bg-[#E7F6EF] space-y-3">
            <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[#125E40]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Your One-Line Summary</span>
            </div>
            <p className="font-display text-[20px] font-bold text-[#14141A] leading-relaxed">
              {oneLineSummary}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="ds-btn-secondary text-[14px]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={onCompleteOrSkip}
              className="ds-btn-primary gap-2 text-[14px]"
            >
              <span>Open full dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
