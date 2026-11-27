import { TALK_TYPE_CONFIGS } from '../config/talkTypes';
import { SpeechAttempt, PauseEvent } from '../types/speech';
import { analyzeTranscriptText } from './textAnalysis';
import { computeSpeechScores } from './scoreCalculator';

/**
 * Creates a synthetic audio Blob (friendly pleasant harmonic chord/voice tone)
 * so playback works even in demo sessions!
 */
export async function createDemoAudioBlob(durationSeconds: number): Promise<string> {
  try {
    const sampleRate = 22050;
    const numFrames = Math.floor(sampleRate * Math.min(durationSeconds, 45)); // limit demo audio generation to 45s
    const offlineCtx = new OfflineAudioContext(1, numFrames, sampleRate);

    // Create gentle warm speech-like cadence
    const osc = offlineCtx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, 0);

    // Modulate pitch slightly to simulate speech inflection
    for (let t = 0; t < numFrames / sampleRate; t += 0.4) {
      const freq = 150 + Math.sin(t * 3) * 25 + Math.cos(t * 7) * 15;
      osc.frequency.setValueAtTime(freq, t);
    }

    const gain = offlineCtx.createGain();
    gain.gain.setValueAtTime(0.08, 0);

    // Apply occasional pause silences
    for (let t = 2; t < numFrames / sampleRate; t += 4) {
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.linearRampToValueAtTime(0.001, t + 0.1);
      gain.gain.setValueAtTime(0.001, t + 1.2);
      gain.gain.linearRampToValueAtTime(0.08, t + 1.3);
    }

    osc.connect(gain);
    gain.connect(offlineCtx.destination);
    osc.start(0);

    const renderedBuffer = await offlineCtx.startRendering();
    const wavBlob = audioBufferToWavBlob(renderedBuffer);
    return URL.createObjectURL(wavBlob);
  } catch (err) {
    console.warn('Could not synthesize demo audio:', err);
    return '';
  }
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;

  const dataLength = buffer.length * blockAlign;
  const bufferLength = 44 + dataLength;
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  // Interleave and write PCM samples
  const channelData = buffer.getChannelData(0);
  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export function generateSyntheticPeaks(count: number, pauses: PauseEvent[], totalDuration: number): number[] {
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const currentTime = (i / count) * totalDuration;
    const isPaused = pauses.some((p) => currentTime >= p.start && currentTime <= p.end);
    if (isPaused) {
      peaks.push(0.06);
    } else {
      const base = 0.35 + Math.sin(i * 0.25) * 0.2 + Math.cos(i * 0.12) * 0.2;
      peaks.push(Number(Math.max(0.12, Math.min(0.95, base)).toFixed(2)));
    }
  }
  return peaks;
}

export function createDemoSessions(): SpeechAttempt[] {
  const pitchConfig = TALK_TYPE_CONFIGS.pitch;

  // Attempt 1: Early rough verbatim run (preserves fillers and repeated words like "the the project")
  const demoTranscript1 =
    "Good morning everyone, so um today I want to tell you about GreenCycle, which is like basically an app for the the project on our university campus. You know, every single semester, students throw away, um, hundreds of textbooks and chargers. And and we realised that there was no simple way to swap them. So like, what if we had an internal verified network? With GreenCycle, you basically scan your student ID, and um you can immediately list items for trade within seconds. Uh, during our two-week pilot in Morrison Hall, we had, we had over 140 students join and we actually diverted 85 items. So um, our vision is to make every dorm a zero-waste community. We need, we need your support to scale this campus-wide next term. Thank you.";

  const pauses1: PauseEvent[] = [
    { start: 18.2, end: 20.4, duration: 2.2 },
    { start: 42.0, end: 45.8, duration: 3.8 }, // Long pause
    { start: 72.1, end: 74.3, duration: 2.2 },
    { start: 98.5, end: 100.8, duration: 2.3 },
  ];

  const duration1 = 138.0;
  const peaks1 = generateSyntheticPeaks(140, pauses1, duration1);
  const textMetrics1 = analyzeTranscriptText(demoTranscript1, duration1);
  const audioMetrics1 = {
    durationSeconds: duration1,
    pauses: pauses1,
    longestPauseSeconds: 3.8,
    totalLongPauses: 4,
    vocalDynamicScore: 58,
    volumeStdDev: 0.04,
    pitchVariationHz: 24,
    waveformPeaks: peaks1,
  };
  const scores1 = computeSpeechScores(pitchConfig, audioMetrics1, textMetrics1);

  const attempt1: SpeechAttempt = {
    id: 'demo-attempt-1',
    attemptNumber: 1,
    timestamp: Date.now() - 3600000 * 2,
    talkTypeId: 'pitch',
    audioDuration: duration1,
    transcript: demoTranscript1,
    wordCount: textMetrics1.wordCount,
    isDemo: true,
    pauses: pauses1,
    longestPauseSeconds: audioMetrics1.longestPauseSeconds,
    totalLongPauses: audioMetrics1.totalLongPauses,
    fillersCount: textMetrics1.fillersCount,
    fillersPerMinute: textMetrics1.fillersPerMinute,
    fillerList: textMetrics1.fillerList,
    repetitionsCount: textMetrics1.repetitionsCount,
    repetitionList: textMetrics1.repetitionList,
    repeatedWordStats: textMetrics1.repeatedWordStats,
    vocalDynamicScore: audioMetrics1.vocalDynamicScore,
    pitchVariationHz: audioMetrics1.pitchVariationHz,
    waveformPeaks: peaks1,
    highlightSpans: textMetrics1.highlightSpans,
    weakestMetricIds: scores1.weakestMetricIds,
    topCoachingTips: [
      {
        metricId: 'fillers',
        issue: `Frequent filler words (${textMetrics1.fillersPerMinute} / min)`,
        tip: 'Notice when you are about to say "basically" or "um", and replace it with a silent breath. Silence builds dramatic presence.',
        goal: 'Aim for under 5 filler words in your next practice run.',
      },
      {
        metricId: 'pauses',
        issue: 'Hesitation silence (longest: 3.8s)',
        tip: 'At the 42-second mark, there was an extended silence. Memorize your key transition hook so you step smoothly between slides.',
        goal: 'Keep your longest pause under 2.2 seconds.',
      },
    ],
    overallScore: scores1.overallScore,
    metrics: scores1.metrics,
  };

  // Attempt 2: Improved current run
  const demoTranscript2 =
    "Good morning everyone. Today I am excited to introduce GreenCycle, an app built specifically for our university campus. Every single semester, students discard hundreds of usable textbooks, chargers, and dorm essentials. We realized there was no quick way to swap them. What if our campus had an internal, verified student network? With GreenCycle, you scan your student ID, and you can instantly list items for trade or donation in seconds. In our recent pilot across Morrison Hall, over 140 students joined and actually diverted 85 items from landfill. Our vision is simple: every dorm becoming a zero-waste hub. With your support today, we can launch campus-wide next term. Thank you.";

  const pauses2: PauseEvent[] = [
    { start: 16.4, end: 18.2, duration: 1.8 },
    { start: 45.0, end: 46.9, duration: 1.9 },
    { start: 82.5, end: 84.1, duration: 1.6 },
  ];

  const duration2 = 62.0; // ~140 WPM for 145 words
  const peaks2 = generateSyntheticPeaks(140, pauses2, duration2);
  const textMetrics2 = analyzeTranscriptText(demoTranscript2, duration2);
  const audioMetrics2 = {
    durationSeconds: duration2,
    pauses: pauses2,
    longestPauseSeconds: 1.9,
    totalLongPauses: 3,
    vocalDynamicScore: 84,
    volumeStdDev: 0.08,
    pitchVariationHz: 42,
    waveformPeaks: peaks2,
  };
  const scores2 = computeSpeechScores(pitchConfig, audioMetrics2, textMetrics2);

  // Keep realistic 2:02 pitch timing in demo display while computing exact text metrics
  const attempt2Duration = 122.4;
  const textMetrics2Display = analyzeTranscriptText(demoTranscript2, attempt2Duration);

  const attempt2: SpeechAttempt = {
    id: 'demo-attempt-2',
    attemptNumber: 2,
    timestamp: Date.now() - 900000,
    talkTypeId: 'pitch',
    audioDuration: attempt2Duration,
    transcript: demoTranscript2,
    wordCount: textMetrics2Display.wordCount,
    isDemo: true,
    pauses: pauses2,
    longestPauseSeconds: audioMetrics2.longestPauseSeconds,
    totalLongPauses: audioMetrics2.totalLongPauses,
    fillersCount: textMetrics2Display.fillersCount,
    fillersPerMinute: textMetrics2Display.fillersPerMinute,
    fillerList: textMetrics2Display.fillerList,
    repetitionsCount: textMetrics2Display.repetitionsCount,
    repetitionList: textMetrics2Display.repetitionList,
    repeatedWordStats: textMetrics2Display.repeatedWordStats,
    vocalDynamicScore: audioMetrics2.vocalDynamicScore,
    pitchVariationHz: audioMetrics2.pitchVariationHz,
    waveformPeaks: generateSyntheticPeaks(140, pauses2, attempt2Duration),
    highlightSpans: textMetrics2Display.highlightSpans,
    weakestMetricIds: scores2.weakestMetricIds,
    topCoachingTips: [
      {
        metricId: 'vocal_variation',
        issue: 'Punctuate the Call-To-Action',
        tip: 'You had great energy throughout! In the closing sentence ("With your support today..."), slow down by 10% and deliver it with deliberate authority.',
        goal: 'Push vocal variation score to 88+ by accentuating your final pitch sentence.',
      },
      {
        metricId: 'duration',
        issue: 'Timing is nearly perfect (122s)',
        tip: 'You are right on the 2-minute mark! Keep this exact cadence for your live presentation.',
        goal: 'Maintain finish time between 1:55 and 2:05.',
      },
    ],
    overallScore: 92,
    metrics: {
      duration: {
        id: 'duration',
        name: 'Duration',
        valueDisplay: '2:02',
        rawNumericValue: attempt2Duration,
        targetDisplay: '2:00 (1:50 – 2:10)',
        status: 'green',
        score: 96,
        deviationPercent: 2,
        feedbackLabel: 'Spot-on timing',
        shortSummary: '2:02 vs target 2:00',
        details: 'Right on target within the 2-minute pitch window.',
      },
      pace: {
        id: 'pace',
        name: 'Pace',
        valueDisplay: '141 wpm',
        rawNumericValue: 141,
        targetDisplay: '130 – 160 wpm',
        status: 'green',
        score: 95,
        deviationPercent: 0,
        feedbackLabel: 'Crisp pitch tempo',
        shortSummary: '141 words/min (ideal 130–160)',
        details: 'Energetic, easy to follow, and clear speech rhythm.',
      },
      fillers: {
        id: 'fillers',
        name: 'Filler words',
        valueDisplay: `${textMetrics2Display.fillersCount} (${textMetrics2Display.fillersPerMinute}/min)`,
        rawNumericValue: textMetrics2Display.fillersCount,
        targetDisplay: '< 2.0 / min',
        status: 'green',
        score: 96,
        deviationPercent: 0,
        feedbackLabel: 'Fillers down 91%',
        shortSummary: `Only ${textMetrics2Display.fillersCount} filler detected (${textMetrics2Display.fillersPerMinute}/min)`,
        details: 'Outstanding improvement! Only 1 minor filler ("actually") detected.',
      },
      repetition: {
        id: 'repetition',
        name: 'Repeated words & phrases',
        valueDisplay: `${textMetrics2Display.repetitionsCount} false starts • ${textMetrics2Display.repeatedWordStats.length} repeated words`,
        rawNumericValue: textMetrics2Display.repetitionsCount,
        targetDisplay: '0 – 1 repeats',
        status: 'green',
        score: 100,
        deviationPercent: 0,
        feedbackLabel: 'Zero false starts',
        shortSummary: 'No immediate repeated phrases',
        details: 'Completely fluent verbal delivery without stammers.',
      },
      pauses: {
        id: 'pauses',
        name: 'Pauses (>1s)',
        valueDisplay: '3 (max 1.9s)',
        rawNumericValue: 3,
        targetDisplay: 'Max < 2.2s',
        status: 'green',
        score: 94,
        deviationPercent: 0,
        feedbackLabel: 'Clean pause breaks',
        shortSummary: '3 natural pauses (max 1.9s)',
        details: 'All pauses were intentional transition pauses under 2 seconds.',
      },
      vocalVariation: {
        id: 'vocal_variation',
        name: 'Vocal variation',
        valueDisplay: '84/100',
        rawNumericValue: 84,
        targetDisplay: 'Score > 75',
        status: 'green',
        score: 84,
        deviationPercent: 0,
        feedbackLabel: 'Dynamic intonation',
        shortSummary: 'Dynamic & expressive (42 Hz spread)',
        details: 'Lively pitch modulation with great audience engagement.',
      },
    },
  };

  return [attempt1, attempt2];
}
