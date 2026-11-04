import React, { useState, useEffect } from 'react';
import { TalkTypeId, SpeechAttempt, CoachingTip } from './types/speech';
import { TALK_TYPE_CONFIGS } from './config/talkTypes';
import { Navbar } from './components/Navbar';
import { SetupScreen } from './components/SetupScreen';
import { RecordScreen } from './components/RecordScreen';
import { DashboardScreen } from './components/DashboardScreen';
import { ProgressScreen } from './components/ProgressScreen';
import { AudioUploader } from './components/AudioUploader';
import { analyzeAudioBlob, blobToBase64 } from './utils/audioAnalysis';
import { analyzeTranscriptText } from './utils/textAnalysis';
import { computeSpeechScores } from './utils/scoreCalculator';
import { createDemoSessions, createDemoAudioBlob } from './utils/demoData';

const STORAGE_KEY = 'speaksharp_attempts_v1';

export default function App() {
  const [selectedTalkType, setSelectedTalkType] = useState<TalkTypeId>('pitch');
  const [currentScreen, setCurrentScreen] = useState<'setup' | 'record' | 'dashboard' | 'progress'>('setup');
  
  // Speech attempts state
  const [attempts, setAttempts] = useState<SpeechAttempt[]>([]);
  const [currentAttempt, setCurrentAttempt] = useState<SpeechAttempt | null>(null);

  // Analysis state
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState('');
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Audio Upload Modal
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  // Dark mode
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('speaksharp_dark_mode');
      if (stored !== null) return stored === 'true';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  // Apply dark mode class to root document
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

  // Load saved attempts on initial mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAttempts(parsed);
          setCurrentAttempt(parsed[parsed.length - 1]);
        }
      }
    } catch (err) {
      console.warn('Could not load saved attempts:', err);
    }
  }, []);

  // Save attempts to localStorage with try/catch
  const saveAttempts = (newAttempts: SpeechAttempt[]) => {
    setAttempts(newAttempts);
    try {
      // Omit blob URLs from long-term storage to prevent quota errors
      const sanitized = newAttempts.map((att) => ({
        ...att,
        audioUrl: att.isDemo ? undefined : att.audioUrl,
      }));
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
    setIsAnalysing(true);
    setAnalysisError(null);
    setCurrentScreen('record');

    // Create object URL for audio playback
    const audioUrl = URL.createObjectURL(audioBlob);

    try {
      // Step 1: Decode audio waveform, silence & pitch
      setAnalysisStage('Measuring rhythm, pauses, and vocal dynamic range in code...');
      const audioMetrics = await analyzeAudioBlob(audioBlob);

      // Step 2: Gemini verbatim transcription
      setAnalysisStage('Transcribing spoken audio verbatim with Gemini...');
      const base64Audio = await blobToBase64(audioBlob);

      let transcript = '';
      try {
        const response = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64Audio,
            mimeType: audioBlob.type || 'audio/webm',
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `Server returned ${response.status}`);
        }

        const data = await response.json();
        transcript = data.transcript || '';
      } catch (transcribeErr: any) {
        console.warn('Transcription error:', transcribeErr);
        throw new Error(
          `Transcription service notice: ${transcribeErr.message || 'Could not connect to Gemini'}. Please ensure GEMINI_API_KEY is configured in Secrets or test with the Demo Session.`
        );
      }

      if (!transcript || transcript.trim().length === 0) {
        throw new Error('No spoken words were detected in this audio recording. Please try speaking closer to the microphone.');
      }

      // Step 3: Compute repeatable metrics in code
      setAnalysisStage('Calculating words per minute, filler words & repetition metrics in code...');
      const textMetrics = analyzeTranscriptText(transcript, audioMetrics.durationSeconds);
      const talkConfig = TALK_TYPE_CONFIGS[selectedTalkType];
      const scoreResult = computeSpeechScores(talkConfig, audioMetrics, textMetrics);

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
            weakestMetrics: weakestCandidates,
            transcriptSnippet: transcript.slice(0, 300),
          }),
        });

        if (tipsResponse.ok) {
          const tipsData = await tipsResponse.json();
          if (tipsData.tips && Array.isArray(tipsData.tips) && tipsData.tips.length > 0) {
            coachingTips = tipsData.tips;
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
        talkTypeId: selectedTalkType,
        audioUrl,
        audioDuration: audioMetrics.durationSeconds,
        transcript,
        wordCount: textMetrics.wordCount,
        metrics: scoreResult.metrics,
        overallScore: scoreResult.overallScore,
        weakestMetricIds: scoreResult.weakestMetricIds,
        topCoachingTips: coachingTips,
        pauses: audioMetrics.pauses,
        longestPauseSeconds: audioMetrics.longestPauseSeconds,
        totalLongPauses: audioMetrics.totalLongPauses,
        fillersCount: textMetrics.fillersCount,
        fillersPerMinute: textMetrics.fillersPerMinute,
        fillerList: textMetrics.fillerList,
        repetitionsCount: textMetrics.repetitionsCount,
        repetitionList: textMetrics.repetitionList,
        repeatedWordStats: textMetrics.repeatedWordStats,
        vocalDynamicScore: audioMetrics.vocalDynamicScore,
        pitchVariationHz: audioMetrics.pitchVariationHz,
        waveformPeaks: audioMetrics.waveformPeaks,
        highlightSpans: textMetrics.highlightSpans,
      };

      const updated = [...attempts, newAttempt];
      saveAttempts(updated);
      setCurrentAttempt(newAttempt);
      setIsAnalysing(false);
      setCurrentScreen('dashboard');
    } catch (err: any) {
      console.error('Speech analysis failed:', err);
      setAnalysisError(err.message || 'An unexpected error occurred while processing the speech.');
      setIsAnalysing(false);
    }
  };

  /**
   * Loads realistic demo data so the app can be demonstrated without a mic
   */
  const handleTryDemo = async () => {
    setSelectedTalkType('pitch');
    const demoSessions = createDemoSessions();

    // Synthesize audio preview for demo attempt
    try {
      const demoUrl = await createDemoAudioBlob(demoSessions[1].audioDuration);
      demoSessions[1].audioUrl = demoUrl;
    } catch (err) {
      console.warn('Demo audio synthesis skipped:', err);
    }

    saveAttempts(demoSessions);
    setCurrentAttempt(demoSessions[demoSessions.length - 1]);
    setCurrentScreen('dashboard');
  };

  const activeTalkConfig = TALK_TYPE_CONFIGS[selectedTalkType];

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 transition-colors">
      {/* Navigation header */}
      <Navbar
        currentScreen={currentScreen}
        onNavigate={setCurrentScreen}
        activeTalkConfig={activeTalkConfig}
        hasAttempts={attempts.length > 0}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
      />

      {/* Main Content Area */}
      <main className="flex-1 pb-16">
        {currentScreen === 'setup' && (
          <SetupScreen
            selectedTalkType={selectedTalkType}
            onSelectTalkType={setSelectedTalkType}
            onStartRecording={() => setCurrentScreen('record')}
            onOpenUpload={() => setIsUploadOpen(true)}
            onTryDemo={handleTryDemo}
          />
        )}

        {currentScreen === 'record' && (
          <RecordScreen
            talkConfig={activeTalkConfig}
            onRecordingComplete={handleProcessAudio}
            onCancel={() => setCurrentScreen('setup')}
            isAnalysing={isAnalysing}
            analysisStage={analysisStage}
            analysisError={analysisError}
            onClearError={() => setAnalysisError(null)}
          />
        )}

        {currentScreen === 'dashboard' && currentAttempt && (() => {
          const currentIdx = attempts.findIndex((a) => a.id === currentAttempt.id);
          const previousAttempt = currentIdx > 0 ? attempts[currentIdx - 1] : null;

          return (
            <DashboardScreen
              attempt={currentAttempt}
              previousAttempt={previousAttempt}
              onPracticeAgain={() => setCurrentScreen('record')}
              onViewProgress={() => setCurrentScreen('progress')}
              attemptsCount={attempts.length}
            />
          );
        })()}

        {currentScreen === 'progress' && (
          <div className="px-4 py-8">
            <ProgressScreen
              attempts={attempts}
              onSelectAttempt={(att) => {
                setCurrentAttempt(att);
                setCurrentScreen('dashboard');
              }}
              onPracticeAgain={() => setCurrentScreen('record')}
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

      {/* Small required footer */}
      <footer className="w-full border-t border-stone-200/80 dark:border-stone-800/80 py-4 text-center text-xs text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-stone-950 transition-colors">
        <p>Transcription and tips powered by Gemini</p>
      </footer>
    </div>
  );
}
