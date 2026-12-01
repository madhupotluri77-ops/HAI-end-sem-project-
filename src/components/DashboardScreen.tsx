import React, { useState, useRef } from 'react';
import {
  SpeechAttempt,
  StudyGroup,
  QuestionnaireAnswers,
  CoachingLevel,
  NegotiatedGoal,
  HighlightedSpan,
} from '../types/speech';
import { TALK_TYPE_CONFIGS, formatTime } from '../config/talkTypes';
import { PerformanceSummary } from './PerformanceSummary';
import { PracticeComparison } from './PracticeComparison';
import { TopThingsToFix } from './TopThingsToFix';
import { MetricCard } from './MetricCard';
import { ClarityPanel } from './ClarityPanel';
import { PersonalizedFeedbackPanel } from './PersonalizedFeedbackPanel';
import { WaveformViewer } from './WaveformViewer';
import { TranscriptViewer } from './TranscriptViewer';
import { RepeatedWordsInspector } from './RepeatedWordsInspector';
import { QuestionnaireCard } from './QuestionnaireCard';
import { computeDataQuality } from '../utils/scoreCalculator';
import {
  PlayCircle,
  BarChart2,
  Eye,
  EyeOff,
  Repeat,
  SlidersHorizontal,
  CheckCircle2,
  ArrowLeft,
  HelpCircle,
} from 'lucide-react';

interface DashboardScreenProps {
  attempt: SpeechAttempt;
  previousAttempt?: SpeechAttempt | null;
  studyGroup: StudyGroup;
  onSaveQuestionnaire: (attemptId: string, answers: QuestionnaireAnswers) => void;
  onPracticeAgain: () => void;
  onConfigureTarget?: () => void;
  onViewProgress: () => void;
  attemptsCount: number;
  coachingLevel?: CoachingLevel;
  onChangeCoachingLevel?: (level: CoachingLevel) => void;
  committedMetricId?: string | null;
  onSelectCommitment?: (metricId: string) => void;
  onSaveNegotiatedGoal?: (goal: NegotiatedGoal) => void;
  onDisagreeCue?: (metricId: string, reason: string) => void;
  onMarkIntentional?: (metricId: string, issueName: string) => void;
  onRateCue?: (metricId: string, rating: 'up' | 'down', reason?: string) => void;
  suppressedRules?: Record<string, { count: number; name: string }>;
  onUndoSuppression?: (issueType: string) => void;
  onUndoAdaptiveTargets?: () => void;
  onOpenCoachQuestions?: () => void;
  onExcludeFiller?: (word: string) => void;
  onEditTranscriptSpan?: (span: HighlightedSpan, replacement: string) => void;
}

const COACHING_LEVEL_TABS: { id: CoachingLevel; label: string }[] = [
  { id: 'just_data', label: 'Just show data' },
  { id: 'suggest', label: 'Suggest' },
  { id: 'coach_me', label: 'Coach me' },
];

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  attempt,
  previousAttempt,
  studyGroup,
  onSaveQuestionnaire,
  onPracticeAgain,
  onConfigureTarget,
  onViewProgress,
  attemptsCount,
  coachingLevel,
  onChangeCoachingLevel,
  committedMetricId,
  onSelectCommitment,
  onSaveNegotiatedGoal,
  onDisagreeCue,
  onMarkIntentional,
  onRateCue,
  suppressedRules,
  onUndoSuppression,
  onUndoAdaptiveTargets,
  onOpenCoachQuestions,
  onExcludeFiller,
  onEditTranscriptSpan,
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const [activeSelectedWord, setActiveSelectedWord] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'metrics' | 'repeated-words'>('metrics');

  const repeatedWordsRef = useRef<HTMLDivElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);

  const activeLevel: CoachingLevel = coachingLevel ?? attempt.coachingLevel ?? 'coach_me';

  const talkConfig = TALK_TYPE_CONFIGS[attempt.talkTypeId];
  const targetSec = attempt.targetDurationSeconds || talkConfig.targetDurationSeconds;
  const dataQuality = computeDataQuality(attempt.audioDuration, targetSec);

  // Group B (Practice alone) mode: show no feedback, only a thank-you and the questionnaire
  if (studyGroup === 'Practice alone') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 sm:py-14 space-y-6 animate-in fade-in duration-300">
        <div className="bg-white/90 dark:bg-stone-900/88 rounded-3xl p-8 sm:p-10 border border-stone-200 dark:border-stone-800 shadow-sm text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Run #{attempt.attemptNumber} • {talkConfig.name}
              </span>
              {attempt.isDemo && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                  Demo data
                </span>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-50">
              Thank you for your recording!
            </h2>
            <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              Your rehearsal has been recorded and saved for this session. Please complete the short questionnaire below.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onConfigureTarget && (
              <button
                type="button"
                onClick={onConfigureTarget}
                className="flex items-center gap-1.5 px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-sm font-semibold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Setup</span>
              </button>
            )}

            <button
              type="button"
              onClick={onPracticeAgain}
              className="flex items-center gap-2 px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md transition-all active:scale-95 cursor-pointer"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Practice Again</span>
            </button>
          </div>
        </div>

        <QuestionnaireCard
          attemptId={attempt.id}
          attemptNumber={attempt.attemptNumber}
          initialAnswers={attempt.questionnaire}
          onSaveAnswers={onSaveQuestionnaire}
        />
      </div>
    );
  }

  const handleInspectRepeatedWords = () => {
    setActiveSection('repeated-words');
    repeatedWordsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleWordSelect = (word: string | null) => {
    setActiveSelectedWord(word);
    if (word) {
      transcriptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleShowMeWhere = (metricId: string) => {
    if (metricId === 'repetition') {
      repeatedWordsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (metricId === 'pauses' || metricId === 'vocal_variation') {
      waveformRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      transcriptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 sm:py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top action header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white/90 dark:bg-stone-900/88 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Run #{attempt.attemptNumber}
            </span>
            {attempt.participantId && (
              <>
                <span className="text-stone-300 dark:text-stone-700">•</span>
                <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  {attempt.participantId}
                </span>
              </>
            )}
            <span className="text-stone-300 dark:text-stone-700">•</span>
            <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
              {talkConfig.name}
            </span>
            <span className="text-stone-300 dark:text-stone-700">•</span>
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Target: {formatTime(targetSec)}
            </span>
            {attempt.isDemo && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                Demo data
              </span>
            )}
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-50 tracking-tight mt-1">
            Speech Evaluation Dashboard
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5">
            Evaluation metrics, clarity review, transcript highlights, and tailored coaching from your rehearsal.
          </p>

          {attempt.selfFeeling && (
            <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-800 dark:text-indigo-200">
              <span>Your quick take: &ldquo;{attempt.selfFeeling}&rdquo;</span>
              <span className="text-indigo-400">•</span>
              <span>AI Pace: {attempt.metrics.pace.valueDisplay}</span>
            </div>
          )}

          {onChangeCoachingLevel && (
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700">
                {COACHING_LEVEL_TABS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => onChangeCoachingLevel(lvl.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                      activeLevel === lvl.id
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>

              {activeLevel === 'coach_me' && onOpenCoachQuestions && (
                <button
                  type="button"
                  onClick={onOpenCoachQuestions}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-900 hover:bg-amber-100 transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-3 h-3" />
                  <span>Coach reflection</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Header action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {onConfigureTarget && (
            <button
              type="button"
              onClick={onConfigureTarget}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Set Target</span>
            </button>
          )}

          {attemptsCount > 1 && (
            <button
              type="button"
              onClick={onViewProgress}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>Session Trends</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPracticeAgain}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Practice Again</span>
          </button>
        </div>
      </div>

      {/* Practice Comparison against Previous Attempt */}
      {previousAttempt && previousAttempt.id !== attempt.id && (
        <PracticeComparison currentAttempt={attempt} previousAttempt={previousAttempt} />
      )}

      {/* Prominent Overall Presentation Performance Summary */}
      <PerformanceSummary
        attempt={attempt}
        talkTypeName={talkConfig.name}
        onUndoAdaptiveTargets={onUndoAdaptiveTargets}
      />

      {/* Section View Tabs: Core 6 Metrics vs Repeated Words Inspector */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 dark:border-stone-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('metrics')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              activeSection === 'metrics'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 shadow-xs'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
            }`}
          >
            Core 6 Evaluation Features
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('repeated-words')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeSection === 'repeated-words'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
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

      {/* 6 Core Metric Cards */}
      {activeSection === 'metrics' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <MetricCard
            metric={attempt.metrics.duration}
            showDetails={showDetails}
            dataQuality={dataQuality.level}
          />
          <MetricCard
            metric={attempt.metrics.pace}
            showDetails={showDetails}
            dataQuality={dataQuality.level}
          />
          <MetricCard
            metric={attempt.metrics.fillers}
            showDetails={showDetails}
            dataQuality={dataQuality.level}
          />
          <MetricCard
            metric={attempt.metrics.repetition}
            showDetails={showDetails}
            onInspect={handleInspectRepeatedWords}
            inspectLabel="Inspect repeated words"
            dataQuality={dataQuality.level}
          />
          <MetricCard
            metric={attempt.metrics.pauses}
            showDetails={showDetails}
            dataQuality={dataQuality.level}
          />
          <MetricCard
            metric={attempt.metrics.vocalVariation}
            showDetails={showDetails}
            dataQuality={dataQuality.level}
          />
        </div>
      )}

      {/* Repeated Words Inspector */}
      <div ref={repeatedWordsRef}>
        <RepeatedWordsInspector
          repeatedWords={attempt.repeatedWordStats || []}
          activeSelectedWord={activeSelectedWord}
          onSelectWord={handleWordSelect}
          totalWordCount={attempt.wordCount}
        />
      </div>

      {/* Speech Clarity & Pronunciation (Suggest & Coach me) */}
      {activeLevel !== 'just_data' && (
        <ClarityPanel
          clarity={attempt.clarityAnalysis}
          onHighlightWord={(word) => handleWordSelect(word)}
        />
      )}

      {/* Personalized AI Feedback (Suggest & Coach me) */}
      {activeLevel !== 'just_data' && (
        <PersonalizedFeedbackPanel
          attempt={attempt}
          feedback={attempt.personalizedFeedback}
        />
      )}

      {/* Top 2 Priority Cues (gated by coachingLevel inside TopThingsToFix) */}
      <TopThingsToFix
        tips={attempt.topCoachingTips}
        attempt={attempt}
        onPracticeAgain={onPracticeAgain}
        onShowMeWhere={handleShowMeWhere}
        onDisagreeCue={onDisagreeCue}
        onMarkIntentional={onMarkIntentional}
        onRateCue={onRateCue}
        committedMetricId={committedMetricId}
        onSelectCommitment={onSelectCommitment}
        onSaveNegotiatedGoal={onSaveNegotiatedGoal}
        suppressedRules={suppressedRules}
        onUndoSuppression={onUndoSuppression}
        coachingLevel={activeLevel}
      />

      {/* Waveform with marked pauses */}
      <div ref={waveformRef}>
        <WaveformViewer
          peaks={attempt.waveformPeaks}
          pauses={attempt.pauses}
          audioDuration={attempt.audioDuration}
          audioUrl={attempt.audioUrl}
        />
      </div>

      {/* Transcript Analysis */}
      <div ref={transcriptRef}>
        <TranscriptViewer
          transcript={attempt.transcript}
          highlightSpans={attempt.highlightSpans}
          fillersCount={attempt.fillersCount}
          repetitionsCount={attempt.repetitionsCount}
          falseStartsCount={attempt.falseStartsCount}
          activeSelectedWord={activeSelectedWord}
          onClearSelectedWord={() => setActiveSelectedWord(null)}
          repeatedWordStats={attempt.repeatedWordStats || []}
          isEdited={attempt.isEdited}
          onExcludeFiller={onExcludeFiller}
          onEditTranscriptSpan={onEditTranscriptSpan}
        />
      </div>

      {/* Post-Dashboard 3-Question Questionnaire */}
      <QuestionnaireCard
        attemptId={attempt.id}
        attemptNumber={attempt.attemptNumber}
        initialAnswers={attempt.questionnaire}
        onSaveAnswers={onSaveQuestionnaire}
      />

      {/* Bottom Practice Again Bar */}
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 p-6 bg-stone-100 dark:bg-stone-900/60 rounded-3xl border border-stone-200/80 dark:border-stone-800/80">
        <div>
          <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
            Ready for another rehearsal?
          </h4>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Record another run to compare your score, speaking pace, fillers, duration, and vocal variation side by side.
          </p>
        </div>

        <button
          type="button"
          onClick={onPracticeAgain}
          className="w-full sm:w-auto px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 shrink-0"
        >
          <PlayCircle className="w-4 h-4" />
          <span>Practice Again</span>
        </button>
      </div>
    </div>
  );
};
