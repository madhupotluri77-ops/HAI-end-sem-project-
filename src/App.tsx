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
} from './types/speech';
import { TALK_TYPE_CONFIGS, buildEffectiveTalkConfig } from './config/talkTypes';
import { Navbar } from './components/Navbar';
import { SetupScreen } from './components/SetupScreen';
import { RecordScreen } from './components/RecordScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { ProgressScreen } from './components/ProgressScreen';
import { CreatorDashboard } from './components/CreatorDashboard';
import { AudioUploader } from './components/AudioUploader';
import {
  PresentationRoomCanvas,
  RoomStation,
} from './components/PresentationRoomCanvas';
import { analyzeAudioBlob, blobToBase64 } from './utils/audioAnalysis';
import { analyzeTranscriptText } from './utils/textAnalysis';
import { computeSpeechScores } from './utils/scoreCalculator';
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

export default function App() {
  const [mode, setMode] = useState<'student' | 'creator'>('student');
  // Student session token held strictly in React memory (never localStorage/sessionStorage)
  const studentTokenRef = useRef<string | null>(null);
  const tokenParticipantRef = useRef<string>('');

  // Student session identity & settings
  const [participantId, setParticipantId] = useState<string>('');
  const [studyGroup, setStudyGroup] = useState<StudyGroup>('Coach');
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
  const [analysisError, setAnalysisError] = useState<ErrorNotice | null>(null);
  const [failedAudioBlob, setFailedAudioBlob] = useState<Blob | null>(null);

  // Audio Upload Modal
  const [isUploadOpen, setIsUploadOpen] = useState(false);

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

  /**
   * Main speech processing pipeline:
   * 1. Decode audio & verify non-silent speech signal
   * 2. Send audio to server-side Gemini for verbatim transcript (with slow-network timeout detection)
   * 3. Calculate all metrics & scores in code
   * 4. Request Gemini coaching tips + personalized feedback AND Speech Clarity analysis
   * 5. Persist strictly under current student's server session
   */
  const handleProcessAudio = async (audioBlob: Blob) => {
    setIsAnalysing(true);
    setAnalysisError(null);
    setFailedAudioBlob(null);
    setCurrentScreen('record');

    const audioUrl = URL.createObjectURL(audioBlob);
    const talkConfig = buildEffectiveTalkConfig(selectedTalkType, targetDurationSeconds);
    const activePid = participantId.trim() || 'Student';

    try {
      // Step 1: Decode audio waveform, pauses & vocal variation
      setAnalysisStage('Measuring rhythm, pauses (0.5s+), pitch & vocal emphasis...');
      let audioMetrics;
      try {
        audioMetrics = await analyzeAudioBlob(audioBlob);
      } catch {
        throw new StructuredAnalysisError({
          kind: 'no_audio_detected',
          title: 'Could Not Read Audio',
          whatHappened: 'The recorded or uploaded audio could not be decoded.',
          nextStep:
            'Please try recording again or upload a standard MP3, WAV, M4A, or WebM audio file.',
        });
      }

      if (audioMetrics.durationSeconds < 0.6 || audioMetrics.maxRms < 0.008) {
        throw new StructuredAnalysisError({
          kind: 'no_audio_detected',
          title: 'No Audio Detected',
          whatHappened:
            'Your recording was silent or too brief for speech analysis.',
          nextStep:
            'Check that your microphone is unmuted, speak clearly close to the mic for at least a few seconds, or try the Demo Session.',
        });
      }

      // Step 2: Gemini verbatim transcription with 503/429 retries (waits of 2s, 5s, 10s)
      const base64Audio = await blobToBase64(audioBlob);
      let cleanMime = audioBlob.type || 'audio/webm';
      if (
        (audioBlob instanceof File && /\.(mpeg|mpg|mpga)$/i.test(audioBlob.name)) ||
        cleanMime === 'video/mpeg' ||
        cleanMime === 'audio/mpg' ||
        cleanMime === 'audio/mpga'
      ) {
        cleanMime = 'audio/mpeg';
      }

      let transcript = '';
      let words: TranscriptWord[] = [];
      let transcriptionSuccess = false;
      let lastErrorNotice: ErrorNotice | null = null;
      const RETRY_DELAYS_SEC = [2, 5, 10];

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
        const timeoutId = window.setTimeout(() => controller.abort(), 45000);

        try {
          const response = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: cleanMime,
            }),
          });

          clearTimeout(timeoutId);

          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            const status = response.status;
            const isRetryable = status === 503 || status === 429;

            if (isRetryable && attempt < RETRY_DELAYS_SEC.length) {
              continue;
            }

            throw new StructuredAnalysisError({
              kind: 'transcription_failed',
              title: 'Transcription Failed',
              whatHappened:
                errData.error || `The transcription service returned status ${response.status}.`,
              nextStep:
                'Your audio has been kept. Click "Retry transcription" below to try again, or use Try Demo Session Instead.',
            });
          }

          const data = await response.json();
          transcript = data.transcript || '';
          words = Array.isArray(data.words) ? data.words : [];
          transcriptionSuccess = true;
          break;
        } catch (transcribeErr: any) {
          clearTimeout(timeoutId);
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
            };
            break;
          }
          lastErrorNotice = {
            kind: 'transcription_failed',
            title: 'Transcription Failed',
            whatHappened:
              transcribeErr?.message || 'Could not reach the transcription service.',
            nextStep:
              'Your audio has been kept. Click "Retry transcription" below or use Try Demo Session Instead.',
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
            'Your audio has been kept. Click "Retry transcription" below or try again in a moment.',
        });
      }

      if (!transcript || transcript.trim().length === 0) {
        throw new StructuredAnalysisError({
          kind: 'no_audio_detected',
          title: 'No Speech Detected',
          whatHappened:
            'Gemini did not detect any spoken words in this recording.',
          nextStep:
            'Move closer to your microphone, speak clearly, and record again — or try the Demo Session.',
        });
      }

      // Step 3: Compute repeatable metrics in code
      setAnalysisStage('Calculating pace, fillers, repetition & overall score...');
      const textMetrics = analyzeTranscriptText(transcript, audioMetrics.durationSeconds);
      const scoreResult = computeSpeechScores(talkConfig, audioMetrics, textMetrics);

      // Step 4: Parallel AI Coaching + Personalized Feedback & Clarity/Pronunciation Analysis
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
            talkType: talkConfig.name,
            targetDuration: talkConfig.targetDurationSeconds,
            weakestMetrics: weakestCandidates,
            allMetrics: allMetricsSummary,
            transcript,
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
        topCoachingTips: coachingTips,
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
      };

      const savedAttempt = await persistAttemptToServer(localAttempt, activePid);
      setAttempts((prev) => [...prev, savedAttempt]);
      setCurrentAttempt(savedAttempt);
      setFailedAudioBlob(null);
      setIsAnalysing(false);
      setCurrentScreen('dashboard');
    } catch (err: any) {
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
                    setAnalysisError(null);
                    setCurrentScreen('record');
                  }}
                  onOpenUpload={() => setIsUploadOpen(true)}
                  onTryDemo={handleTryDemo}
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
                        onPracticeAgain={() => setCurrentScreen('record')}
                        onConfigureTarget={() => setCurrentScreen('setup')}
                        onViewProgress={() => setCurrentScreen('progress')}
                        attemptsCount={attempts.length}
                      />
                    );
                  })()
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

        {/* Audio File Upload Modal */}
        <AudioUploader
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onAudioSelected={handleProcessAudio}
        />

        {/* Footer */}
        <footer
          className={`relative z-10 w-full border-t border-stone-200 dark:border-stone-800 py-4 text-center text-xs text-stone-500 dark:text-stone-400 bg-stone-50/92 dark:bg-stone-950/92 transition-all duration-300 ${
            isRoomExplorer ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <p>Transcription, clarity review, and coaching powered by Gemini</p>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
