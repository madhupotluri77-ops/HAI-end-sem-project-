import React, { useState, useRef } from 'react';
import { SpeechAttempt } from '../types/speech';
import { TALK_TYPE_CONFIGS } from '../config/talkTypes';
import { ScoreRing } from './ScoreRing';
import { TopThingsToFix } from './TopThingsToFix';
import { MetricCard } from './MetricCard';
import { WaveformViewer } from './WaveformViewer';
import { TranscriptViewer } from './TranscriptViewer';
import { RepeatedWordsInspector } from './RepeatedWordsInspector';
import {
  PlayCircle,
  BarChart2,
  Eye,
  EyeOff,
  Sparkles,
  TrendingUp,
  Repeat,
  CheckCircle2,
  Footprints,
  ArrowRight,
} from 'lucide-react';

interface DashboardScreenProps {
  attempt: SpeechAttempt;
  previousAttempt?: SpeechAttempt | null;
  onPracticeAgain: () => void;
  onViewProgress: () => void;
  attemptsCount: number;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  attempt,
  previousAttempt,
  onPracticeAgain,
  onViewProgress,
  attemptsCount,
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const [activeSelectedWord, setActiveSelectedWord] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'metrics' | 'repeated-words'>('metrics');

  const repeatedWordsRef = useRef<HTMLDivElement | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);

  const talkConfig = TALK_TYPE_CONFIGS[attempt.talkTypeId];

  // Jump to repeated words section
  const handleInspectRepeatedWords = () => {
    setActiveSection('repeated-words');
    repeatedWordsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // When a word is clicked in the inspector, scroll to transcript
  const handleWordSelect = (word: string | null) => {
    setActiveSelectedWord(word);
    if (word) {
      transcriptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Compute delta comparison against previous attempt (Cricket Coach "How much you've improved" feedback)
  const renderImprovementBanner = () => {
    if (!previousAttempt || previousAttempt.id === attempt.id) {
      return null;
    }

    const scoreDelta = attempt.overallScore - previousAttempt.overallScore;
    const fillerDelta = previousAttempt.fillersCount - attempt.fillersCount;
    const fillerPercent =
      previousAttempt.fillersCount > 0
        ? Math.round((fillerDelta / previousAttempt.fillersCount) * 100)
        : 0;

    const pauseDelta = Number(
      (previousAttempt.longestPauseSeconds - attempt.longestPauseSeconds).toFixed(1)
    );

    return (
      <div className="p-5 rounded-3xl bg-linear-to-r from-emerald-50 via-teal-50 to-indigo-50 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-indigo-950/30 border border-emerald-200/80 dark:border-emerald-800/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-xl bg-emerald-600 text-white shadow-xs">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-stone-900 dark:text-stone-50">
                Coach's Review: Here's how you've improved!
              </h4>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Compared to Run #{previousAttempt.attemptNumber}
              </p>
            </div>
          </div>

          <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
            {scoreDelta >= 0 ? `+${scoreDelta} pts score improvement` : `${scoreDelta} pts`}
          </span>
        </div>

        {/* Comparison chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {/* Fillers comparison */}
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-stone-900/80 border border-emerald-100 dark:border-emerald-900/40 text-xs">
            <span className="text-[11px] font-semibold text-stone-500 block">Filler Words</span>
            <span className="font-extrabold text-stone-900 dark:text-stone-100">
              {previousAttempt.fillersCount} → {attempt.fillersCount}
            </span>
            {fillerPercent > 0 && (
              <span className="block text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                ↓ {fillerPercent}% reduction
              </span>
            )}
          </div>

          {/* Longest pause comparison */}
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-stone-900/80 border border-emerald-100 dark:border-emerald-900/40 text-xs">
            <span className="text-[11px] font-semibold text-stone-500 block">Longest Pause</span>
            <span className="font-extrabold text-stone-900 dark:text-stone-100">
              {previousAttempt.longestPauseSeconds}s → {attempt.longestPauseSeconds}s
            </span>
            {pauseDelta > 0 && (
              <span className="block text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                ↓ {pauseDelta}s shorter
              </span>
            )}
          </div>

          {/* Pace comparison */}
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-stone-900/80 border border-emerald-100 dark:border-emerald-900/40 text-xs">
            <span className="text-[11px] font-semibold text-stone-500 block">Pace (WPM)</span>
            <span className="font-extrabold text-stone-900 dark:text-stone-100">
              {previousAttempt.metrics.pace.rawNumericValue} → {attempt.metrics.pace.rawNumericValue}
            </span>
            <span className="block text-[10px] font-semibold text-stone-500">
              Target: {talkConfig.idealPaceRange[0]}–{talkConfig.idealPaceRange[1]}
            </span>
          </div>

          {/* False starts & repetitions */}
          <div className="p-2.5 rounded-xl bg-white/80 dark:bg-stone-900/80 border border-emerald-100 dark:border-emerald-900/40 text-xs">
            <span className="text-[11px] font-semibold text-stone-500 block">False Starts</span>
            <span className="font-extrabold text-stone-900 dark:text-stone-100">
              {previousAttempt.repetitionsCount} → {attempt.repetitionsCount}
            </span>
            <span className="block text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              {attempt.repetitionsCount === 0 ? '✓ Zero false starts' : 'Improved continuity'}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top action header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Run #{attempt.attemptNumber}
            </span>
            <span className="text-stone-300 dark:text-stone-700">•</span>
            <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
              {talkConfig.name}
            </span>
            {attempt.isDemo && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                Demo Session
              </span>
            )}
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-50 tracking-tight mt-1">
            Speech Evaluation
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5">
            Repeatable audio & rhythm metrics calculated strictly from your rehearsal.
          </p>
        </div>

        {/* Header action buttons */}
        <div className="flex items-center gap-2">
          {attemptsCount > 1 && (
            <button
              type="button"
              onClick={onViewProgress}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>Session Trends</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPracticeAgain}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-transform active:scale-95 cursor-pointer"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Practise Again</span>
          </button>
        </div>
      </div>

      {/* Cricket Coach Improvement Review Banner (When comparing against prior run) */}
      {renderImprovementBanner()}

      {/* Hero Overview: Score Ring & Top 2 Things to Fix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Overall Score Card */}
        <div className="lg:col-span-4 bg-white dark:bg-stone-900 rounded-3xl p-6 border border-stone-200 dark:border-stone-800 shadow-sm flex flex-col items-center justify-center text-center">
          <ScoreRing score={attempt.overallScore} size={150} />

          <div className="mt-4 pt-4 border-t border-stone-100 dark:border-stone-800 w-full text-center">
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Computed in code based on proximity to {talkConfig.name} targets.
            </p>
          </div>
        </div>

        {/* Top 2 Things to Fix (Chosen in code) */}
        <div className="lg:col-span-8">
          <TopThingsToFix
            tips={attempt.topCoachingTips}
            onPracticeAgain={onPracticeAgain}
          />
        </div>
      </div>

      {/* Section View Tabs: Core Metrics vs Repeated Words Inspector */}
      <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('metrics')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              activeSection === 'metrics'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 shadow-xs'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
            }`}
          >
            Core Speech Metrics
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('repeated-words')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeSection === 'repeated-words'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            <span>Repeated Words Inspector</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/20">
              {attempt.repeatedWordStats?.length || 0}
            </span>
          </button>
        </div>

        {activeSection === 'metrics' && (
          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
          >
            {showDetails ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showDetails ? 'Hide details' : 'See details'}</span>
          </button>
        )}
      </div>

      {/* Mode 1: Core 6 Metric Cards */}
      {activeSection === 'metrics' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <MetricCard metric={attempt.metrics.duration} showDetails={showDetails} />
          <MetricCard metric={attempt.metrics.pace} showDetails={showDetails} />
          <MetricCard metric={attempt.metrics.fillers} showDetails={showDetails} />
          <MetricCard
            metric={attempt.metrics.repetition}
            showDetails={showDetails}
            onInspect={handleInspectRepeatedWords}
            inspectLabel="Inspect repeated words"
          />
          <MetricCard metric={attempt.metrics.pauses} showDetails={showDetails} />
          <MetricCard metric={attempt.metrics.vocalVariation} showDetails={showDetails} />
        </div>
      )}

      {/* Mode 2: Repeated Words Inspector (Dedicated feature requested by user) */}
      <div ref={repeatedWordsRef}>
        <RepeatedWordsInspector
          repeatedWords={attempt.repeatedWordStats || []}
          activeSelectedWord={activeSelectedWord}
          onSelectWord={handleWordSelect}
          totalWordCount={attempt.wordCount}
        />
      </div>

      {/* Waveform with marked pauses > 1s */}
      <WaveformViewer
        peaks={attempt.waveformPeaks}
        pauses={attempt.pauses}
        audioDuration={attempt.audioDuration}
        audioUrl={attempt.audioUrl}
      />

      {/* Highlighted Verbatim Transcript */}
      <div ref={transcriptRef}>
        <TranscriptViewer
          transcript={attempt.transcript}
          highlightSpans={attempt.highlightSpans}
          fillersCount={attempt.fillersCount}
          repetitionsCount={attempt.repetitionsCount}
          fillerList={attempt.fillerList}
          activeSelectedWord={activeSelectedWord}
          onClearSelectedWord={() => setActiveSelectedWord(null)}
          repeatedWordStats={attempt.repeatedWordStats || []}
        />
      </div>

      {/* Bottom Practise Again Bar */}
      <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 p-6 bg-stone-100 dark:bg-stone-900/60 rounded-3xl border border-stone-200/80 dark:border-stone-800/80">
        <div>
          <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
            Ready for your next run?
          </h4>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Focus on your top 2 priorities and watch your metrics climb.
          </p>
        </div>

        <button
          type="button"
          onClick={onPracticeAgain}
          className="w-full sm:w-auto px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md transition-transform active:scale-95 cursor-pointer flex items-center justify-center gap-2"
        >
          <PlayCircle className="w-4 h-4" />
          <span>Practise Again</span>
        </button>
      </div>
    </div>
  );
};
