import React, { useState, useEffect, useRef, Component } from 'react';
import {
  TalkTypeId,
  StudyGroup,
  SpeechAttempt,
  TranscriptWord,
  CoachingTip,
  ClarityAnalysis,
  PersonalizedFeedback,
  QuestionnaireAnswers,
  ErrorNotice,
  SetupOptions,
  CoachingLevel,
  NegotiatedGoal,
  HighlightedSpan,
  PreliminaryAudioInsights,
} from './types/speech';
import { TALK_TYPE_CONFIGS, buildEffectiveTalkConfig } from './config/talkTypes';
import { Navbar } from './components/Navbar';
import { SetupScreen } from './components/SetupScreen';
import { RecordScreen } from './components/RecordScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { ProgressScreen } from './components/ProgressScreen';
import { CreatorDashboard } from './components/CreatorDashboard';
import { AudioUploader } from './components/AudioUploader';
import { PrivacyAndCapabilitiesModal } from './components/PrivacyAndCapabilitiesModal';
import { PreVerdictCheckModal } from './components/PreVerdictCheckModal';
import { ConsentModal } from './components/ConsentModal';
import { AskCoachFloatingChat } from './components/AskCoachFloatingChat';
import {
  PresentationRoomCanvas,
  RoomStation,
} from './components/PresentationRoomCanvas';
import {
  analyzeAudioBlob,
  transcodeToMono16kWav,
  blobToBase64,
} from './utils/audioAnalysis';
import { analyzeTranscriptText, LANGUAGE_FILLER_PACKS } from './utils/textAnalysis';
import {
  computeSpeechScores,
  buildAdaptiveTalkConfig,
  evaluateNegotiatedGoal,
  recomputeAttemptWithConfig,
} from './utils/scoreCalculator';
import { createDemoSessions, createDemoAudioBlob } from './utils/demoData';

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected display error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-stone-950 p-6">
          <div className="max-w-md w-full bg-white dark:bg-stone-900 rounded-3xl p-7 border border-stone-200 dark:border-stone-800 shadow-sm text-center space-y-4">
            <h2 className="text-xl font-extrabold text-stone-900 dark:text-stone-100">
              Something went wrong
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-5 py-2.5 rounded-full bg-indigo-600 text-white text-xs font-bold cursor-pointer"
            >
              Return to SpeakSharp
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

class StructuredAnalysisError extends Error {
  notice: ErrorNotice;
  constructor(notice: ErrorNotice) {
    super(notice.whatHappened);
    this.notice = notice;
  }
}

const readInitialStudyUrlParams = (): {
  id: string;
  group: StudyGroup;
  locked: boolean;
} => {
  try {
    const params = new URLSearchParams(window.location.search);
    const id = (params.get('id') || '').trim();
    const rawGroup = (params.get('group') || '').trim().toLowerCase();
    const locked = Boolean(id || rawGroup);
    const group: StudyGroup =
      rawGroup === 'b' ||
      rawGroup === 'practice alone' ||
      rawGroup === 'practice_alone' ||
      rawGroup === 'alone'
        ? 'Practice alone'
        : 'Coach';
    return { id, group, locked };
  } catch {
    return { id: '', group: 'Coach', locked: false };
  }
};

export default function App() {
  const [initialUrlStudy] = useState(readInitialStudyUrlParams);
  const [mode, setMode] = useState<'student' | 'creator'>('student');
  // Student session token held strictly in React memory (never localStorage/sessionStorage)
  const studentTokenRef = useRef<string | null>(null);
  const tokenParticipantRef = useRef<string>('');

  // Student session identity & settings (from URL parameters if present)
  const [participantId, setParticipantId] = useState<string>(initialUrlStudy.id);
  const [studyGroup, setStudyGroup] = useState<StudyGroup>(initialUrlStudy.group);
  const [urlLocked] = useState<boolean>(initialUrlStudy.locked);
  const [researcherMode, setResearcherMode] = useState<boolean>(false);
  const [selectedTalkType, setSelectedTalkType] = useState<TalkTypeId>('pitch');
  const [targetDurationSeconds, setTargetDurationSeconds] = useState<number>(
    TALK_TYPE_CONFIGS.pitch.targetDurationSeconds
  );
  const [currentScreen, setCurrentScreen] = useState<
    'setup' | 'record' | 'dashboard' | 'progress'
  >('setup');

  // Strict per-student in-memory attempts (never loaded from cross-student localStorage)
  const [attempts, setAttempts] = useState<SpeechAttempt[]>([]);
  const [currentAttempt, setCurrentAttempt] = useState<SpeechAttempt | null>(null);

  // Analysis state
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState('');
  const [analysisStep, setAnalysisStep] = useState<1 | 2 | 3 | 4>(1);
  const [preliminaryInsights, setPreliminaryInsights] =
    useState<PreliminaryAudioInsights | null>(null);
  const [selfFeeling, setSelfFeeling] = useState<string | null>(null);
  const selfFeelingRef = useRef<string | null>(null);
  const analysisControlRef = useRef<{
    cancelled: boolean;
    controller: AbortController | null;
  }>({ cancelled: false, controller: null });
  const [analysisError, setAnalysisError] = useState<ErrorNotice | null>(null);
  const [failedAudioBlob, setFailedAudioBlob] = useState<Blob | null>(null);

  // Audio Upload Modal
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  // Capabilities & Privacy Modal
  const [capabilitiesModalTab, setCapabilitiesModalTab] = useState<
    'capabilities' | 'privacy' | null
  >(null);

  // Setup configuration (custom fillers, language mix, coaching style & level, standard/adaptive targets)
  const [setupOptions, setSetupOptions] = useState<SetupOptions>({
    customFillers: [],
    languageMix: 'en',
    coachingStyle: 'encouraging',
    coachingLevel: 'coach_me',
    targetMode: 'standard',
    accentNoPenalty: true,
  });
  const [committedMetricId, setCommittedMetricId] = useState<string | null>(null);
  const [pendingRevealAttempt, setPendingRevealAttempt] =
    useState<SpeechAttempt | null>(null);
  const [awaitingRevealAttemptId, setAwaitingRevealAttemptId] =
    useState<string | null>(null);
  const [consentedParticipants, setConsentedParticipants] = useState<
    Record<string, boolean>
  >({});
  const [consentPendingAction, setConsentPendingAction] = useState<
    'record' | 'upload' | null
  >(null);
  const [intentionalRunsByIssue, setIntentionalRunsByIssue] = useState<
    Record<string, { runIds: string[]; name: string }>
  >({});
  const [suppressedRules, setSuppressedRules] = useState<
    Record<string, { count: number; name: string }>
  >({});

  // 3D Presentation Room Explorer & camera station state
  const [isRoomExplorer, setIsRoomExplorer] = useState(false);
  const [manualRoomStation, setManualRoomStation] = useState<RoomStation | null>(null);

  // Dark mode preference (UI theme only)
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('speaksharp_dark_mode');
      if (stored !== null) return stored === 'true';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      if (isDarkMode) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('speaksharp_dark_mode', 'true');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('speaksharp_dark_mode', 'false');
      }
    } catch {
      // ignore localStorage error
    }
  }, [isDarkMode]);

  const handleSelectTalkType = (typeId: TalkTypeId) => {
    setSelectedTalkType(typeId);
    setTargetDurationSeconds(TALK_TYPE_CONFIGS[typeId].targetDurationSeconds);
  };

  /**
   * Changing Student ID clears any previous student's visible attempts & session token
   * so each student strictly sees only their own practice data.
   */
  const handleChangeParticipantId = (nextId: string) => {
    setParticipantId(nextId);
    const normalizedNext = nextId.trim().toLowerCase();
    const normalizedActive = tokenParticipantRef.current.trim().toLowerCase();

    if (normalizedActive && normalizedNext !== normalizedActive) {
      studentTokenRef.current = null;
      tokenParticipantRef.current = '';
      setIntentionalRunsByIssue({});
      setSuppressedRules({});
      setCommittedMetricId(null);
      if (attempts.length > 0 || currentAttempt !== null) {
        setAttempts([]);
        setCurrentAttempt(null);
      }
    }
  };

  /**
   * Mints or reuses an in-memory server-signed Student session Bearer token.
   */
  const ensureStudentSession = async (pid: string): Promise<string | null> => {
    const cleanPid = pid.trim() || 'Unassigned';
    if (
      studentTokenRef.current &&
      tokenParticipantRef.current.trim().toLowerCase() === cleanPid.toLowerCase()
    ) {
      return studentTokenRef.current;
    }

    try {
      const res = await fetch('/api/student/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participantId: cleanPid }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.token) {
        studentTokenRef.current = data.token;
        tokenParticipantRef.current = cleanPid;
        return data.token;
      }
    } catch (err) {
      console.warn('Could not initialize student session token:', err);
    }
    return null;
  };

  const persistAttemptToServer = async (
    attempt: SpeechAttempt,
    pid: string
  ): Promise<SpeechAttempt> => {
    const token = await ensureStudentSession(pid);
    if (!token) return attempt;

    try {
      const { audioUrl: _blobUrl, ...serializable } = attempt;
      const res = await fetch('/api/attempts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(serializable),
      });

      if (!res.ok) {
        return attempt;
      }

      const data = await res.json();
      if (data?.attempt) {
        return {
          ...data.attempt,
          audioUrl: attempt.audioUrl,
        } as SpeechAttempt;
      }
    } catch (err) {
      console.warn('Failed to persist attempt to server store:', err);
    }
    return attempt;
  };

  const handleSaveQuestionnaire = async (
    attemptId: string,
    answers: QuestionnaireAnswers
  ) => {
    setAttempts((prev) =>
      prev.map((a) => (a.id === attemptId ? { ...a, questionnaire: answers } : a))
    );
    setCurrentAttempt((prev) =>
      prev && prev.id === attemptId ? { ...prev, questionnaire: answers } : prev
    );

    const token = studentTokenRef.current;
    if (!token) return;

    try {
      await fetch(`/api/attempts/${encodeURIComponent(attemptId)}/questionnaire`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(answers),
      });
    } catch (err) {
      console.warn('Could not sync questionnaire answers to server:', err);
    }
  };

  const handleDeleteAllStudentData = async () => {
    const token = studentTokenRef.current;
    if (token) {
      try {
        await fetch('/api/student/attempts', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch (err) {
        console.warn('Could not delete server attempts:', err);
      }
    }
    studentTokenRef.current = null;
    tokenParticipantRef.current = '';
    setAttempts([]);
    setCurrentAttempt(null);
    setPendingRevealAttempt(null);
    setCommittedMetricId(null);
    setIntentionalRunsByIssue({});
    setSuppressedRules({});
    setFailedAudioBlob(null);
    setAnalysisError(null);
    setCurrentScreen('setup');
  };

  const handleChangeCoachingLevel = (level: CoachingLevel) => {
    setSetupOptions((prev) => ({ ...prev, coachingLevel: level }));
    if (currentAttempt) {
      const updated = { ...currentAttempt, coachingLevel: level };
      setCurrentAttempt(updated);
      setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    }
  };

  const handleSelectCommitment = (metricId: string) => {
    setCommittedMetricId((prev) => (prev === metricId ? null : metricId));
    if (!currentAttempt) return;
    const tip = currentAttempt.topCoachingTips.find((t) => t.metricId === metricId);
    const metric = Object.values(currentAttempt.metrics).find((m) => m.id === metricId);
    if (!metric) return;

    const updated: SpeechAttempt = {
      ...currentAttempt,
      negotiatedGoal: currentAttempt.negotiatedGoal?.metricId === metricId
        ? currentAttempt.negotiatedGoal
        : {
            metricId: metric.id,
            targetValue: tip?.goal || metric.targetDisplay,
            rawTarget: metric.rawNumericValue,
            status: 'pending',
            originalProposal: tip?.goal || metric.targetDisplay,
          },
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const handleSaveNegotiatedGoal = (goal: NegotiatedGoal) => {
    setCommittedMetricId(goal.metricId);
    if (!currentAttempt) return;
    const updated: SpeechAttempt = {
      ...currentAttempt,
      negotiatedGoal: goal,
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const handleDisagreeCue = (metricId: string, reason: string) => {
    if (!currentAttempt) return;
    const entry = `${metricId}:${reason}`;
    const existing = currentAttempt.disagreedIssues || [];
    if (existing.includes(entry)) return;
    const updated: SpeechAttempt = {
      ...currentAttempt,
      disagreedIssues: [...existing, entry],
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const handleRateCue = (
    metricId: string,
    rating: 'up' | 'down',
    reason?: string
  ) => {
    if (!currentAttempt) return;
    const updated: SpeechAttempt = {
      ...currentAttempt,
      cueFeedback: {
        ...(currentAttempt.cueFeedback || {}),
        [metricId]: { rating, reason },
      },
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const recordIntentionalAcrossRuns = (
    attemptId: string,
    issueType: string,
    issueName: string
  ): Record<string, { count: number; name: string }> => {
    const existingEntry = intentionalRunsByIssue[issueType];
    const existingIds = existingEntry ? existingEntry.runIds : [];
    const nextIds = existingIds.includes(attemptId)
      ? existingIds
      : [...existingIds, attemptId];

    setIntentionalRunsByIssue((prev) => ({
      ...prev,
      [issueType]: { runIds: nextIds, name: issueName },
    }));

    let nextSuppressed = suppressedRules;
    if (nextIds.length >= 2) {
      nextSuppressed = {
        ...suppressedRules,
        [issueType]: { count: nextIds.length, name: issueName },
      };
      setSuppressedRules(nextSuppressed);
    }
    return nextSuppressed;
  };

  const handleMarkIntentional = (metricId: string, issueName: string) => {
    if (!currentAttempt) return;
    const existingIntentional = currentAttempt.intentionalIssues || [];
    const nextIntentional = existingIntentional.includes(metricId)
      ? existingIntentional
      : [...existingIntentional, metricId];

    const nextSuppressed = recordIntentionalAcrossRuns(
      currentAttempt.id,
      metricId,
      issueName
    );

    const updated: SpeechAttempt = {
      ...currentAttempt,
      intentionalIssues: nextIntentional,
      suppressedIssues: Object.keys(nextSuppressed),
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const handleUndoSuppression = (issueType: string) => {
    const nextSuppressed = { ...suppressedRules };
    delete nextSuppressed[issueType];
    setSuppressedRules(nextSuppressed);

    setIntentionalRunsByIssue((prev) => {
      const next = { ...prev };
      delete next[issueType];
      return next;
    });

    if (currentAttempt) {
      const updated: SpeechAttempt = {
        ...currentAttempt,
        suppressedIssues: Object.keys(nextSuppressed),
      };
      setCurrentAttempt(updated);
      setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      void persistAttemptToServer(updated, updated.participantId || participantId);
    }
  };

  const handleUndoAdaptiveTargets = () => {
    setSetupOptions((prev) => ({ ...prev, targetMode: 'standard' }));
    if (!currentAttempt) return;
    const standardConfig = buildEffectiveTalkConfig(
      currentAttempt.talkTypeId,
      currentAttempt.targetDurationSeconds ||
        TALK_TYPE_CONFIGS[currentAttempt.talkTypeId].targetDurationSeconds
    );
    const recomputed = recomputeAttemptWithConfig(
      currentAttempt,
      standardConfig,
      currentAttempt.coachingStyle || setupOptions.coachingStyle
    );
    const updated: SpeechAttempt = {
      ...recomputed,
      adaptiveTargetNotice: undefined,
      targetMode: 'standard',
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const handleQuestionAsked = () => {
    if (!currentAttempt) return;
    const updated: SpeechAttempt = {
      ...currentAttempt,
      askCoachQuestionsCount: (currentAttempt.askCoachQuestionsCount || 0) + 1,
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const recomputeCurrentTranscriptCorrections = (
    baseAttempt: SpeechAttempt,
    nextTranscript: string,
    nextExcludedFillers: string[],
    markEdited: boolean
  ) => {
    const languageFillers =
      LANGUAGE_FILLER_PACKS[baseAttempt.languageMix || setupOptions.languageMix] || [];
    const customFillers = baseAttempt.customFillers || setupOptions.customFillers || [];
    const combinedFillers = Array.from(new Set([...customFillers, ...languageFillers]));

    const textMetrics = analyzeTranscriptText(
      nextTranscript,
      baseAttempt.audioDuration,
      combinedFillers,
      nextExcludedFillers
    );

    const effectiveConfig = buildEffectiveTalkConfig(
      baseAttempt.talkTypeId,
      baseAttempt.targetDurationSeconds ||
        TALK_TYPE_CONFIGS[baseAttempt.talkTypeId].targetDurationSeconds
    );

    const draftAttempt: SpeechAttempt = {
      ...baseAttempt,
      originalTranscript:
        baseAttempt.originalTranscript || (markEdited ? baseAttempt.transcript : undefined),
      transcript: nextTranscript,
      isEdited: markEdited || baseAttempt.isEdited,
      excludedFillers: nextExcludedFillers,
      transcriptCorrectionsCount: (baseAttempt.transcriptCorrectionsCount || 0) + 1,
      wordCount: textMetrics.wordCount,
      fillersCount: textMetrics.fillersCount,
      fillersPerMinute: textMetrics.fillersPerMinute,
      fillerList: textMetrics.fillerList,
      repetitionsCount: textMetrics.repetitionsCount,
      repetitionList: textMetrics.repetitionList,
      falseStartsCount: textMetrics.falseStartsCount,
      falseStartList: textMetrics.falseStartList,
      repeatedPhrasesCount: textMetrics.repeatedPhrasesCount,
      repeatedPhraseList: textMetrics.repeatedPhraseList,
      intentionalRepetitionsCount: textMetrics.intentionalRepetitionsCount,
      repetitionPercentage: textMetrics.repetitionPercentage,
      repeatedWordStats: textMetrics.repeatedWordStats,
      highlightSpans: textMetrics.highlightSpans,
      metrics: {
        ...baseAttempt.metrics,
        pace: {
          ...baseAttempt.metrics.pace,
          rawNumericValue: textMetrics.wordsPerMinute,
        },
      },
    };

    const recomputed = recomputeAttemptWithConfig(
      draftAttempt,
      effectiveConfig,
      baseAttempt.coachingStyle || setupOptions.coachingStyle
    );

    const finalAttempt: SpeechAttempt = {
      ...recomputed,
      topCoachingTips: recomputed.topCoachingTips.filter(
        (tip) => !suppressedRules[tip.metricId]
      ),
    };

    setCurrentAttempt(finalAttempt);
    setAttempts((prev) => prev.map((a) => (a.id === finalAttempt.id ? finalAttempt : a)));
    void persistAttemptToServer(finalAttempt, finalAttempt.participantId || participantId);
  };

  const handleExcludeFiller = (word: string) => {
    if (!currentAttempt) return;
    const normalized = word.trim().toLowerCase();
    if (!normalized) return;
    const existing = currentAttempt.excludedFillers || [];
    const nextExcluded = existing.includes(normalized)
      ? existing
      : [...existing, normalized];
    recomputeCurrentTranscriptCorrections(
      currentAttempt,
      currentAttempt.transcript,
      nextExcluded,
      false
    );
  };

  const handleEditTranscriptSpan = (span: HighlightedSpan, replacement: string) => {
    if (!currentAttempt) return;
    const cleanRep = replacement.trim();
    const before = currentAttempt.transcript.slice(0, span.startIdx);
    const after = currentAttempt.transcript.slice(span.endIdx);
    const nextTranscript = cleanRep
      ? `${before}${cleanRep}${after}`
      : `${before.replace(/\s+$/, '')} ${after.replace(/^\s+/, '')}`.trim();

    recomputeCurrentTranscriptCorrections(
      currentAttempt,
      nextTranscript,
      currentAttempt.excludedFillers || [],
      true
    );
  };

  const handleCompletePreVerdictCheck = (data: {
    intentionalMetricId?: string | null;
    predictedFillers: number;
  }) => {
    const target = pendingRevealAttempt || currentAttempt;
    setPendingRevealAttempt(null);
    setAwaitingRevealAttemptId(null);
    if (!target) return;

    const existingIntentional = target.intentionalIssues || [];
    const nextIntentional =
      data.intentionalMetricId && !existingIntentional.includes(data.intentionalMetricId)
        ? [...existingIntentional, data.intentionalMetricId]
        : existingIntentional;

    let nextSuppressed = suppressedRules;
    if (data.intentionalMetricId) {
      const matchedTip = target.topCoachingTips.find(
        (t) => t.metricId === data.intentionalMetricId
      );
      const label =
        data.intentionalMetricId === 'pauses'
          ? 'long pauses'
          : matchedTip?.issue || data.intentionalMetricId;
      nextSuppressed = recordIntentionalAcrossRuns(
        target.id,
        data.intentionalMetricId,
        label
      );
    }

    const nextTips = data.intentionalMetricId
      ? target.topCoachingTips.filter((t) => t.metricId !== data.intentionalMetricId)
      : target.topCoachingTips;

    const updated: SpeechAttempt = {
      ...target,
      predictedFillers: data.predictedFillers,
      intentionalIssues: nextIntentional,
      suppressedIssues: Object.keys(nextSuppressed),
      topCoachingTips: nextTips,
    };
    setCurrentAttempt(updated);
    setAttempts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    void persistAttemptToServer(updated, updated.participantId || participantId);
  };

  const handleSelectSelfFeeling = (feeling: string) => {
    setSelfFeeling(feeling);
    selfFeelingRef.current = feeling;
  };

  const handleCancelAnalysis = () => {
    analysisControlRef.current.cancelled = true;
    try {
      analysisControlRef.current.controller?.abort();
    } catch {
      // ignore
    }
    setIsAnalysing(false);
    setAnalysisError({
      kind: 'general',
      title: 'Analysis Cancelled',
      whatHappened: 'You paused the AI analysis before it finished.',
      nextStep:
        'Your recorded audio was kept safely. Click "Retry transcription" below to analyse it, or record a fresh take.',
    });
  };

  /**
   * Main speech processing pipeline:
   * 1. Decode audio & verify non-silent speech signal
   * 2. Send audio to server-side Gemini for verbatim transcript (with slow-network timeout detection)
   * 3. Calculate all metrics & scores in code
   * 4. Request Gemini coaching tips + personalized feedback AND Speech Clarity analysis
   * 5. Persist strictly under current student's server session
   */
  const handleProcessAudio = async (audioBlob: Blob) => {
    analysisControlRef.current = { cancelled: false, controller: null };
    setIsAnalysing(true);
    setAnalysisStep(1);
    setPreliminaryInsights(null);
    setSelfFeeling(null);
    selfFeelingRef.current = null;
    setAnalysisError(null);
    setFailedAudioBlob(audioBlob);
    setCurrentScreen('record');

    const audioUrl = URL.createObjectURL(audioBlob);
    const talkConfig = buildEffectiveTalkConfig(selectedTalkType, targetDurationSeconds);
    const activePid = participantId.trim() || 'Student';

    try {
      // Step 1: Decode audio waveform, pauses & vocal variation
      setAnalysisStage('Measuring rhythm, pauses (0.5s+), pitch & vocal emphasis...');
      let audioMetrics;
      let wavBlob: Blob;
      try {
        audioMetrics = await analyzeAudioBlob(audioBlob);
        if (analysisControlRef.current.cancelled) return;
        setPreliminaryInsights({
          durationSeconds: audioMetrics.durationSeconds,
          pausesCount: audioMetrics.pauses.length,
          longestPauseSeconds: audioMetrics.longestPauseSeconds,
          vocalDynamicScore: audioMetrics.vocalDynamicScore,
          waveformPeaks: audioMetrics.waveformPeaks,
        });
        setAnalysisStage('Preparing mono 16 kHz WAV audio...');
        wavBlob = await transcodeToMono16kWav(audioBlob);
        if (analysisControlRef.current.cancelled) return;
      } catch {
        throw new StructuredAnalysisError({
          kind: 'no_audio_detected',
          title: 'Could Not Read Audio',
          whatHappened: 'Could not read this audio. Please convert to MP3 or WAV.',
          nextStep:
            'Please convert this recording to MP3 or WAV, or try recording again.',
        });
      }

      if (audioMetrics.durationSeconds < 0.6 || audioMetrics.maxRms < 0.008) {
        throw new StructuredAnalysisError({
          kind: 'no_audio_detected',
          title: 'No speech detected.',
          whatHappened: 'No speech detected.',
          nextStep:
            'Check that your microphone is unmuted, speak clearly close to the mic for at least a few seconds, or try the Demo Session.',
        });
      }

      setAnalysisStep(2);

      // Step 2: Gemini verbatim transcription with mono 16 kHz WAV & 503/429 retries (2s, 5s, 10s)
      const base64Audio = await blobToBase64(wavBlob);
      const cleanMime = 'audio/wav';

      const unwrapPlainMessage = (raw: unknown, fallback: string): string => {
        let msg = typeof raw === 'string' && raw.trim() ? raw.trim() : fallback;
        for (let i = 0; i < 3; i++) {
          if (msg.startsWith('{') && msg.endsWith('}')) {
            try {
              const p = JSON.parse(msg);
              const inner = p?.error?.message || p?.message;
              if (typeof inner === 'string' && inner.trim()) {
                msg = inner.trim();
                continue;
              }
            } catch {
              break;
            }
          }
          break;
        }
        return msg.replace(/\{[\s\S]*\}/g, '').replace(/\s+/g, ' ').trim() || fallback;
      };

      let transcript = '';
      let words: TranscriptWord[] = [];
      let transcriptionSuccess = false;
      let lastErrorNotice: ErrorNotice | null = null;
      let forceFallbackModel = false;
      const RETRY_DELAYS_SEC = [2, 5, 10];

      const languageFillers = LANGUAGE_FILLER_PACKS[setupOptions.languageMix] || [];
      const combinedCustomFillers = Array.from(
        new Set([...setupOptions.customFillers, ...languageFillers])
      );

      for (let attempt = 0; attempt <= RETRY_DELAYS_SEC.length; attempt++) {
        if (attempt > 0) {
          const waitSec = RETRY_DELAYS_SEC[attempt - 1];
          for (let s = waitSec; s > 0; s--) {
            setAnalysisStage(`Service busy (status 429/503). Retrying in ${s}s...`);
            await new Promise((r) => setTimeout(r, 1000));
          }
          setAnalysisStage(
            `Retrying transcription with Gemini (${attempt} of ${RETRY_DELAYS_SEC.length})...`
          );
        } else {
          setAnalysisStage('Transcribing spoken audio verbatim with Gemini...');
        }

        const controller = new AbortController();
        analysisControlRef.current.controller = controller;
        const timeoutId = window.setTimeout(() => controller.abort(), 45000);

        try {
          const response = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: cleanMime,
              extraFillers: combinedCustomFillers,
              languageMix: setupOptions.languageMix,
              useFallback: forceFallbackModel,
            }),
          });

          clearTimeout(timeoutId);

          if (!response.ok) {
            const rawErrText = await response.text().catch(() => '');
            let errData: any = {};
            try {
              errData = rawErrText ? JSON.parse(rawErrText) : {};
            } catch {
              const stripped = rawErrText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
              errData = {
                error: stripped
                  ? `Server returned HTTP ${response.status}: ${stripped.slice(0, 140)}`
                  : `Server returned HTTP ${response.status} for /api/transcribe.`,
              };
            }
            const status = Number(errData.status) || response.status;
            const cleanServerMsg = unwrapPlainMessage(
              errData.error,
              `The transcription endpoint returned HTTP ${status}.`
            );

            if (status === 413) {
              throw new StructuredAnalysisError({
                kind: 'transcription_failed',
                title: 'Audio Clip Too Large',
                whatHappened:
                  'This recording exceeds the 4.5 MB serverless request upload limit.',
                nextStep:
                  'Try a shorter speech clip (under ~90 seconds) or upload a shorter segment.',
                details: 'Status 413: Payload too large for serverless function.',
              });
            }

            if (status === 404 && !forceFallbackModel) {
              forceFallbackModel = true;
              attempt -= 1;
              continue;
            }

            const isRetryable = status === 503 || status === 429;
            if (isRetryable && attempt < RETRY_DELAYS_SEC.length) {
              continue;
            }

            throw new StructuredAnalysisError({
              kind: 'transcription_failed',
              title: 'Transcription Failed',
              whatHappened: 'We could not transcribe your recording right now.',
              nextStep:
                'Your audio has been kept. Click "Retry transcription" below to try again.',
              details: `Status ${status}: ${cleanServerMsg}`,
            });
          }

          const data = await response.json();
          transcript = data.transcript || '';
          words = Array.isArray(data.words) ? data.words : [];
          transcriptionSuccess = true;
          break;
        } catch (transcribeErr: any) {
          clearTimeout(timeoutId);
          if (analysisControlRef.current.cancelled) return;
          if (transcribeErr instanceof StructuredAnalysisError) {
            lastErrorNotice = transcribeErr.notice;
            break;
          }
          if (
            transcribeErr?.name === 'AbortError' ||
            transcribeErr?.message?.toLowerCase().includes('network') ||
            transcribeErr?.message?.toLowerCase().includes('failed to fetch')
          ) {
            lastErrorNotice = {
              kind: 'slow_network',
              title: 'Slow or Unstable Network',
              whatHappened:
                'Uploading or transcribing your audio took too long or lost connection.',
              nextStep:
                'Your audio has been kept. Check your connection and click "Retry transcription" below.',
              details: `Status 408: ${unwrapPlainMessage(transcribeErr?.message, 'Request timed out or network unavailable.')}`,
            };
            break;
          }
          lastErrorNotice = {
            kind: 'transcription_failed',
            title: 'Transcription Failed',
            whatHappened: 'We could not reach the transcription service.',
            nextStep:
              'Your audio has been kept. Click "Retry transcription" below to try again.',
            details: `Status 500: ${unwrapPlainMessage(transcribeErr?.message, 'Unexpected client network error.')}`,
          };
          break;
        }
      }

      if (!transcriptionSuccess) {
        if (lastErrorNotice) {
          throw new StructuredAnalysisError(lastErrorNotice);
        }
        throw new StructuredAnalysisError({
          kind: 'transcription_failed',
          title: 'Transcription Failed',
          whatHappened: 'Transcription could not be completed after all retries.',
          nextStep:
            'Your audio has been kept. Click "Retry transcription" below to try again.',
          details: 'Status 503: Service temporarily unavailable after retries.',
        });
      }

      const spokenWords = (transcript || '').match(/\b[a-zA-Z0-9']+\b/g) || [];
      if (!transcript || spokenWords.length === 0) {
        throw new StructuredAnalysisError({
          kind: 'no_audio_detected',
          title: 'No speech detected.',
          whatHappened: 'No speech detected.',
          nextStep:
            'Move closer to your microphone, speak clearly, and record again — or try the Demo Session.',
        });
      }

      // Step 3: Compute repeatable metrics in code (using Standard or Adaptive targets + custom/language fillers)
      if (analysisControlRef.current.cancelled) return;
      setAnalysisStep(3);
      setAnalysisStage('Calculating pace, fillers, repetition & overall score...');
      const realPreviousAttempts = attempts.filter((a) => !a.isDemo);
      const adaptiveResult =
        setupOptions.targetMode === 'adaptive'
          ? buildAdaptiveTalkConfig(talkConfig, realPreviousAttempts)
          : { config: talkConfig, notice: undefined };
      const effectiveTalkConfig = adaptiveResult.config;

      const textMetrics = analyzeTranscriptText(
        transcript,
        audioMetrics.durationSeconds,
        combinedCustomFillers
      );
      const scoreResult = computeSpeechScores(
        effectiveTalkConfig,
        audioMetrics,
        textMetrics,
        setupOptions.coachingStyle
      );

      // Step 4: Parallel AI Coaching + Personalized Feedback & Clarity/Pronunciation Analysis
      setAnalysisStep(4);
      setAnalysisStage('Evaluating clarity & generating personalized coaching feedback...');

      const weakestCandidates = [
        scoreResult.metrics[
          scoreResult.weakestMetricIds[0] as keyof typeof scoreResult.metrics
        ],
        scoreResult.metrics[
          scoreResult.weakestMetricIds[1] as keyof typeof scoreResult.metrics
        ],
      ].map((m) => ({
        id: m.id,
        name: m.name,
        currentValue: m.valueDisplay,
        targetValue: m.targetDisplay,
        difference: m.feedbackLabel,
      }));

      const allMetricsSummary = Object.values(scoreResult.metrics).map((m) => ({
        id: m.id,
        name: m.name,
        score: m.score,
        status: m.status,
        value: m.valueDisplay,
        target: m.targetDisplay,
        summary: m.shortSummary,
      }));

      let coachingTips: CoachingTip[] = scoreResult.defaultCoachingTips;
      let personalizedFeedback: PersonalizedFeedback = {
        available: false,
        unavailableReason:
          'Personalized AI suggestions are not yet available for this recording.',
        strongestAreas: [],
        weakestAreas: [],
        suggestions: [],
      };
      let clarityAnalysis: ClarityAnalysis = {
        available: false,
        unavailableReason:
          'Speech clarity and pronunciation analysis is not yet available for this recording.',
        unclearWords: [],
        suggestions: [],
      };

      const [tipsRes, clarityRes] = await Promise.allSettled([
        fetch('/api/coaching-tips', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            talkType: effectiveTalkConfig.name,
            targetDuration: effectiveTalkConfig.targetDurationSeconds,
            weakestMetrics: weakestCandidates,
            allMetrics: allMetricsSummary,
            transcript,
            coachingStyle: setupOptions.coachingStyle,
          }),
        }),
        fetch('/api/analyze-clarity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64Audio,
            mimeType: cleanMime,
            transcript,
          }),
        }),
      ]);

      if (tipsRes.status === 'fulfilled' && tipsRes.value.ok) {
        try {
          const tipsData = await tipsRes.value.json();
          if (tipsData.tips && Array.isArray(tipsData.tips) && tipsData.tips.length > 0) {
            coachingTips = tipsData.tips;
          }
          if (tipsData.personalizedFeedback) {
            personalizedFeedback = {
              available: true,
              strongestAreas: Array.isArray(tipsData.personalizedFeedback.strongestAreas)
                ? tipsData.personalizedFeedback.strongestAreas
                : [],
              weakestAreas: Array.isArray(tipsData.personalizedFeedback.weakestAreas)
                ? tipsData.personalizedFeedback.weakestAreas
                : [],
              suggestions: Array.isArray(tipsData.personalizedFeedback.suggestions)
                ? tipsData.personalizedFeedback.suggestions
                : [],
            };
          }
        } catch (parseErr) {
          console.warn('Failed parsing coaching tips response:', parseErr);
        }
      } else if (tipsRes.status === 'fulfilled') {
        const errJson = await tipsRes.value.json().catch(() => ({}));
        personalizedFeedback.unavailableReason =
          errJson.error || 'Personalized AI feedback service returned an error.';
      }

      if (clarityRes.status === 'fulfilled' && clarityRes.value.ok) {
        try {
          const clarityData = await clarityRes.value.json();
          if (clarityData && clarityData.available) {
            clarityAnalysis = {
              available: true,
              score: clarityData.score,
              intelligibilityLabel: clarityData.intelligibilityLabel,
              summary: clarityData.summary,
              unclearWords: Array.isArray(clarityData.unclearWords)
                ? clarityData.unclearWords
                : [],
              suggestions: Array.isArray(clarityData.suggestions)
                ? clarityData.suggestions
                : [],
            };
          }
        } catch (parseErr) {
          console.warn('Failed parsing clarity response:', parseErr);
        }
      } else if (clarityRes.status === 'fulfilled') {
        const errJson = await clarityRes.value.json().catch(() => ({}));
        clarityAnalysis.unavailableReason =
          errJson.error || 'Speech clarity analysis service returned an error.';
      }

      // Filter out any issue types that the user marked intentional in 2+ prior runs
      const filteredCoachingTips = coachingTips.filter(
        (tip) => !suppressedRules[tip.metricId]
      );

      const localAttempt: SpeechAttempt = {
        id: `attempt-${Date.now()}`,
        participantId: activePid,
        group: studyGroup,
        attemptNumber: attempts.filter((a) => !a.isDemo).length + 1,
        timestamp: Date.now(),
        talkTypeId: selectedTalkType,
        targetDurationSeconds: talkConfig.targetDurationSeconds,
        audioUrl,
        audioDuration: audioMetrics.durationSeconds,
        transcript,
        words: words.length > 0 ? words : undefined,
        wordCount: textMetrics.wordCount,
        metrics: scoreResult.metrics,
        overallScore: scoreResult.overallScore,
        weakestMetricIds: scoreResult.weakestMetricIds,
        topCoachingTips: filteredCoachingTips,
        pauses: audioMetrics.pauses,
        longestPauseSeconds: audioMetrics.longestPauseSeconds,
        totalLongPauses: audioMetrics.totalLongPauses,
        averagePauseSeconds: audioMetrics.averagePauseSeconds,
        naturalPausesCount: audioMetrics.naturalPausesCount,
        warningPausesCount: audioMetrics.warningPausesCount,
        longPausesOver3sCount: audioMetrics.longPausesOver3sCount,
        fillersCount: textMetrics.fillersCount,
        fillersPerMinute: textMetrics.fillersPerMinute,
        fillerList: textMetrics.fillerList,
        repetitionsCount: textMetrics.repetitionsCount,
        repetitionList: textMetrics.repetitionList,
        falseStartsCount: textMetrics.falseStartsCount,
        falseStartList: textMetrics.falseStartList,
        repeatedPhrasesCount: textMetrics.repeatedPhrasesCount,
        repeatedPhraseList: textMetrics.repeatedPhraseList,
        intentionalRepetitionsCount: textMetrics.intentionalRepetitionsCount,
        repetitionPercentage: textMetrics.repetitionPercentage,
        repeatedWordStats: textMetrics.repeatedWordStats,
        vocalDynamicScore: audioMetrics.vocalDynamicScore,
        pitchVariationHz: audioMetrics.pitchVariationHz,
        pitchVariationScore: audioMetrics.pitchVariationScore,
        loudnessVariationScore: audioMetrics.loudnessVariationScore,
        vocalEmphasisScore: audioMetrics.vocalEmphasisScore,
        waveformPeaks: audioMetrics.waveformPeaks,
        highlightSpans: textMetrics.highlightSpans,
        clarityAnalysis,
        personalizedFeedback,
        adaptiveTargetNotice: adaptiveResult.notice,
        coachingLevel: setupOptions.coachingLevel,
        coachingStyle: setupOptions.coachingStyle,
        targetMode: setupOptions.targetMode,
        languageMix: setupOptions.languageMix,
        customFillers: setupOptions.customFillers,
        suppressedIssues: Object.keys(suppressedRules),
        selfFeeling: selfFeelingRef.current || undefined,
      };

      const prevAttempt = attempts.length > 0 ? attempts[attempts.length - 1] : null;
      if (prevAttempt?.negotiatedGoal) {
        const evalRes = evaluateNegotiatedGoal(
          prevAttempt.negotiatedGoal,
          localAttempt,
          effectiveTalkConfig
        );
        localAttempt.goalMet = evalRes.met;
      }

      if (analysisControlRef.current.cancelled) return;
      const savedAttempt = await persistAttemptToServer(localAttempt, activePid);
      if (analysisControlRef.current.cancelled) return;
      setAttempts((prev) => [...prev, savedAttempt]);
      setCurrentAttempt(savedAttempt);
      setCommittedMetricId(null);
      setFailedAudioBlob(null);
      setIsAnalysing(false);
      setCurrentScreen('dashboard');
      if (studyGroup === 'Coach') {
        setPendingRevealAttempt(savedAttempt);
        setAwaitingRevealAttemptId(savedAttempt.id);
      }
    } catch (err: any) {
      if (analysisControlRef.current.cancelled) return;
      console.error('Speech analysis failed:', err);
      setFailedAudioBlob(audioBlob);
      if (err instanceof StructuredAnalysisError) {
        setAnalysisError(err.notice);
      } else {
        setAnalysisError({
          kind: 'general',
          title: 'Analysis Failed',
          whatHappened:
            err?.message || 'An unexpected error occurred while processing the speech.',
          nextStep:
            'Your audio has been kept. Click "Retry transcription" below or use Try Demo Session Instead.',
        });
      }
      setIsAnalysing(false);
    }
  };

  /**
   * Loads realistic demo data for the active student without needing a microphone
   */
  const handleTryDemo = async () => {
    setAnalysisError(null);
    setSelectedTalkType('pitch');
    setTargetDurationSeconds(TALK_TYPE_CONFIGS.pitch.targetDurationSeconds);

    const demoPid = participantId.trim() || 'Demo-Student';
    if (!participantId.trim()) {
      setParticipantId(demoPid);
    }

    const demoSessions = createDemoSessions(demoPid, studyGroup);

    try {
      const demoUrl = await createDemoAudioBlob(demoSessions[1].audioDuration);
      demoSessions[1].audioUrl = demoUrl;
    } catch (err) {
      console.warn('Demo audio synthesis skipped:', err);
    }

    const saved1 = await persistAttemptToServer(demoSessions[0], demoPid);
    const saved2 = await persistAttemptToServer(demoSessions[1], demoPid);
    const synced = [saved1, saved2];

    setAttempts(synced);
    setCurrentAttempt(synced[synced.length - 1]);
    setCurrentScreen('dashboard');
  };

  const activeTalkConfig = buildEffectiveTalkConfig(
    selectedTalkType,
    targetDurationSeconds
  );

  const isDemoActive =
    Boolean(currentAttempt?.isDemo) || attempts.some((a) => a.isDemo);

  // Derive 3D room camera station from active app screen unless user picks a preset in Explorer mode
  const autoStation: RoomStation =
    mode === 'creator'
      ? 'booth'
      : currentScreen === 'record'
      ? 'podium'
      : currentScreen === 'dashboard'
      ? 'balcony'
      : currentScreen === 'progress'
      ? 'panorama'
      : 'lobby';

  const activeStation = manualRoomStation ?? autoStation;

  const stageLabel =
    mode === 'creator'
      ? 'Control Booth Overview'
      : currentScreen === 'record'
      ? isAnalysing
        ? 'Analysing Speech...'
        : 'On Stage · Speaker Podium'
      : currentScreen === 'dashboard'
      ? 'Coach Balcony Review'
      : currentScreen === 'progress'
      ? 'Auditorium Progress'
      : 'Welcome to Presentation Room';

  const handleNavigateScreen = (
    next: 'setup' | 'record' | 'dashboard' | 'progress'
  ) => {
    setManualRoomStation(null);
    setIsRoomExplorer(false);
    setCurrentScreen(next);
  };

  const handleSwitchMode = (nextMode: 'student' | 'creator') => {
    setManualRoomStation(null);
    setIsRoomExplorer(false);
    setMode(nextMode);
  };

  return (
    <ErrorBoundary>
      <div className="relative min-h-screen flex flex-col bg-transparent text-stone-900 dark:text-stone-100 transition-colors">
        {/* Interactive 3D Presentation Room Background */}
        <PresentationRoomCanvas
          station={activeStation}
          talkName={activeTalkConfig.name}
          stageLabel={stageLabel}
          isRecording={mode === 'student' && currentScreen === 'record'}
          isDarkMode={isDarkMode}
          isExplorerMode={isRoomExplorer}
          onSelectStation={(nextStation) => setManualRoomStation(nextStation)}
          onExitExplorer={() => {
            setIsRoomExplorer(false);
            setManualRoomStation(null);
          }}
        />

        {/* Navigation header */}
        <Navbar
          mode={mode}
          onSwitchMode={handleSwitchMode}
          currentScreen={currentScreen}
          onNavigate={handleNavigateScreen}
          activeTalkConfig={activeTalkConfig}
          hasAttempts={attempts.length > 0}
          participantId={participantId}
          studyGroup={studyGroup}
          isDemoActive={isDemoActive}
          isDarkMode={isDarkMode}
          onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
          isRoomExplorer={isRoomExplorer}
          onToggleRoomExplorer={() => {
            setIsRoomExplorer((prev) => {
              if (prev) setManualRoomStation(null);
              return !prev;
            });
          }}
        />

        {/* Main Content Area (fades away cleanly when exploring the 3D room) */}
        <main
          className={`relative z-10 flex-1 pb-16 transition-opacity duration-300 ${
            isRoomExplorer ? 'opacity-0 pointer-events-none select-none' : 'opacity-100'
          }`}
        >
          {mode === 'creator' ? (
            <CreatorDashboard onBackToStudent={() => handleSwitchMode('student')} />
          ) : (
            <>
              {currentScreen === 'setup' && (
                <SetupScreen
                  participantId={participantId}
                  onChangeParticipantId={handleChangeParticipantId}
                  studyGroup={studyGroup}
                  onChangeStudyGroup={setStudyGroup}
                  selectedTalkType={selectedTalkType}
                  onSelectTalkType={handleSelectTalkType}
                  targetDurationSeconds={targetDurationSeconds}
                  onChangeTargetDuration={setTargetDurationSeconds}
                  onStartRecording={() => {
                    const key = (participantId.trim() || 'Student').toLowerCase();
                    if (!consentedParticipants[key]) {
                      setConsentPendingAction('record');
                      return;
                    }
                    setAnalysisError(null);
                    setCurrentScreen('record');
                  }}
                  onOpenUpload={() => {
                    const key = (participantId.trim() || 'Student').toLowerCase();
                    if (!consentedParticipants[key]) {
                      setConsentPendingAction('upload');
                      return;
                    }
                    setIsUploadOpen(true);
                  }}
                  onTryDemo={handleTryDemo}
                  onOpenCapabilities={() => setCapabilitiesModalTab('capabilities')}
                  setupOptions={setupOptions}
                  onChangeSetupOptions={setSetupOptions}
                  onDeleteAllData={handleDeleteAllStudentData}
                  hasAttempts={attempts.length > 0}
                  realAttemptsCount={attempts.filter((a) => !a.isDemo).length}
                  urlLocked={urlLocked}
                  researcherMode={researcherMode}
                  onToggleResearcherMode={() => setResearcherMode((prev) => !prev)}
                />
              )}

              {currentScreen === 'record' && (
                <RecordScreen
                  participantId={participantId}
                  talkConfig={activeTalkConfig}
                  onRecordingComplete={handleProcessAudio}
                  onCancel={() => {
                    setFailedAudioBlob(null);
                    setCurrentScreen('setup');
                  }}
                  onTryDemo={handleTryDemo}
                  isAnalysing={isAnalysing}
                  analysisStage={analysisStage}
                  analysisStep={analysisStep}
                  preliminaryInsights={preliminaryInsights}
                  selfFeeling={selfFeeling}
                  onSelectSelfFeeling={handleSelectSelfFeeling}
                  onCancelAnalysis={handleCancelAnalysis}
                  analysisError={analysisError}
                  onClearError={() => {
                    setAnalysisError(null);
                    setFailedAudioBlob(null);
                  }}
                  onRetryTranscription={
                    failedAudioBlob ? () => handleProcessAudio(failedAudioBlob) : undefined
                  }
                />
              )}

              {currentScreen === 'dashboard' &&
                (currentAttempt ? (
                  awaitingRevealAttemptId === currentAttempt.id ? (
                    <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-3">
                      <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                        Analysis ready
                      </h2>
                      <p className="text-sm text-stone-500 dark:text-stone-400">
                        Complete the quick filler prediction check to reveal your results.
                      </p>
                    </div>
                  ) : (
                    (() => {
                      const currentIdx = attempts.findIndex(
                        (a) => a.id === currentAttempt.id
                      );
                      const previousAttempt =
                        currentIdx > 0 ? attempts[currentIdx - 1] : null;

                      return (
                        <DashboardScreen
                          attempt={currentAttempt}
                          previousAttempt={previousAttempt}
                          studyGroup={studyGroup}
                          onSaveQuestionnaire={handleSaveQuestionnaire}
                          onPracticeAgain={() => {
                            const key = (participantId.trim() || 'Student').toLowerCase();
                            if (!consentedParticipants[key]) {
                              setConsentPendingAction('record');
                              return;
                            }
                            setCurrentScreen('record');
                          }}
                          onConfigureTarget={() => setCurrentScreen('setup')}
                          onViewProgress={() => setCurrentScreen('progress')}
                          attemptsCount={attempts.length}
                          coachingLevel={setupOptions.coachingLevel}
                          onChangeCoachingLevel={handleChangeCoachingLevel}
                          committedMetricId={committedMetricId}
                          onSelectCommitment={handleSelectCommitment}
                          onSaveNegotiatedGoal={handleSaveNegotiatedGoal}
                          onDisagreeCue={handleDisagreeCue}
                          onMarkIntentional={handleMarkIntentional}
                          onRateCue={handleRateCue}
                          suppressedRules={suppressedRules}
                          onUndoSuppression={handleUndoSuppression}
                          onUndoAdaptiveTargets={handleUndoAdaptiveTargets}
                          onOpenCoachQuestions={() => setPendingRevealAttempt(currentAttempt)}
                          onExcludeFiller={handleExcludeFiller}
                          onEditTranscriptSpan={handleEditTranscriptSpan}
                        />
                      );
                    })()
                  )
                ) : (
                  <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
                    <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                      No attempt selected yet
                    </h2>
                    <p className="text-sm text-stone-500 dark:text-stone-400">
                      Record a rehearsal or try a demo session to view your evaluation.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCurrentScreen('setup')}
                      className="px-5 py-2.5 rounded-full bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Go to Setup
                    </button>
                  </div>
                ))}

              {currentScreen === 'progress' && (
                <div className="px-4 py-8">
                  <ProgressScreen
                    attempts={attempts}
                    participantId={participantId}
                    onSelectAttempt={(att) => {
                      setCurrentAttempt(att);
                      setCurrentScreen('dashboard');
                    }}
                    onPracticeAgain={() => setCurrentScreen('record')}
                  />
                </div>
              )}
            </>
          )}
        </main>

        {/* Consent Modal (once per participant ID before first recording) */}
        <ConsentModal
          isOpen={consentPendingAction !== null}
          participantId={participantId.trim() || 'Student'}
          onAgree={() => {
            const key = (participantId.trim() || 'Student').toLowerCase();
            setConsentedParticipants((prev) => ({ ...prev, [key]: true }));
            const nextAction = consentPendingAction;
            setConsentPendingAction(null);
            if (nextAction === 'record') {
              setAnalysisError(null);
              setCurrentScreen('record');
            } else if (nextAction === 'upload') {
              setIsUploadOpen(true);
            }
          }}
          onCancel={() => setConsentPendingAction(null)}
        />

        {/* Coach Reflection / Pre-Verdict Questions Modal */}
        {pendingRevealAttempt && (
          <PreVerdictCheckModal
            attempt={pendingRevealAttempt}
            isOpen={true}
            onComplete={handleCompletePreVerdictCheck}
          />
        )}

        {/* Ask Your Coach Q&A (Coach me level only) */}
        {mode === 'student' &&
          studyGroup === 'Coach' &&
          setupOptions.coachingLevel === 'coach_me' &&
          currentScreen === 'dashboard' &&
          currentAttempt && (
            <AskCoachFloatingChat
              currentAttempt={currentAttempt}
              previousAttempts={attempts}
              onQuestionAsked={handleQuestionAsked}
            />
          )}

        {/* Audio File Upload Modal */}
        <AudioUploader
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onAudioSelected={handleProcessAudio}
        />

        {/* Capabilities & Privacy Modal */}
        <PrivacyAndCapabilitiesModal
          isOpen={capabilitiesModalTab !== null}
          onClose={() => setCapabilitiesModalTab(null)}
          onDeleteAllData={handleDeleteAllStudentData}
          defaultTab={capabilitiesModalTab || 'capabilities'}
        />

        {/* Footer */}
        <footer
          className={`relative z-10 w-full border-t border-stone-200 dark:border-stone-800 py-4 text-center text-xs text-stone-500 dark:text-stone-400 bg-stone-50/92 dark:bg-stone-950/92 transition-all duration-300 ${
            isRoomExplorer ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4">
            <span>Transcription, clarity review, and coaching powered by Gemini</span>
            <span className="text-stone-300 dark:text-stone-700">•</span>
            <button
              type="button"
              onClick={() => setCapabilitiesModalTab('capabilities')}
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              What SpeakSharp can &amp; can&apos;t do
            </button>
            <span className="text-stone-300 dark:text-stone-700">•</span>
            <button
              type="button"
              onClick={() => setCapabilitiesModalTab('privacy')}
              className="font-semibold text-stone-600 dark:text-stone-300 hover:underline cursor-pointer"
            >
              Privacy &amp; data
            </button>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
