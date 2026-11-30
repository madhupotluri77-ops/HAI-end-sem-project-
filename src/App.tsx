import React, { useState, useEffect, useRef } from 'react';
import { TalkTypeId, SpeechAttempt, CoachingTip, TranscriptWord, StudyGroup, NextRunGoal, CoachingStyle, TargetMode, CueFeedbackEntry, CueFeedbackReason, LanguageMix } from './types/speech';
import { TALK_TYPE_CONFIGS } from './config/talkTypes';
import { Navbar } from './components/Navbar';
import { SetupScreen } from './components/SetupScreen';
import { ConsentScreen } from './components/ConsentScreen';
import { RecordScreen } from './components/RecordScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { ProgressScreen } from './components/ProgressScreen';
import { AudioUploader } from './components/AudioUploader';
import { AskCoachPanel } from './components/AskCoachPanel';
import { analyzeAudioBlob, blobToBase64 } from './utils/audioAnalysis';
import { resolveGeminiAudioMimeType } from './utils/audioMime';
import { analyzeTranscriptWords, buildWordsFromTranscript, LANGUAGE_MIX_OPTIONS } from './utils/textAnalysis';
import {
  computeSpeechScores,
  computeSuppressedCueTypes,
  selectCoachingCues,
  resolveEffectiveTalkConfig,
  recomputeAttemptFromWords,
} from './utils/scoreCalculator';
import { createDemoSessions, createDemoAudioBlob } from './utils/demoData';
import { saveAudioBlob, loadAudioBlob, clearAudioBlobs } from './utils/audioStorage';
import { downloadAttemptsCsv } from './utils/csvExport';

const STORAGE_KEY = 'speaksharp_attempts_v1';
const PARTICIPANT_STORAGE_KEY = 'speaksharp_participant_id_v1';
const GROUP_STORAGE_KEY = 'speaksharp_study_group_v1';
const COACHING_STYLE_STORAGE_KEY = 'speaksharp_coaching_style_v1';
const CUSTOM_FILLERS_STORAGE_KEY = 'speaksharp_custom_fillers_v1';
const LANGUAGE_MIX_STORAGE_KEY = 'speaksharp_language_mix_v1';
const TARGET_MODE_STORAGE_KEY = 'speaksharp_target_mode_v1';
const SCRIPT_STORAGE_KEY = 'speaksharp_script_text_v1';
const NEXT_GOAL_STORAGE_KEY = 'speaksharp_next_goal_v1';
const CUE_UNHIDDEN_STORAGE_KEY = 'speaksharp_cue_unhidden_at_v1';
const CONSENT_STORAGE_KEY = 'speaksharp_consent_by_participant_v1';

const normalizeConsentParticipantKey = (id: string): string => {
  const trimmed = id.trim().toLowerCase();
  return trimmed || '__default__';
};

export default function App() {
  const [selectedTalkType, setSelectedTalkType] = useState<TalkTypeId>('pitch');
  const [participantId, setParticipantId] = useState<string>(() => {
    try {
      return localStorage.getItem(PARTICIPANT_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [group, setGroup] = useState<StudyGroup>(() => {
    try {
      const saved = localStorage.getItem(GROUP_STORAGE_KEY);
      return saved === 'B' ? 'B' : 'A';
    } catch {
      return 'A';
    }
  });
  const [coachingStyle, setCoachingStyle] = useState<CoachingStyle>(() => {
    try {
      const saved = localStorage.getItem(COACHING_STYLE_STORAGE_KEY);
      return saved === 'direct' || saved === 'exam_focused' ? saved : 'gentle';
    } catch {
      return 'gentle';
    }
  });
  const [customFillers, setCustomFillers] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_FILLERS_STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((item) => String(item || '').trim().toLowerCase())
        .filter(Boolean);
    } catch {
      return [];
    }
  });
  const [languageMix, setLanguageMix] = useState<LanguageMix>(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_MIX_STORAGE_KEY);
      return saved === 'hinglish' || saved === 'tamil_english' || saved === 'other'
        ? saved
        : 'english';
    } catch {
      return 'english';
    }
  });
  const [targetMode, setTargetMode] = useState<TargetMode>(() => {
    try {
      const saved = localStorage.getItem(TARGET_MODE_STORAGE_KEY);
      return saved === 'adaptive' ? 'adaptive' : 'standard';
    } catch {
      return 'standard';
    }
  });
  const [scriptText, setScriptText] = useState<string>(() => {
    try {
      return localStorage.getItem(SCRIPT_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [currentScreen, setCurrentScreen] = useState<'setup' | 'record' | 'dashboard' | 'progress'>('setup');
  const [dashboardView, setDashboardView] = useState<'story' | 'full_data'>('story');
  
  // Speech attempts state
  const [attempts, setAttempts] = useState<SpeechAttempt[]>([]);
  const [currentAttempt, setCurrentAttempt] = useState<SpeechAttempt | null>(null);
  const [pendingNextGoal, setPendingNextGoal] = useState<NextRunGoal | null>(() => {
    try {
      const saved = localStorage.getItem(NEXT_GOAL_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [cueUnhiddenAt, setCueUnhiddenAt] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(CUE_UNHIDDEN_STORAGE_KEY);
      if (!saved) return {};
      const parsed = JSON.parse(saved);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [consentedParticipants, setConsentedParticipants] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(CONSENT_STORAGE_KEY);
      if (!saved) return {};
      const parsed = JSON.parse(saved);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  // Analysis state & in-memory audio preservation for transcription retries
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState('');
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [lastAudioBlob, setLastAudioBlob] = useState<Blob | null>(null);

  // Audio Upload Modal
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const skipNextPersistRef = useRef(false);

  // Enforce dark canvas on root document
  useEffect(() => {
    try {
      document.documentElement.classList.add('dark');
    } catch {
      // ignore DOM errors
    }
  }, []);

  // Persist participant ID, study group, coaching style, custom fillers, target mode, and pending next goal
  useEffect(() => {
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    try {
      localStorage.setItem(PARTICIPANT_STORAGE_KEY, participantId);
      localStorage.setItem(GROUP_STORAGE_KEY, group);
      localStorage.setItem(COACHING_STYLE_STORAGE_KEY, coachingStyle);
      localStorage.setItem(CUSTOM_FILLERS_STORAGE_KEY, JSON.stringify(customFillers));
      localStorage.setItem(LANGUAGE_MIX_STORAGE_KEY, languageMix);
      localStorage.setItem(TARGET_MODE_STORAGE_KEY, targetMode);
      localStorage.setItem(SCRIPT_STORAGE_KEY, scriptText);
      localStorage.setItem(CUE_UNHIDDEN_STORAGE_KEY, JSON.stringify(cueUnhiddenAt));
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(consentedParticipants));
      if (pendingNextGoal) {
        localStorage.setItem(NEXT_GOAL_STORAGE_KEY, JSON.stringify(pendingNextGoal));
      } else {
        localStorage.removeItem(NEXT_GOAL_STORAGE_KEY);
      }
    } catch {
      // ignore localStorage error
    }
  }, [participantId, group, coachingStyle, customFillers, languageMix, targetMode, scriptText, pendingNextGoal, cueUnhiddenAt, consentedParticipants]);

  // Load saved attempts on initial mount and rehydrate playable audio URLs
  useEffect(() => {
    let cancelled = false;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Strip stale blob URLs from prior browser sessions before rendering
          const cleaned: SpeechAttempt[] = parsed.map((att: SpeechAttempt) => ({
            ...att,
            audioUrl: undefined,
          }));
          setAttempts(cleaned);
          setCurrentAttempt(cleaned[cleaned.length - 1]);

          // Restore real blobs from IndexedDB or resynthesize demo audio
          Promise.all(
            cleaned.map(async (att) => {
              if (att.isDemo) {
                const url = await createDemoAudioBlob(att.audioDuration || 60);
                return url ? { ...att, audioUrl: url } : att;
              }
              const blob = await loadAudioBlob(att.id);
              if (blob) {
                return { ...att, audioUrl: URL.createObjectURL(blob) };
              }
              return att;
            })
          ).then((hydrated) => {
            if (cancelled) return;
            setAttempts(hydrated);
            setCurrentAttempt((prev) =>
              prev ? hydrated.find((a) => a.id === prev.id) || hydrated[hydrated.length - 1] : null
            );
          });
        }
      }
    } catch (err) {
      console.warn('Could not load saved attempts:', err);
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Save attempts to localStorage with try/catch (never store ephemeral blob URLs)
  const saveAttempts = (newAttempts: SpeechAttempt[]) => {
    setAttempts(newAttempts);
    try {
      const sanitized = newAttempts.map(({ audioUrl: _omit, ...rest }) => rest);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch (err) {
      console.warn('Failed to save attempts to localStorage:', err);
    }
  };

  /**
   * Main speech processing pipeline:
   * 1. Decode audio & calculate pauses/peaks/vocal variation
   * 2. Send audio to Gemini for verbatim transcript
   * 3. Calculate all metrics in code (WPM, fillers, repeats, scores)
   * 4. Pick top 2 weakest metrics in code
   * 5. Request Gemini coaching tips for the two weakest metrics
   */
  const handleProcessAudio = async (audioBlob: Blob) => {
    setLastAudioBlob(audioBlob);
    setIsAnalysing(true);
    setAnalysisError(null);
    setCurrentScreen('record');

    // Create object URL for audio playback
    const audioUrl = URL.createObjectURL(audioBlob);

    try {
      // Step 1: Decode audio waveform & vocal dynamic range
      setAnalysisStage('Measuring vocal dynamic range and waveform peaks...');
      const audioMetrics = await analyzeAudioBlob(audioBlob);

      // Step 2: Gemini verbatim word-timestamp JSON transcription (with SSE retry/fallback updates)
      setAnalysisStage('Transcribing spoken words & timestamps with Gemini...');
      const base64Audio = await blobToBase64(audioBlob);

      let words: TranscriptWord[] = [];
      try {
        const fileName = audioBlob instanceof File ? audioBlob.name : undefined;
        const resolvedMimeType = resolveGeminiAudioMimeType(audioBlob.type, fileName);

        const response = await fetch('/api/transcribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            audioBase64: base64Audio,
            mimeType: resolvedMimeType,
            fileName,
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
                setAnalysisStage(event.message);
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
            throw new Error('Transcription stream ended unexpectedly before returning results.');
          }
        } else {
          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || `Server returned ${response.status}`);
          }

          const data = await response.json();
          words = Array.isArray(data.words) ? data.words : [];
        }
      } catch (transcribeErr: any) {
        console.warn('Transcription error:', transcribeErr);
        throw new Error(
          `Transcription failed: ${transcribeErr.message || 'Could not connect to Gemini'}. Your recorded audio is kept in memory so you can retry without recording again.`
        );
      }

      if (!words || words.length === 0) {
        throw new Error('No spoken words were detected in this audio recording. Please try speaking closer to the microphone.');
      }

      // Step 3: Compute all word, timing, pause (>1s gaps), filler & repetition metrics from the words array
      setAnalysisStage('Computing pace, pause gaps (>1s), fillers & repetition metrics from word timestamps...');
      const textMetrics = analyzeTranscriptWords(words, audioMetrics.durationSeconds, customFillers);
      const transcript = textMetrics.transcript;
      const baseTalkConfig = TALK_TYPE_CONFIGS[selectedTalkType];
      const talkConfig = resolveEffectiveTalkConfig(baseTalkConfig, targetMode, attempts);
      const suppressedCueTypes = computeSuppressedCueTypes(attempts, cueUnhiddenAt);
      const scoreResult = computeSpeechScores(
        talkConfig,
        audioMetrics,
        textMetrics,
        suppressedCueTypes
      );

      // Step 4: AI Coaching Tips for the top 2 metrics (chosen strictly in code)
      setAnalysisStage('Synthesizing expert coaching tips for your top 2 priorities...');
      let coachingTips: CoachingTip[] = scoreResult.defaultCoachingTips;

      try {
        const weakestCandidates = [
          scoreResult.metrics[scoreResult.weakestMetricIds[0] as keyof typeof scoreResult.metrics],
          scoreResult.metrics[scoreResult.weakestMetricIds[1] as keyof typeof scoreResult.metrics],
        ].map((m) => ({
          id: m.id,
          name: m.name,
          currentValue: m.valueDisplay,
          targetValue: m.targetDisplay,
          difference: m.feedbackLabel,
        }));

        const tipsResponse = await fetch('/api/coaching-tips', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            talkType: talkConfig.name,
            targetDuration: talkConfig.targetDurationSeconds,
            coachingStyle,
            weakestMetrics: weakestCandidates,
            transcriptSnippet: transcript.slice(0, 300),
          }),
        });

        if (tipsResponse.ok) {
          const tipsData = await tipsResponse.json();
          if (tipsData.tips && Array.isArray(tipsData.tips) && tipsData.tips.length > 0) {
            const validIds = new Set(['duration', 'pace', 'fillers', 'repetition', 'pauses', 'vocal_variation']);
            coachingTips = tipsData.tips.map((t: CoachingTip, idx: number) => ({
              ...t,
              metricId:
                t.metricId && validIds.has(t.metricId)
                  ? t.metricId
                  : scoreResult.weakestMetricIds[idx] || scoreResult.weakestMetricIds[0],
            }));
          }
        }
      } catch (tipErr) {
        console.warn('Could not fetch Gemini coaching tips; using deterministic tips:', tipErr);
      }

      // Construct completed attempt object
      const newAttempt: SpeechAttempt = {
        id: `attempt-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        timestamp: Date.now(),
        participantId: participantId.trim(),
        group,
        coachingStyle,
        targetMode,
        effectiveTargets: {
          targetFillersPerMin: talkConfig.targetFillersPerMin,
          targetMaxPauseSeconds: talkConfig.targetMaxPauseSeconds,
        },
        talkTypeId: selectedTalkType,
        audioUrl,
        audioDuration: Math.max(audioMetrics.durationSeconds, textMetrics.durationSeconds),
        transcript,
        originalTranscript: transcript,
        scriptText: scriptText.trim() || undefined,
        words: textMetrics.words,
        originalWords: textMetrics.words,
        originalOverallScore: scoreResult.overallScore,
        correctionCount: 0,
        wordCount: textMetrics.wordCount,
        metrics: scoreResult.metrics,
        overallScore: scoreResult.overallScore,
        weakestMetricIds: scoreResult.weakestMetricIds,
        topCoachingTips: coachingTips,
        hiddenCueTypes: scoreResult.hiddenCueTypes,
        fallbackCueTypes: scoreResult.fallbackCueTypes,
        pauses: textMetrics.pauses,
        longestPauseSeconds: textMetrics.longestPauseSeconds,
        totalLongPauses: textMetrics.totalLongPauses,
        fillersCount: textMetrics.fillersCount,
        fillersPerMinute: textMetrics.fillersPerMinute,
        fillerList: textMetrics.fillerList,
        repetitionsCount: textMetrics.repetitionsCount,
        repetitionList: textMetrics.repetitionList,
        repeatedWordStats: textMetrics.repeatedWordStats,
        vocalDynamicScore: audioMetrics.vocalDynamicScore,
        pitchVariationHz: audioMetrics.pitchVariationHz,
        pitchSemitoneStdDev: audioMetrics.pitchSemitoneStdDev,
        medianPitchHz: audioMetrics.medianPitchHz,
        voicedFrameCount: audioMetrics.voicedFrameCount,
        hasEnoughVoicedAudio: audioMetrics.hasEnoughVoicedAudio,
        pitchContour: audioMetrics.pitchContour,
        waveformPeaks: audioMetrics.waveformPeaks,
        highlightSpans: textMetrics.highlightSpans,
        targetGoalForThisRun: pendingNextGoal || undefined,
      };

      const updated = [...attempts, newAttempt];
      saveAttempts(updated);
      saveAudioBlob(newAttempt.id, audioBlob).catch(() => {});
      setCurrentAttempt(newAttempt);
      setPendingNextGoal(null);
      setLastAudioBlob(null);
      setIsAnalysing(false);
      setDashboardView('story');
      setCurrentScreen('dashboard');
    } catch (err: any) {
      console.error('Speech analysis failed:', err);
      URL.revokeObjectURL(audioUrl);
      setAnalysisError(err.message || 'An unexpected error occurred while processing the speech.');
      setIsAnalysing(false);
    }
  };

  const handleRetryTranscription = () => {
    if (lastAudioBlob && !isAnalysing) {
      handleProcessAudio(lastAudioBlob);
    }
  };

  /**
   * Loads realistic demo data so the app can be demonstrated without a mic
   */
  const handleTryDemo = async () => {
    setSelectedTalkType('pitch');
    const demoSessions = createDemoSessions().map((att) => ({
      ...att,
      participantId: participantId.trim(),
      group,
      scriptText: scriptText.trim() || undefined,
      originalTranscript: att.originalTranscript ?? att.transcript,
      originalWords: att.originalWords ?? att.words,
      originalOverallScore: att.originalOverallScore ?? att.overallScore,
      correctionCount: att.correctionCount ?? 0,
    }));

    // Synthesize audio preview for all demo attempts
    try {
      await Promise.all(
        demoSessions.map(async (session) => {
          const demoUrl = await createDemoAudioBlob(session.audioDuration);
          if (demoUrl) session.audioUrl = demoUrl;
        })
      );
    } catch (err) {
      console.warn('Demo audio synthesis skipped:', err);
    }

    saveAttempts(demoSessions);
    setCurrentAttempt(demoSessions[demoSessions.length - 1]);
    setPendingNextGoal(null);
    setDashboardView('story');
    setCurrentScreen('dashboard');
  };

  const handleSaveNextRunGoal = (attemptId: string, goal: NextRunGoal) => {
    const updated = attempts.map((att) =>
      att.id === attemptId ? { ...att, nextRunGoal: goal } : att
    );
    saveAttempts(updated);
    if (currentAttempt && currentAttempt.id === attemptId) {
      setCurrentAttempt({ ...currentAttempt, nextRunGoal: goal });
    }
    setPendingNextGoal(goal);
  };

  const handleToggleCustomGoalMet = (attemptId: string, met: boolean) => {
    const updated = attempts.map((att) =>
      att.id === attemptId && att.targetGoalForThisRun
        ? {
            ...att,
            targetGoalForThisRun: { ...att.targetGoalForThisRun, customSelfMet: met },
          }
        : att
    );
    saveAttempts(updated);
    if (currentAttempt && currentAttempt.id === attemptId && currentAttempt.targetGoalForThisRun) {
      setCurrentAttempt({
        ...currentAttempt,
        targetGoalForThisRun: { ...currentAttempt.targetGoalForThisRun, customSelfMet: met },
      });
    }
  };

  const handleDismissHighlight = (
    attemptId: string,
    wordIndices: number[],
    spanType: 'filler' | 'repetition'
  ) => {
    const target = attempts.find((a) => a.id === attemptId);
    if (!target || wordIndices.length === 0) return;

    const baseWords =
      target.words && target.words.length > 0
        ? target.words
        : buildWordsFromTranscript(target.transcript, target.audioDuration);

    const indexSet = new Set(wordIndices);
    const updatedWords = baseWords.map((w, idx) => {
      if (!indexSet.has(idx)) return w;
      return {
        ...w,
        ...(spanType === 'filler' ? { ignoreFiller: true } : { ignoreRepetition: true }),
      };
    });

    const targetIdx = attempts.findIndex((a) => a.id === attemptId);
    const priorAttempts = targetIdx > 0 ? attempts.slice(0, targetIdx) : [];
    const suppressedCueTypes = computeSuppressedCueTypes(priorAttempts, cueUnhiddenAt);

    const recomputed = recomputeAttemptFromWords(
      target,
      updatedWords,
      customFillers,
      true,
      suppressedCueTypes
    );
    const updated = attempts.map((a) => (a.id === attemptId ? recomputed : a));
    saveAttempts(updated);
    if (currentAttempt?.id === attemptId) {
      setCurrentAttempt(recomputed);
    }
  };

  const handleEditWord = (attemptId: string, wordIndex: number, newText: string) => {
    const trimmed = newText.trim();
    if (!trimmed) return;

    const targetIdx = attempts.findIndex((a) => a.id === attemptId);
    const target = targetIdx >= 0 ? attempts[targetIdx] : undefined;
    if (!target) return;

    const baseWords =
      target.words && target.words.length > 0
        ? target.words
        : buildWordsFromTranscript(target.transcript, target.audioDuration);

    if (!baseWords[wordIndex] || baseWords[wordIndex].word === trimmed) return;

    const updatedWords = baseWords.map((w, idx) =>
      idx === wordIndex
        ? { ...w, word: trimmed, ignoreFiller: false, ignoreRepetition: false }
        : w
    );

    const priorAttempts = targetIdx > 0 ? attempts.slice(0, targetIdx) : [];
    const suppressedCueTypes = computeSuppressedCueTypes(priorAttempts, cueUnhiddenAt);

    const recomputed = recomputeAttemptFromWords(
      target,
      updatedWords,
      customFillers,
      true,
      suppressedCueTypes
    );
    const updated = attempts.map((a) => (a.id === attemptId ? recomputed : a));
    saveAttempts(updated);
    if (currentAttempt?.id === attemptId) {
      setCurrentAttempt(recomputed);
    }
  };

  const handleRateCue = (
    attemptId: string,
    cueIndex: number,
    metricId: string,
    issue: string,
    rating: 'up' | 'down' | null,
    reason?: CueFeedbackReason
  ) => {
    const updated = attempts.map((att) => {
      if (att.id !== attemptId) return att;
      const existing = att.cueFeedback || [];
      const filtered = existing.filter((entry) =>
        metricId ? entry.metricId !== metricId : entry.cueIndex !== cueIndex
      );
      if (rating === null) {
        return { ...att, cueFeedback: filtered };
      }
      const nextEntry: CueFeedbackEntry = {
        cueIndex,
        metricId,
        issue,
        rating,
        ...(rating === 'down' && reason ? { reason } : {}),
        updatedAt: Date.now(),
      };
      return { ...att, cueFeedback: [...filtered, nextEntry] };
    });

    saveAttempts(updated);
    if (currentAttempt?.id === attemptId) {
      const nextCurrent = updated.find((a) => a.id === attemptId);
      if (nextCurrent) setCurrentAttempt(nextCurrent);
    }
  };

  const handleShowHiddenCue = (attemptId: string, metricId: string) => {
    const nextUnhiddenAt = {
      ...cueUnhiddenAt,
      [metricId]: Date.now(),
    };
    setCueUnhiddenAt(nextUnhiddenAt);

    const targetIdx = attempts.findIndex((a) => a.id === attemptId);
    if (targetIdx === -1) return;

    const target = attempts[targetIdx];
    const priorAttempts = targetIdx > 0 ? attempts.slice(0, targetIdx) : [];
    const remainingSuppressed = computeSuppressedCueTypes(priorAttempts, nextUnhiddenAt);

    const baseConfig = TALK_TYPE_CONFIGS[target.talkTypeId];
    const effectiveConfig = {
      ...baseConfig,
      targetFillersPerMin:
        target.effectiveTargets?.targetFillersPerMin ?? baseConfig.targetFillersPerMin,
      targetMaxPauseSeconds:
        target.effectiveTargets?.targetMaxPauseSeconds ?? baseConfig.targetMaxPauseSeconds,
    };

    const allMetrics = [
      target.metrics.duration,
      target.metrics.pace,
      target.metrics.fillers,
      target.metrics.repetition,
      target.metrics.pauses,
      target.metrics.vocalVariation,
    ];

    const selection = selectCoachingCues(
      allMetrics,
      effectiveConfig,
      remainingSuppressed,
      target.topCoachingTips
    );

    const updatedTarget: SpeechAttempt = {
      ...target,
      weakestMetricIds: selection.weakestMetricIds,
      topCoachingTips: selection.coachingTips,
      hiddenCueTypes: selection.hiddenCueTypes,
      fallbackCueTypes: selection.fallbackCueTypes,
    };

    const updated = attempts.map((a) => (a.id === attemptId ? updatedTarget : a));
    saveAttempts(updated);
    if (currentAttempt?.id === attemptId) {
      setCurrentAttempt(updatedTarget);
    }
  };

  const handleUpdateAttempt = (updatedTarget: SpeechAttempt) => {
    const updated = attempts.map((a) => (a.id === updatedTarget.id ? updatedTarget : a));
    saveAttempts(updated);
    if (currentAttempt?.id === updatedTarget.id) {
      setCurrentAttempt(updatedTarget);
    }
  };

  const handleResolveReplayWordIssue = (
    attemptId: string,
    payload: {
      threadId: string;
      wordIndices: number[];
      spanType: 'filler' | 'repetition';
      action: 'intentional' | 'disagree';
      reason?: string;
      note: string;
      timestampSeconds: number;
    }
  ) => {
    const targetIdx = attempts.findIndex((a) => a.id === attemptId);
    const target = targetIdx >= 0 ? attempts[targetIdx] : undefined;
    if (!target || payload.wordIndices.length === 0) return;

    const baseWords =
      target.words && target.words.length > 0
        ? target.words
        : buildWordsFromTranscript(target.transcript, target.audioDuration);

    const indexSet = new Set(payload.wordIndices);
    const updatedWords = baseWords.map((w, idx) => {
      if (!indexSet.has(idx)) return w;
      return {
        ...w,
        ...(payload.spanType === 'filler'
          ? { ignoreFiller: true }
          : { ignoreRepetition: true }),
      };
    });

    const priorAttempts = targetIdx > 0 ? attempts.slice(0, targetIdx) : [];
    const suppressedCueTypes = computeSuppressedCueTypes(priorAttempts, cueUnhiddenAt);

    const recomputed = recomputeAttemptFromWords(
      target,
      updatedWords,
      customFillers,
      true,
      suppressedCueTypes
    );

    const existingThreads = target.commentThreads || [];
    const existingIdx = existingThreads.findIndex((t) => t.id === payload.threadId);
    const metricId = payload.spanType === 'filler' ? 'fillers' : 'repetition';
    const nextThread =
      existingIdx >= 0
        ? {
            ...existingThreads[existingIdx],
            observation: payload.note,
            status: 'resolved' as const,
            action: payload.action,
            reason: payload.reason,
          }
        : {
            id: payload.threadId,
            metricId,
            timestampSeconds: payload.timestampSeconds,
            observation: payload.note,
            status: 'resolved' as const,
            action: payload.action,
            reason: payload.reason,
            replies: [],
          };

    const nextThreads =
      existingIdx >= 0
        ? existingThreads.map((t, idx) => (idx === existingIdx ? nextThread : t))
        : [...existingThreads, nextThread];

    const finalAttempt: SpeechAttempt = {
      ...recomputed,
      commentThreads: nextThreads,
    };

    const updated = attempts.map((a) => (a.id === attemptId ? finalAttempt : a));
    saveAttempts(updated);
    if (currentAttempt?.id === attemptId) {
      setCurrentAttempt(finalAttempt);
    }
  };

  const handleSaveReplayWordReply = (
    attemptId: string,
    payload: {
      threadId: string;
      metricId: string;
      timestampSeconds: number;
      observation: string;
      userText: string;
      assistantText: string;
    }
  ) => {
    const target = attempts.find((a) => a.id === attemptId);
    if (!target) return;

    const now = Date.now();
    const newMsgs = [
      { role: 'user' as const, content: payload.userText, timestamp: now },
      { role: 'assistant' as const, content: payload.assistantText, timestamp: now + 1 },
    ];

    const existingThreads = target.commentThreads || [];
    const existingIdx = existingThreads.findIndex((t) => t.id === payload.threadId);

    const nextThreads =
      existingIdx >= 0
        ? existingThreads.map((t, idx) =>
            idx === existingIdx ? { ...t, replies: [...t.replies, ...newMsgs] } : t
          )
        : [
            ...existingThreads,
            {
              id: payload.threadId,
              metricId: payload.metricId,
              timestampSeconds: payload.timestampSeconds,
              observation: payload.observation,
              status: 'open' as const,
              action: 'normal' as const,
              replies: newMsgs,
            },
          ];

    const updatedAttempt: SpeechAttempt = {
      ...target,
      commentThreads: nextThreads,
    };

    const updated = attempts.map((a) => (a.id === attemptId ? updatedAttempt : a));
    saveAttempts(updated);
    if (currentAttempt?.id === attemptId) {
      setCurrentAttempt(updatedAttempt);
    }
  };

  const handleExportCsv = () => {
    downloadAttemptsCsv(attempts);
  };

  const handleDeleteAllData = () => {
    // Revoke any in-memory blob audio URLs
    for (const att of attempts) {
      if (att.audioUrl && att.audioUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(att.audioUrl);
        } catch {
          // ignore revoke error
        }
      }
    }

    skipNextPersistRef.current = true;
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('speaksharp_')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => localStorage.removeItem(key));
    } catch {
      // ignore localStorage error
    }

    setAttempts([]);
    setCurrentAttempt(null);
    setPendingNextGoal(null);
    setParticipantId('');
    setGroup('A');
    setCoachingStyle('gentle');
    setCustomFillers([]);
    setLanguageMix('english');
    setTargetMode('standard');
    setScriptText('');
    setCueUnhiddenAt({});
    setConsentedParticipants({});
    setSelectedTalkType('pitch');
    setLastAudioBlob(null);
    setAnalysisError(null);
    clearAudioBlobs().catch(() => {});
  };

  const handleChangeLanguageMix = (nextMix: LanguageMix) => {
    const prevOption = LANGUAGE_MIX_OPTIONS.find((opt) => opt.id === languageMix);
    const nextOption = LANGUAGE_MIX_OPTIONS.find((opt) => opt.id === nextMix);
    const prevSet = new Set(prevOption?.fillers || []);
    const nextFillers = nextOption?.fillers || [];
    const nextSet = new Set(nextFillers);

    setLanguageMix(nextMix);
    setCustomFillers((prev) => {
      const retained = prev.filter((word) => !prevSet.has(word) || nextSet.has(word));
      const existing = new Set(retained);
      const additions = nextFillers.filter((word) => !existing.has(word));
      return [...retained, ...additions];
    });
  };

  const activeTalkConfig = TALK_TYPE_CONFIGS[selectedTalkType];
  const effectiveTalkConfig = resolveEffectiveTalkConfig(activeTalkConfig, targetMode, attempts);
  const consentKey = normalizeConsentParticipantKey(participantId);
  const hasConsentedForCurrentParticipant = Boolean(consentedParticipants[consentKey]);
  const handleRecordConsentAgreed = () => {
    setConsentedParticipants((prev) => ({
      ...prev,
      [consentKey]: Date.now(),
    }));
  };
  const isStoryScreenActive =
    currentScreen === 'dashboard' && Boolean(currentAttempt) && dashboardView === 'story';

  return (
    <div className="relative min-h-screen flex flex-col bg-[#0A0A0F] text-[#F4F4F8] overflow-x-hidden">
      {/* Unified Slim Header on EVERY screen (Setup, Record, Story, Full data, Progress) */}
      <Navbar
        currentScreen={currentScreen}
        onNavigate={setCurrentScreen}
        activeTalkConfig={activeTalkConfig}
        hasAttempts={attempts.length > 0}
      />

      {/* Main Content Area */}
      <main
        className={`relative z-10 flex-1 flex flex-col min-h-0 ${
          isStoryScreenActive ? '' : 'pb-16'
        }`}
      >
        {currentScreen === 'setup' && (
          <SetupScreen
            participantId={participantId}
            onChangeParticipantId={setParticipantId}
            group={group}
            onChangeGroup={setGroup}
            coachingStyle={coachingStyle}
            onChangeCoachingStyle={setCoachingStyle}
            customFillers={customFillers}
            onChangeCustomFillers={setCustomFillers}
            languageMix={languageMix}
            onChangeLanguageMix={handleChangeLanguageMix}
            targetMode={targetMode}
            onChangeTargetMode={setTargetMode}
            scriptText={scriptText}
            onChangeScriptText={setScriptText}
            effectiveTalkConfig={effectiveTalkConfig}
            attemptsCount={attempts.length}
            selectedTalkType={selectedTalkType}
            onSelectTalkType={setSelectedTalkType}
            onStartRecording={() => setCurrentScreen('record')}
            onOpenUpload={() => setIsUploadOpen(true)}
            onTryDemo={handleTryDemo}
            onDeleteAllData={handleDeleteAllData}
          />
        )}

        {currentScreen === 'record' &&
          (!hasConsentedForCurrentParticipant && !isAnalysing && !analysisError ? (
            <ConsentScreen
              key={consentKey}
              participantId={participantId}
              onAgree={handleRecordConsentAgreed}
              onBack={() => setCurrentScreen('setup')}
            />
          ) : (
            <RecordScreen
              talkConfig={effectiveTalkConfig}
              onRecordingComplete={handleProcessAudio}
              onCancel={() => setCurrentScreen('setup')}
              isAnalysing={isAnalysing}
              analysisStage={analysisStage}
              analysisError={analysisError}
              onClearError={() => setAnalysisError(null)}
              canRetryTranscription={lastAudioBlob !== null}
              onRetryTranscription={handleRetryTranscription}
            />
          ))}

        {currentScreen === 'dashboard' && currentAttempt && (() => {
          const currentIdx = attempts.findIndex((a) => a.id === currentAttempt.id);
          const previousAttempt = currentIdx > 0 ? attempts[currentIdx - 1] : null;

          return (
            <DashboardScreen
              attempt={currentAttempt}
              previousAttempt={previousAttempt}
              allAttempts={attempts}
              customFillers={customFillers}
              onPracticeAgain={() => setCurrentScreen('record')}
              onViewProgress={() => setCurrentScreen('progress')}
              onExportCsv={handleExportCsv}
              onSaveNextRunGoal={(goal) => handleSaveNextRunGoal(currentAttempt.id, goal)}
              onToggleCustomGoalMet={(met) => handleToggleCustomGoalMet(currentAttempt.id, met)}
              onDismissHighlight={handleDismissHighlight}
              onEditWord={handleEditWord}
              onRateCue={handleRateCue}
              onShowHiddenCue={handleShowHiddenCue}
              onUpdateAttempt={handleUpdateAttempt}
              onResolveReplayWordIssue={handleResolveReplayWordIssue}
              onSaveReplayWordReply={handleSaveReplayWordReply}
              attemptsCount={attempts.length}
              dashboardView={dashboardView}
              onChangeDashboardView={setDashboardView}
            />
          );
        })()}

        {currentScreen === 'dashboard' && !currentAttempt && (
          <div className="max-w-2xl mx-auto px-6 py-16 w-full">
            <div className="ds-card p-8 text-center space-y-6">
              <div className="space-y-2">
                <h2 className="font-display text-[32px] font-bold text-[#F4F4F8]">
                  No speech analysed yet
                </h2>
                <p className="text-[16px] text-[#A1A1B5]">
                  Record a rehearsal, upload an audio clip, or launch the demo session to see your Wrapped story and Full data view.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => setCurrentScreen('record')}
                  className="ds-btn-primary text-[16px]"
                >
                  Start Recording
                </button>
                <button
                  type="button"
                  onClick={handleTryDemo}
                  className="ds-btn-secondary text-[16px]"
                >
                  Try Demo Session
                </button>
              </div>
            </div>
          </div>
        )}

        {currentScreen === 'progress' && (
          <div className="px-4 py-8">
            <ProgressScreen
              attempts={attempts}
              onSelectAttempt={(att) => {
                setCurrentAttempt(att);
                setDashboardView('story');
                setCurrentScreen('dashboard');
              }}
              onPracticeAgain={() => setCurrentScreen('record')}
              onExportCsv={handleExportCsv}
            />
          </div>
        )}
      </main>

      {/* Audio File Upload Modal */}
      <AudioUploader
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onAudioSelected={handleProcessAudio}
      />

      {/* Footer (omitted on full-bleed Story viewport so Back/Next fit cleanly) */}
      {!isStoryScreenActive && (
        <footer className="relative z-0 w-full border-t border-white/[0.08] py-4 text-center text-[14px] text-[#A1A1B5] bg-[#0A0A0F]">
          <p>Transcription and tips powered by Gemini</p>
        </footer>
      )}

      {/* Floating Circular "Ask your coach" Button & Small Chat Panel on Every Screen */}
      {(() => {
        const activeCoachAttempt =
          currentAttempt || (attempts.length > 0 ? attempts[attempts.length - 1] : null);
        const activeIdx = activeCoachAttempt
          ? attempts.findIndex((a) => a.id === activeCoachAttempt.id)
          : -1;
        const previousCoachAttempt = activeIdx > 0 ? attempts[activeIdx - 1] : null;
        return (
          <AskCoachPanel
            attempt={activeCoachAttempt}
            previousAttempt={previousCoachAttempt}
          />
        );
      })()}
    </div>
  );
}
