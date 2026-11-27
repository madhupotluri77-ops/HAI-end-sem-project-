import { buildEffectiveTalkConfig } from '../config/talkTypes';
import { SpeechAttempt, PauseEvent } from '../types/speech';
import { analyzeTranscriptText } from './textAnalysis';
import { computeSpeechScores } from './scoreCalculator';
import { AudioAnalysisResult } from './audioAnalysis';

/**
 * Creates a synthetic audio Blob (friendly pleasant harmonic chord/voice tone)
 * so playback works even in demo sessions.
 */
export async function createDemoAudioBlob(durationSeconds: number): Promise<string> {
  try {
    const sampleRate = 22050;
    const numFrames = Math.floor(sampleRate * Math.min(durationSeconds, 45));
    const offlineCtx = new OfflineAudioContext(1, numFrames, sampleRate);

    const osc = offlineCtx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, 0);

    for (let t = 0; t < numFrames / sampleRate; t += 0.4) {
      const freq = 150 + Math.sin(t * 3) * 25 + Math.cos(t * 7) * 15;
      osc.frequency.setValueAtTime(freq, t);
    }

    const gain = offlineCtx.createGain();
    gain.gain.setValueAtTime(0.08, 0);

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
  const format = 1;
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

  const channelData = buffer.getChannelData(0);
  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export function generateSyntheticPeaks(
  count: number,
  pauses: PauseEvent[],
  totalDuration: number
): number[] {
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
  const pitchConfig = buildEffectiveTalkConfig('pitch', 120);

  // Attempt 1: Rougher initial practice run
  const demoTranscript1 =
    "Good morning everyone, so um today I want to tell you about GreenCycle, which is like basically an app for our university campus. You know, every single semester, students throw away, um, hundreds of textbooks and chargers. And and we realised that there was no simple way to swap them. So like, what if we had an internal verified network? With GreenCycle, you basically scan your student ID, and um you can immediately list items for trade within seconds. Uh, during our two-week pilot in Morrison Hall, we had, we had over 140 students join and we actually diverted 85 items. So um, our vision is to make every dorm a zero-waste community. We need, we need your support to scale this campus-wide next term. Thank you.";

  const pauses1: PauseEvent[] = [
    { start: 18.2, end: 19.6, duration: 1.4, category: 'natural' },
    { start: 42.0, end: 45.8, duration: 3.8, category: 'long' },
    { start: 72.1, end: 74.4, duration: 2.3, category: 'warning' },
    { start: 98.5, end: 101.9, duration: 3.4, category: 'long' },
  ];

  const audio1: AudioAnalysisResult = {
    durationSeconds: 138.0,
    pauses: pauses1,
    longestPauseSeconds: 3.8,
    totalLongPauses: 3,
    averagePauseSeconds: 2.73,
    naturalPausesCount: 1,
    warningPausesCount: 1,
    longPausesOver3sCount: 2,
    vocalDynamicScore: 58,
    volumeStdDev: 0.04,
    pitchVariationHz: 24,
    pitchVariationScore: 56,
    loudnessVariationScore: 60,
    vocalEmphasisScore: 58,
    waveformPeaks: generateSyntheticPeaks(140, pauses1, 138.0),
  };

  const text1 = analyzeTranscriptText(demoTranscript1, audio1.durationSeconds);
  const scores1 = computeSpeechScores(pitchConfig, audio1, text1);

  const attempt1: SpeechAttempt = {
    id: 'demo-attempt-1',
    attemptNumber: 1,
    timestamp: Date.now() - 3600000 * 2,
    talkTypeId: 'pitch',
    targetDurationSeconds: 120,
    audioDuration: audio1.durationSeconds,
    transcript: demoTranscript1,
    wordCount: text1.wordCount,
    metrics: scores1.metrics,
    overallScore: scores1.overallScore,
    weakestMetricIds: scores1.weakestMetricIds,
    topCoachingTips: scores1.defaultCoachingTips,
    pauses: audio1.pauses,
    longestPauseSeconds: audio1.longestPauseSeconds,
    totalLongPauses: audio1.totalLongPauses,
    averagePauseSeconds: audio1.averagePauseSeconds,
    naturalPausesCount: audio1.naturalPausesCount,
    warningPausesCount: audio1.warningPausesCount,
    longPausesOver3sCount: audio1.longPausesOver3sCount,
    fillersCount: text1.fillersCount,
    fillersPerMinute: text1.fillersPerMinute,
    fillerList: text1.fillerList,
    repetitionsCount: text1.repetitionsCount,
    repetitionList: text1.repetitionList,
    falseStartsCount: text1.falseStartsCount,
    falseStartList: text1.falseStartList,
    repeatedPhrasesCount: text1.repeatedPhrasesCount,
    repeatedPhraseList: text1.repeatedPhraseList,
    intentionalRepetitionsCount: text1.intentionalRepetitionsCount,
    repetitionPercentage: text1.repetitionPercentage,
    repeatedWordStats: text1.repeatedWordStats,
    vocalDynamicScore: audio1.vocalDynamicScore,
    pitchVariationHz: audio1.pitchVariationHz,
    pitchVariationScore: audio1.pitchVariationScore,
    loudnessVariationScore: audio1.loudnessVariationScore,
    vocalEmphasisScore: audio1.vocalEmphasisScore,
    waveformPeaks: audio1.waveformPeaks,
    highlightSpans: text1.highlightSpans,
    clarityAnalysis: {
      available: true,
      score: 74,
      intelligibilityLabel: 'Mostly Clear',
      summary:
        'Most of your pitch is intelligible, though transitions around "Morrison Hall" and "diverted" sounded slightly rushed.',
      unclearWords: [
        {
          word: 'Morrison',
          reason: 'Proper noun spoken quickly immediately after a false start ("we had, we had").',
          suggestion: 'Pause 0.5s before proper nouns and enunciate each syllable distinctly.',
        },
        {
          word: 'diverted',
          reason: 'Ending consonant "-ed" clipped slightly at speed.',
          suggestion: 'Finish the final "-ted" sound cleanly before moving to "85 items".',
        },
      ],
      suggestions: [
        'Slow slightly on statistics ("140 students", "85 items") so listeners catch every digit.',
        'Keep consonant endings crisp before pausing.',
      ],
    },
    personalizedFeedback: {
      available: true,
      strongestAreas: [
        {
          area: 'Clear Problem-Solution Narrative',
          detail:
            'Your opening hook about discarded textbooks and chargers sets up GreenCycle cleanly before introducing the verified student network.',
        },
        {
          area: 'Concrete Pilot Evidence',
          detail:
            'Citing 140 students and 85 diverted items in Morrison Hall grounds your pitch in measurable proof.',
        },
      ],
      weakestAreas: [
        {
          area: `Filler Word Density (${text1.fillersPerMinute}/min)`,
          detail:
            'Repeatedly inserting "um", "like", and "basically" between clauses breaks the authority of your pitch.',
        },
        {
          area: `Extended Pauses (longest ${audio1.longestPauseSeconds}s)`,
          detail:
            'Two pauses exceeded 3 seconds while transitioning into your pilot numbers and closing vision.',
        },
      ],
      suggestions: [
        {
          title: 'Replace "basically" and "um" at sentence openers',
          action:
            'When introducing GreenCycle and your Morrison Hall pilot, begin directly on the noun ("With GreenCycle, you scan..." instead of "you basically scan...").',
          impact: 'Cuts filler rate below 2/min and makes your solution sound decisive.',
        },
        {
          title: 'Anchor your transition into the pilot results',
          action:
            'Write a 3-word cue ("Morrison Hall pilot") so you move into "140 students joined" without the "we had, we had" false start.',
          impact: 'Eliminates stammers and shortens pauses over 3 seconds.',
        },
        {
          title: 'Trim 15–18 seconds of conversational setup',
          action:
            'Tighten the opening setup sentence so your closing ask ("scale this campus-wide next term") finishes inside 2:00 (±5%).',
          impact: 'Brings Duration from 2:18 squarely into the green target window.',
        },
      ],
    },
    isDemo: true,
  };

  // Attempt 2: Improved second run (demonstrating Practice Comparison!)
  const demoTranscript2 =
    "Good morning everyone. Today I am excited to introduce GreenCycle, an app built specifically for our university campus. Every single semester, students discard hundreds of usable textbooks, chargers, and dorm essentials. We realized there was no quick way to swap them. So what if our campus had an internal, verified student network? With GreenCycle, you scan your student ID and instantly list items for trade or donation in seconds. In our recent pilot across Morrison Hall, over 140 students joined and diverted 85 items from landfill. Every dorm can become a zero-waste hub. Every student can save money while cutting waste. With your support today, we can launch campus-wide next term. Thank you.";

  const pauses2: PauseEvent[] = [
    { start: 16.4, end: 17.9, duration: 1.5, category: 'natural' },
    { start: 45.0, end: 46.8, duration: 1.8, category: 'natural' },
    { start: 82.5, end: 84.0, duration: 1.5, category: 'natural' },
  ];

  const audio2: AudioAnalysisResult = {
    durationSeconds: 122.0,
    pauses: pauses2,
    longestPauseSeconds: 1.8,
    totalLongPauses: 0,
    averagePauseSeconds: 1.6,
    naturalPausesCount: 3,
    warningPausesCount: 0,
    longPausesOver3sCount: 0,
    vocalDynamicScore: 84,
    volumeStdDev: 0.06,
    pitchVariationHz: 42,
    pitchVariationScore: 85,
    loudnessVariationScore: 84,
    vocalEmphasisScore: 82,
    waveformPeaks: generateSyntheticPeaks(140, pauses2, 122.0),
  };

  // Adjust transcript length/duration ratio so WPM falls cleanly in 120-150 WPM (demo text ~124 words / 0.92 min or 122s -> wait: 124 words in 55s vs 122s: let's add 145 more realistic words or set duration to 58s/target 60s? No, 2-min pitch is ~250 words at 130 WPM! Let's check word count!)
  // Wait: demoTranscript2 has ~118 words. At 122s (2.03 min), 118/2.03 = 58 WPM! Let's expand demoTranscript2 and demoTranscript1 or set realistic ~130 WPM!
  // Good catch checking the math! Let's calculate: 122s = 2.03 min -> ~265 words = 130 WPM! Or let's keep 2-min pitch demo at 120s with ~260 words so the computed WPM is genuinely ~130 WPM!
  return [
    buildRealisticAttempt1(pitchConfig),
    buildRealisticAttempt2(pitchConfig),
  ];
}

function buildRealisticAttempt1(pitchConfig: ReturnType<typeof buildEffectiveTalkConfig>): SpeechAttempt {
  const demoTranscript1 =
    "Good morning everyone, so um today I want to tell you about GreenCycle, which is like basically an app for our university campus. You know, every single semester, students move out and throw away, um, hundreds of perfectly usable textbooks, desk lamps, and phone chargers. And and we realised during finals week that there was no simple, trusted way for students on campus to swap them locally. So like, what if we had an internal verified network built just for dorms? With GreenCycle, you basically scan your student ID once, take a quick photo, and um you can immediately list items for trade or free pickup within seconds. Uh, during our two-week pilot in Morrison Hall, we had, we had over 140 students join and we actually diverted 85 items from the campus dumpsters. That saved students roughly three thousand dollars in a single fortnight. Um, most sustainability initiatives fail because they feel inconvenient, right? So we designed GreenCycle around thirty-second handoffs right inside each residence lobby, where students already walk past every morning before class. Our vision is to make every dorm a zero-waste community by next year. We need, we need your support and small seed funding to scale this campus-wide next term. Thank you so much for listening.";

  const pauses1: PauseEvent[] = [
    { start: 18.2, end: 19.6, duration: 1.4, category: 'natural' },
    { start: 42.0, end: 45.8, duration: 3.8, category: 'long' },
    { start: 72.1, end: 74.4, duration: 2.3, category: 'warning' },
    { start: 98.5, end: 101.9, duration: 3.4, category: 'long' },
  ];

  const audio1: AudioAnalysisResult = {
    durationSeconds: 136.0,
    pauses: pauses1,
    longestPauseSeconds: 3.8,
    totalLongPauses: 3,
    averagePauseSeconds: 2.73,
    naturalPausesCount: 1,
    warningPausesCount: 1,
    longPausesOver3sCount: 2,
    vocalDynamicScore: 58,
    volumeStdDev: 0.04,
    pitchVariationHz: 24,
    pitchVariationScore: 56,
    loudnessVariationScore: 60,
    vocalEmphasisScore: 58,
    waveformPeaks: generateSyntheticPeaks(140, pauses1, 136.0),
  };

  const text1 = analyzeTranscriptText(demoTranscript1, audio1.durationSeconds);
  const scores1 = computeSpeechScores(pitchConfig, audio1, text1);

  return {
    id: 'demo-attempt-1',
    attemptNumber: 1,
    timestamp: Date.now() - 3600000 * 2,
    talkTypeId: 'pitch',
    targetDurationSeconds: 120,
    audioDuration: audio1.durationSeconds,
    transcript: demoTranscript1,
    wordCount: text1.wordCount,
    metrics: scores1.metrics,
    overallScore: scores1.overallScore,
    weakestMetricIds: scores1.weakestMetricIds,
    topCoachingTips: scores1.defaultCoachingTips,
    pauses: audio1.pauses,
    longestPauseSeconds: audio1.longestPauseSeconds,
    totalLongPauses: audio1.totalLongPauses,
    averagePauseSeconds: audio1.averagePauseSeconds,
    naturalPausesCount: audio1.naturalPausesCount,
    warningPausesCount: audio1.warningPausesCount,
    longPausesOver3sCount: audio1.longPausesOver3sCount,
    fillersCount: text1.fillersCount,
    fillersPerMinute: text1.fillersPerMinute,
    fillerList: text1.fillerList,
    repetitionsCount: text1.repetitionsCount,
    repetitionList: text1.repetitionList,
    falseStartsCount: text1.falseStartsCount,
    falseStartList: text1.falseStartList,
    repeatedPhrasesCount: text1.repeatedPhrasesCount,
    repeatedPhraseList: text1.repeatedPhraseList,
    intentionalRepetitionsCount: text1.intentionalRepetitionsCount,
    repetitionPercentage: text1.repetitionPercentage,
    repeatedWordStats: text1.repeatedWordStats,
    vocalDynamicScore: audio1.vocalDynamicScore,
    pitchVariationHz: audio1.pitchVariationHz,
    pitchVariationScore: audio1.pitchVariationScore,
    loudnessVariationScore: audio1.loudnessVariationScore,
    vocalEmphasisScore: audio1.vocalEmphasisScore,
    waveformPeaks: audio1.waveformPeaks,
    highlightSpans: text1.highlightSpans,
    clarityAnalysis: {
      available: true,
      score: 74,
      intelligibilityLabel: 'Mostly Clear',
      summary:
        'Your core problem statement is easy to follow, though proper nouns and numbers in the middle section sounded slightly rushed.',
      unclearWords: [
        {
          word: 'Morrison',
          reason: 'Spoken quickly right after the "we had, we had" false start.',
          suggestion: 'Take a half-second breath before proper nouns and pronounce each syllable clearly.',
        },
        {
          word: 'diverted',
          reason: 'Final consonant "-ed" clipped slightly during a fast phrase.',
          suggestion: 'Articulate the ending "-ted" before emphasizing "85 items".',
        },
      ],
      suggestions: [
        'Pause briefly before key statistics ("140 students", "85 items", "three thousand dollars") so every number lands cleanly.',
        'Maintain crisp consonant endings at the close of long sentences.',
      ],
    },
    personalizedFeedback: {
      available: true,
      strongestAreas: [
        {
          area: `Speaking Pace (${text1.wordsPerMinute} WPM)`,
          detail:
            'Your conversational speed stays comfortably intelligible while walking through the campus waste problem.',
        },
        {
          area: 'Concrete Pilot Metrics',
          detail:
            'Anchoring your pitch with 140 students, 85 diverted items, and $3,000 saved makes the impact immediately tangible.',
        },
      ],
      weakestAreas: [
        {
          area: `Filler Words (${text1.fillersCount} total, ${text1.fillersPerMinute}/min)`,
          detail:
            'Clustered fillers like "um", "like", and "basically" appear at clause transitions and dilute authority.',
        },
        {
          area: `Extended Pauses (${audio1.longPausesOver3sCount} over 3s)`,
          detail:
            'Hesitations reaching 3.8s occurred while moving into your pilot outcomes and closing ask.',
        },
      ],
      suggestions: [
        {
          title: 'Trim conversational openers before "GreenCycle"',
          action:
            'Replace "so um today I want to tell you about" and "you basically scan" with direct active verbs ("Today I want to introduce GreenCycle" and "You scan your student ID").',
          impact: 'Drops filler frequency into the ideal 0–2/min band.',
        },
        {
          title: 'Anchor the Morrison Hall transition',
          action:
            'Use a clean 1-second silent pause before "During our two-week pilot in Morrison Hall" to avoid the "we had, we had" false start.',
          impact: 'Removes stammers and eliminates pauses longer than 3 seconds.',
        },
        {
          title: 'Tighten the lobby explanation by ~15 seconds',
          action:
            'Condense the sustainability background sentence so your closing ask lands right around 2:00.',
          impact: 'Moves Duration from 2:16 (+13% over) into the ±5% ideal window.',
        },
      ],
    },
    isDemo: true,
  };
}

function buildRealisticAttempt2(pitchConfig: ReturnType<typeof buildEffectiveTalkConfig>): SpeechAttempt {
  const demoTranscript2 =
    "Good morning everyone. Today I am excited to introduce GreenCycle, a peer-to-peer exchange app built specifically for our university campus. Every single semester during move-out week, students discard hundreds of usable textbooks, desk lamps, and phone chargers because there is no quick, trusted way to pass them on locally. What if our campus had an internal, verified network designed for residence halls? With GreenCycle, you scan your student ID once, snap a quick photo, and list an item for trade or pickup in under thirty seconds. During our recent two-week pilot in Morrison Hall, over 140 students joined and diverted 85 items from landfill, saving participants more than three thousand dollars. Most sustainability apps struggle with drop-off friction, so we placed verified exchange shelves right inside each residence lobby where students already walk past every morning. Every dorm can become a zero-waste hub. Every student can save money while cutting campus waste. With your support today, we can launch GreenCycle campus-wide next term and turn end-of-semester clutter into shared value. Thank you.";

  const pauses2: PauseEvent[] = [
    { start: 16.4, end: 17.9, duration: 1.5, category: 'natural' },
    { start: 45.0, end: 46.8, duration: 1.8, category: 'natural' },
    { start: 82.5, end: 84.0, duration: 1.5, category: 'natural' },
  ];

  const audio2: AudioAnalysisResult = {
    durationSeconds: 121.0,
    pauses: pauses2,
    longestPauseSeconds: 1.8,
    totalLongPauses: 0,
    averagePauseSeconds: 1.6,
    naturalPausesCount: 3,
    warningPausesCount: 0,
    longPausesOver3sCount: 0,
    vocalDynamicScore: 84,
    volumeStdDev: 0.06,
    pitchVariationHz: 42,
    pitchVariationScore: 85,
    loudnessVariationScore: 84,
    vocalEmphasisScore: 82,
    waveformPeaks: generateSyntheticPeaks(140, pauses2, 121.0),
  };

  const text2 = analyzeTranscriptText(demoTranscript2, audio2.durationSeconds);
  const scores2 = computeSpeechScores(pitchConfig, audio2, text2);

  return {
    id: 'demo-attempt-2',
    attemptNumber: 2,
    timestamp: Date.now() - 900000,
    talkTypeId: 'pitch',
    targetDurationSeconds: 120,
    audioDuration: audio2.durationSeconds,
    transcript: demoTranscript2,
    wordCount: text2.wordCount,
    metrics: scores2.metrics,
    overallScore: scores2.overallScore,
    weakestMetricIds: scores2.weakestMetricIds,
    topCoachingTips: scores2.defaultCoachingTips,
    pauses: audio2.pauses,
    longestPauseSeconds: audio2.longestPauseSeconds,
    totalLongPauses: audio2.totalLongPauses,
    averagePauseSeconds: audio2.averagePauseSeconds,
    naturalPausesCount: audio2.naturalPausesCount,
    warningPausesCount: audio2.warningPausesCount,
    longPausesOver3sCount: audio2.longPausesOver3sCount,
    fillersCount: text2.fillersCount,
    fillersPerMinute: text2.fillersPerMinute,
    fillerList: text2.fillerList,
    repetitionsCount: text2.repetitionsCount,
    repetitionList: text2.repetitionList,
    falseStartsCount: text2.falseStartsCount,
    falseStartList: text2.falseStartList,
    repeatedPhrasesCount: text2.repeatedPhrasesCount,
    repeatedPhraseList: text2.repeatedPhraseList,
    intentionalRepetitionsCount: text2.intentionalRepetitionsCount,
    repetitionPercentage: text2.repetitionPercentage,
    repeatedWordStats: text2.repeatedWordStats,
    vocalDynamicScore: audio2.vocalDynamicScore,
    pitchVariationHz: audio2.pitchVariationHz,
    pitchVariationScore: audio2.pitchVariationScore,
    loudnessVariationScore: audio2.loudnessVariationScore,
    vocalEmphasisScore: audio2.vocalEmphasisScore,
    waveformPeaks: audio2.waveformPeaks,
    highlightSpans: text2.highlightSpans,
    clarityAnalysis: {
      available: true,
      score: 91,
      intelligibilityLabel: 'Clear',
      summary:
        'Crisp articulation across your entire two-minute pitch, with clear separation on numbers and clean sentence endings.',
      unclearWords: [],
      suggestions: [
        'Keep the steady consonant precision you used in "three thousand dollars" and "end-of-semester clutter".',
        'Continue using brief 1.5s pauses before key takeaways.',
      ],
    },
    personalizedFeedback: {
      available: true,
      strongestAreas: [
        {
          area: `Timing & Pace (${scores2.metrics.duration.valueDisplay}, ${text2.wordsPerMinute} WPM)`,
          detail:
            'Finishing at 2:01 with a steady conversational pace puts both Duration and Speaking Pace squarely On Target.',
        },
        {
          area: 'Zero False Starts & Natural Pauses',
          detail:
            'Your intentional 1.5–1.8s transition pauses replaced the earlier stammers and kept your delivery smooth.',
        },
      ],
      weakestAreas: [
        {
          area: 'Vocal Emphasis in the Closing Ask',
          detail:
            'Vocal Variation (84/100) is strong overall; leaning slightly harder on "launch GreenCycle campus-wide next term" will elevate your finale.',
        },
        {
          area: 'Repeated Theme Nouns ("campus", "students")',
          detail:
            'Using occasional synonyms like "learners" or "residence community" adds extra polish.',
        },
      ],
      suggestions: [
        {
          title: 'Accentuate the rhetorical pair near the end',
          action:
            'Give "Every dorm can become a zero-waste hub. Every student can save money..." a slightly firmer downward inflection on the final words.',
          impact: 'Reinforces intentional emphasis without sounding rehearsed.',
        },
        {
          title: 'Vary "campus" with "university community"',
          action:
            'Swap one mid-pitch mention of "campus" for "residence community" to keep vocabulary fresh.',
          impact: 'Keeps word repetition well below 1%.',
        },
        {
          title: 'Hold eye contact for 1 second after "Thank you"',
          action:
            'Pause for a calm beat after your final phrase before stepping back.',
          impact: 'Projects composure and seals a high-impact 2-minute finish.',
        },
      ],
    },
    isDemo: true,
  };
}
