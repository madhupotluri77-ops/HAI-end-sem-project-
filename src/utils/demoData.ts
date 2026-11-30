import { TALK_TYPE_CONFIGS } from '../config/talkTypes';
import { SpeechAttempt, PauseEvent, HighlightedSpan, TranscriptWord } from '../types/speech';

/**
 * Creates a synthetic audio Blob (friendly pleasant harmonic chord/voice tone)
 * so playback works even in demo sessions!
 */
export async function createDemoAudioBlob(durationSeconds: number): Promise<string> {
  try {
    const sampleRate = 22050;
    const clampedDur = Math.max(5, Math.min(durationSeconds, 180));
    const numFrames = Math.floor(sampleRate * clampedDur);
    const offlineCtx = new OfflineAudioContext(1, numFrames, sampleRate);

    // Create warm speech-like cadence with fundamental + gentle harmonic
    const osc1 = offlineCtx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(165, 0);

    const osc2 = offlineCtx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(330, 0);

    for (let t = 0; t < clampedDur; t += 0.35) {
      const freq = 155 + Math.sin(t * 3.1) * 28 + Math.cos(t * 6.7) * 14;
      osc1.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq * 2, t);
    }

    const gain = offlineCtx.createGain();
    gain.gain.setValueAtTime(0.32, 0);

    const harmonicGain = offlineCtx.createGain();
    harmonicGain.gain.setValueAtTime(0.25, 0);

    // Apply occasional pause silences
    for (let t = 3; t < clampedDur - 1.5; t += 5) {
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.linearRampToValueAtTime(0.005, t + 0.12);
      gain.gain.setValueAtTime(0.005, t + 1.25);
      gain.gain.linearRampToValueAtTime(0.32, t + 1.38);
    }

    osc1.connect(gain);
    osc2.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(offlineCtx.destination);
    osc1.start(0);
    osc2.start(0);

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

function generateSyntheticPitchContour(
  totalDuration: number,
  medianHz: number,
  amplitudeHz: number,
  pauses: PauseEvent[],
  count = 96
) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const time = Number((((i + 0.5) / count) * totalDuration).toFixed(2));
    const inPause = pauses.some((p) => time >= p.start && time <= p.end);
    if (inPause) continue;
    const hz = Math.round(
      medianHz + Math.sin(i * 0.45) * amplitudeHz * 0.8 + Math.cos(i * 0.22) * amplitudeHz * 0.4
    );
    points.push({ time, hz: Math.max(75, Math.min(380, hz)) });
  }
  return points;
}

function buildDemoWords(transcript: string, pauses: PauseEvent[], totalDuration: number): TranscriptWord[] {
  const tokens = transcript.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const totalPauseTime = pauses.reduce((acc, p) => acc + p.duration, 0);
  const speakingTime = Math.max(1, totalDuration - totalPauseTime);
  const wordDuration = speakingTime / tokens.length;

  const sortedPauses = [...pauses].sort((a, b) => a.start - b.start);
  let pauseIdx = 0;
  let cursor = 0;
  const words: TranscriptWord[] = [];

  for (let i = 0; i < tokens.length; i++) {
    while (pauseIdx < sortedPauses.length && cursor >= sortedPauses[pauseIdx].start) {
      cursor = Math.max(cursor, sortedPauses[pauseIdx].end);
      pauseIdx++;
    }
    const start = Number(cursor.toFixed(2));
    const end = Number((cursor + wordDuration * 0.88).toFixed(2));
    words.push({ word: tokens[i], start, end });
    cursor += wordDuration;
  }

  return words;
}

export function createDemoSessions(): SpeechAttempt[] {
  const pitchConfig = TALK_TYPE_CONFIGS.pitch;

  // Attempt 1: Early rough run
  const demoTranscript1 =
    "Good morning everyone, so um today I want to tell you about GreenCycle, which is like basically an app for our university campus. You know, every single semester, students throw away, um, hundreds of textbooks and chargers. And and we realised that there was no simple way to swap them. So like, what if we had an internal verified network? With GreenCycle, you basically scan your student ID, and um you can immediately list items for trade within seconds. Uh, during our two-week pilot in Morrison Hall, we had, we had over 140 students join and we actually diverted 85 items. So um, our vision is to make every dorm a zero-waste community. We need, we need your support to scale this campus-wide next term. Thank you.";

  const pauses1: PauseEvent[] = [
    { start: 18.2, end: 20.4, duration: 2.2 },
    { start: 42.0, end: 45.8, duration: 3.8 }, // Long pause
    { start: 72.1, end: 74.3, duration: 2.2 },
    { start: 98.5, end: 100.8, duration: 2.3 },
  ];

  const highlightSpans1: HighlightedSpan[] = [
    { startIdx: 26, endIdx: 28, type: 'filler', text: 'um' },
    { startIdx: 82, endIdx: 86, type: 'filler', text: 'like' },
    { startIdx: 87, endIdx: 96, type: 'filler', text: 'basically' },
    { startIdx: 125, endIdx: 133, type: 'filler', text: 'You know' },
    { startIdx: 178, endIdx: 180, type: 'filler', text: 'um' },
    { startIdx: 228, endIdx: 235, type: 'repetition', text: 'And and' },
    { startIdx: 300, endIdx: 304, type: 'filler', text: 'like' },
    { startIdx: 367, endIdx: 376, type: 'filler', text: 'basically' },
    { startIdx: 410, endIdx: 412, type: 'filler', text: 'um' },
    { startIdx: 476, endIdx: 478, type: 'filler', text: 'Uh' },
    { startIdx: 536, endIdx: 549, type: 'repetition', text: 'we had, we had' },
    { startIdx: 593, endIdx: 601, type: 'filler', text: 'actually' },
    { startIdx: 628, endIdx: 630, type: 'filler', text: 'um' },
    { startIdx: 699, endIdx: 715, type: 'repetition', text: 'We need, we need' },
  ];

  const attempt1: SpeechAttempt = {
    id: 'demo-attempt-1',
    attemptNumber: 1,
    timestamp: Date.now() - 3600000 * 2, // 2 hours ago
    talkTypeId: 'pitch',
    audioDuration: 138.0,
    transcript: demoTranscript1,
    words: buildDemoWords(demoTranscript1, pauses1, 138.0),
    wordCount: 148,
    isDemo: true,
    pauses: pauses1,
    longestPauseSeconds: 3.8,
    totalLongPauses: 4,
    fillersCount: 11,
    fillersPerMinute: 4.8,
    fillerList: [
      { word: 'um', count: 4 },
      { word: 'basically', count: 2 },
      { word: 'like', count: 2 },
      { word: 'you know', count: 1 },
      { word: 'actually', count: 1 },
      { word: 'uh', count: 1 },
    ],
    repetitionsCount: 3,
    repetitionList: ['"and and"', '"we had we had"', '"we need we need"'],
    repeatedWordStats: [
      {
        word: 'students',
        count: 3,
        percentageOfSpeech: 2.0,
        isCrutchWord: false,
        occurrences: [],
        coachingSuggestion: 'Key presentation theme. Good reinforcement.',
      },
      {
        word: 'campus',
        count: 2,
        percentageOfSpeech: 1.4,
        isCrutchWord: false,
        occurrences: [],
        coachingSuggestion: 'Natural domain word.',
      },
      {
        word: 'trade',
        count: 2,
        percentageOfSpeech: 1.4,
        isCrutchWord: false,
        occurrences: [],
        coachingSuggestion: 'Repeated 2 times across your pitch.',
      },
    ],
    vocalDynamicScore: 58,
    pitchVariationHz: 24,
    pitchSemitoneStdDev: 2.8,
    medianPitchHz: 142,
    voicedFrameCount: 2480,
    hasEnoughVoicedAudio: true,
    pitchContour: generateSyntheticPitchContour(138.0, 142, 24, pauses1),
    waveformPeaks: generateSyntheticPeaks(140, pauses1, 138.0),
    highlightSpans: highlightSpans1,
    weakestMetricIds: ['fillers', 'pauses'],
    nextRunGoal: {
      id: 'goal-fillers-5',
      metricId: 'fillers',
      label: 'Fillers under 5',
      comparator: 'lt',
      targetValue: 5,
      unit: 'fillers',
    },
    topCoachingTips: [
      {
        metricId: 'fillers',
        issue: 'Frequent filler words (4.8 / min)',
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
    overallScore: 68,
    metrics: {
      duration: {
        id: 'duration',
        name: 'Duration',
        valueDisplay: '2:18',
        rawNumericValue: 138.0,
        targetDisplay: '2:00 (1:50 – 2:10)',
        status: 'amber',
        score: 75,
        deviationPercent: 15,
        feedbackLabel: 'Slightly over target (+8s)',
        shortSummary: '2:18 vs target 2:00',
        details: 'Ran 8 seconds over your recommended 2:10 upper boundary.',
      },
      pace: {
        id: 'pace',
        name: 'Pace',
        valueDisplay: '128 wpm',
        rawNumericValue: 128,
        targetDisplay: '130 – 160 wpm',
        status: 'green',
        score: 88,
        deviationPercent: 3,
        feedbackLabel: 'Comfortable tempo',
        shortSummary: '128 words/min',
        details: 'Good baseline pace, just slightly under energetic pitch tempo.',
      },
      fillers: {
        id: 'fillers',
        name: 'Filler words',
        valueDisplay: '11 (4.8/min)',
        rawNumericValue: 11,
        targetDisplay: '< 2.0 / min',
        status: 'red',
        score: 52,
        deviationPercent: 78,
        feedbackLabel: 'High filler word density',
        shortSummary: '11 fillers detected (4.8/min)',
        details: 'Identified 11 filler words. Most frequent: "um" (4), "basically" (2), "like" (2).',
      },
      repetition: {
        id: 'repetition',
        name: 'Repeated words',
        valueDisplay: '3 words',
        rawNumericValue: 3,
        targetDisplay: '0 – 1 words',
        status: 'amber',
        score: 66,
        deviationPercent: 42,
        feedbackLabel: '3 flagged repeated words',
        shortSummary: 'Flagged: "students" (3x), "campus" (2x), "trade" (2x)',
        details: 'Flagged 3 repeated vocabulary words over 1% of speech ("students", "campus", "trade").',
      },
      pauses: {
        id: 'pauses',
        name: 'Pauses (>1s)',
        valueDisplay: '4 (max 3.8s)',
        rawNumericValue: 4,
        targetDisplay: 'Max < 2.2s',
        status: 'amber',
        score: 68,
        deviationPercent: 42,
        feedbackLabel: 'Longest pause 3.8s',
        shortSummary: '4 long pauses (max 3.8s)',
        details: 'You had a 3.8-second gap while searching for your pilot numbers.',
      },
      vocalVariation: {
        id: 'vocal_variation',
        name: 'Vocal variation',
        valueDisplay: '2.8 semitones spread',
        rawNumericValue: 2.8,
        targetDisplay: '≥ 3.5 semitones (Score 75+)',
        status: 'amber',
        score: 58,
        deviationPercent: 25.5,
        feedbackLabel: 'Moderate pitch inflection (58/100)',
        shortSummary: '2.8 semitones spread (median 142 Hz, score 58/100)',
        details: 'Measured 2.8 semitones pitch spread across 2480 voiced frames (median pitch 142 Hz). Elevate pitch on key numbers.',
      },
    },
  };

  // Attempt 2: Improved current run
  const demoTranscript2 =
    "Good morning everyone. Today I am excited to introduce GreenCycle, an app built specifically for our university campus. Every single semester, students discard hundreds of usable textbooks, chargers, and dorm essentials. We realized there was no quick way to swap them. So what if our campus had an internal, verified student network? With GreenCycle, you simply scan your student ID, and you can instantly list items for trade or donation in seconds. In our recent pilot across Morrison Hall, over 140 students joined and diverted 85 items from landfill. Our vision is simple: every dorm becoming a zero-waste hub. With your support today, we can launch campus-wide next term. Thank you.";

  const pauses2: PauseEvent[] = [
    { start: 16.4, end: 18.2, duration: 1.8 },
    { start: 45.0, end: 46.9, duration: 1.9 },
    { start: 82.5, end: 84.1, duration: 1.6 },
  ];

  const highlightSpans2: HighlightedSpan[] = [
    // Much fewer fillers!
    { startIdx: 28, endIdx: 35, type: 'filler', text: 'excited', suggestion: 'Normal speech' }, // placeholder
  ];

  const attempt2: SpeechAttempt = {
    id: 'demo-attempt-2',
    attemptNumber: 2,
    timestamp: Date.now() - 900000, // 15 mins ago
    talkTypeId: 'pitch',
    audioDuration: 122.4, // close to 120s!
    transcript: demoTranscript2,
    words: buildDemoWords(demoTranscript2, pauses2, 122.4),
    wordCount: 142,
    isDemo: true,
    pauses: pauses2,
    longestPauseSeconds: 1.9, // under 2.2s!
    totalLongPauses: 3,
    fillersCount: 2,
    fillersPerMinute: 1.0,
    fillerList: [
      { word: 'simply', count: 1 },
      { word: 'so', count: 1 },
    ],
    repetitionsCount: 0,
    repetitionList: [],
    repeatedWordStats: [
      {
        word: 'students',
        count: 2,
        percentageOfSpeech: 1.4,
        isCrutchWord: false,
        occurrences: [{ startIdx: 122, endIdx: 130 }, { startIdx: 384, endIdx: 392 }],
        coachingSuggestion: 'Clear subject focus on student audience.',
      },
      {
        word: 'campus',
        count: 2,
        percentageOfSpeech: 1.4,
        isCrutchWord: false,
        occurrences: [{ startIdx: 82, endIdx: 88 }, { startIdx: 260, endIdx: 266 }],
        coachingSuggestion: 'Core setting. Good balanced usage.',
      },
      {
        word: 'items',
        count: 2,
        percentageOfSpeech: 1.4,
        isCrutchWord: false,
        occurrences: [{ startIdx: 341, endIdx: 346 }, { startIdx: 414, endIdx: 419 }],
        coachingSuggestion: 'Clear concrete noun.',
      },
      {
        word: 'dorm',
        count: 2,
        percentageOfSpeech: 1.4,
        isCrutchWord: false,
        occurrences: [{ startIdx: 184, endIdx: 188 }, { startIdx: 470, endIdx: 474 }],
        coachingSuggestion: 'Target community theme.',
      },
    ],
    vocalDynamicScore: 85,
    pitchVariationHz: 42,
    pitchSemitoneStdDev: 3.9,
    medianPitchHz: 148,
    voicedFrameCount: 2290,
    hasEnoughVoicedAudio: true,
    pitchContour: generateSyntheticPitchContour(122.4, 148, 42, pauses2),
    waveformPeaks: generateSyntheticPeaks(140, pauses2, 122.4),
    highlightSpans: [
      { startIdx: 247, endIdx: 249, type: 'filler', text: 'So' },
    ],
    weakestMetricIds: ['vocal_variation', 'duration'],
    targetGoalForThisRun: {
      id: 'goal-fillers-5',
      metricId: 'fillers',
      label: 'Fillers under 5',
      comparator: 'lt',
      targetValue: 5,
      unit: 'fillers',
    },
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
        rawNumericValue: 122.4,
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
        valueDisplay: '2 (1.0/min)',
        rawNumericValue: 2,
        targetDisplay: '< 2.0 / min',
        status: 'green',
        score: 94,
        deviationPercent: 0,
        feedbackLabel: 'Fillers down 82%',
        shortSummary: 'Only 2 fillers detected (1.0/min)',
        details: 'Outstanding improvement! Only 2 minor fillers detected.',
      },
      repetition: {
        id: 'repetition',
        name: 'Repeated words',
        valueDisplay: '4 words',
        rawNumericValue: 4,
        targetDisplay: '0 – 1 words',
        status: 'amber',
        score: 64,
        deviationPercent: 38,
        feedbackLabel: '4 flagged repeated words',
        shortSummary: 'Flagged: "students" (2x), "campus" (2x), "items" (2x)',
        details: 'Flagged 4 vocabulary words making up ≥1% of speech ("students", "campus", "items", "dorm").',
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
        valueDisplay: '3.9 semitones spread',
        rawNumericValue: 3.9,
        targetDisplay: '≥ 3.5 semitones (Score 75+)',
        status: 'green',
        score: 85,
        deviationPercent: 0,
        feedbackLabel: 'Expressive pitch range (85/100)',
        shortSummary: '3.9 semitones spread (median 148 Hz, score 85/100)',
        details: 'Measured 3.9 semitones pitch spread across 2290 voiced frames (median pitch 148 Hz) with lively intonation.',
      },
    },
  };

  return [attempt1, attempt2];
}
