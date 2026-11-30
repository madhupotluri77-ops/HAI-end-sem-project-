import { PauseEvent, PitchPoint } from '../types/speech';

export interface MonoAudioAnalysisOutput {
  durationSeconds: number;
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number;
  vocalDynamicScore: number; // 0 - 100 mapped from semitone std dev
  volumeStdDev: number;
  pitchVariationHz: number;
  pitchSemitoneStdDev: number; // standard deviation in semitones relative to median pitch
  medianPitchHz: number;
  voicedFrameCount: number;
  hasEnoughVoicedAudio: boolean;
  pitchContour: PitchPoint[];
  waveformPeaks: number[];
}

const MIN_VOICED_FRAMES = 50;
const MIN_PITCH_HZ = 70;
const MAX_PITCH_HZ = 400;
const MIN_CORRELATION = 0.5;
const SEMITONE_SCORE_MIN = 0.5;
const SEMITONE_SCORE_MAX = 4.5;

/**
 * Maps semitone standard deviation to 0-100:
 * 0 at <= 0.5 semitones, 100 at >= 4.5 semitones, linear in between.
 */
export function mapSemitoneStdDevToScore(semitoneStdDev: number): number {
  if (!Number.isFinite(semitoneStdDev) || semitoneStdDev <= SEMITONE_SCORE_MIN) {
    return 0;
  }
  if (semitoneStdDev >= SEMITONE_SCORE_MAX) {
    return 100;
  }
  const normalized =
    (semitoneStdDev - SEMITONE_SCORE_MIN) / (SEMITONE_SCORE_MAX - SEMITONE_SCORE_MIN);
  return Math.max(0, Math.min(100, Math.round(normalized * 100)));
}

function estimateFramePitchHz(
  samples: Float32Array,
  offset: number,
  frameSize: number,
  sampleRate: number,
  silenceThreshold: number,
  centeredBuffer: Float32Array,
  cumSqBuffer: Float64Array,
  corrBuffer: Float32Array
): number | null {
  let mean = 0;
  let sumSqRaw = 0;
  for (let k = 0; k < frameSize; k++) {
    const val = samples[offset + k];
    mean += val;
    sumSqRaw += val * val;
  }
  mean /= frameSize;

  const rms = Math.sqrt(sumSqRaw / frameSize);
  if (rms < silenceThreshold) {
    return null;
  }

  // Zero-mean the frame and build prefix sum of squares for fast normalized autocorrelation
  cumSqBuffer[0] = 0;
  for (let k = 0; k < frameSize; k++) {
    const c = samples[offset + k] - mean;
    centeredBuffer[k] = c;
    cumSqBuffer[k + 1] = cumSqBuffer[k] + c * c;
  }

  if (cumSqBuffer[frameSize] <= 1e-10) {
    return null;
  }

  const minLag = Math.max(1, Math.floor(sampleRate / MAX_PITCH_HZ));
  const maxLag = Math.min(
    Math.floor(frameSize * 0.75),
    Math.ceil(sampleRate / MIN_PITCH_HZ)
  );

  if (maxLag <= minLag) {
    return null;
  }

  let globalMaxCorr = -1;
  let globalBestLag = -1;

  for (let lag = minLag; lag <= maxLag; lag++) {
    const overlap = frameSize - lag;
    let dot = 0;
    for (let k = 0; k < overlap; k++) {
      dot += centeredBuffer[k] * centeredBuffer[k + lag];
    }
    const energyA = cumSqBuffer[overlap];
    const energyB = cumSqBuffer[frameSize] - cumSqBuffer[lag];
    const denom = Math.sqrt(energyA * energyB);
    const r = denom > 1e-12 ? dot / denom : 0;
    corrBuffer[lag] = r;

    if (r > globalMaxCorr) {
      globalMaxCorr = r;
      globalBestLag = lag;
    }
  }

  // Discard unvoiced frames with weak autocorrelation
  if (globalBestLag <= 0 || globalMaxCorr < MIN_CORRELATION) {
    return null;
  }

  // Prefer the first strong peak (octave-halving guard)
  let bestLag = globalBestLag;
  const peakThreshold = Math.max(MIN_CORRELATION, globalMaxCorr * 0.9);
  for (let lag = minLag + 1; lag < globalBestLag; lag++) {
    const curr = corrBuffer[lag];
    if (
      curr >= peakThreshold &&
      curr >= corrBuffer[lag - 1] &&
      curr >= corrBuffer[lag + 1]
    ) {
      bestLag = lag;
      break;
    }
  }

  // Parabolic interpolation for sub-sample frequency precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const yPrev = corrBuffer[bestLag - 1];
    const yCurr = corrBuffer[bestLag];
    const yNext = corrBuffer[bestLag + 1];
    const denom = yPrev - 2 * yCurr + yNext;
    if (Math.abs(denom) > 1e-9) {
      const shift = (0.5 * (yPrev - yNext)) / denom;
      if (Math.abs(shift) <= 0.5) {
        refinedLag = bestLag + shift;
      }
    }
  }

  const freq = sampleRate / refinedLag;
  if (!Number.isFinite(freq) || freq < MIN_PITCH_HZ || freq > MAX_PITCH_HZ) {
    return null;
  }

  return freq;
}

function computeWaveformAndPauses(
  samples: Float32Array,
  sampleRate: number,
  durationSeconds: number
) {
  const pauseFrameSize = Math.max(1, Math.floor(sampleRate * 0.05)); // 50ms
  const totalPauseFrames = Math.floor(samples.length / pauseFrameSize);
  const rmsValues = new Float32Array(totalPauseFrames);

  let sumRms = 0;
  let maxRms = 0;

  for (let i = 0; i < totalPauseFrames; i++) {
    let sumSquares = 0;
    const start = i * pauseFrameSize;
    const end = start + pauseFrameSize;
    for (let j = start; j < end; j++) {
      const val = samples[j];
      sumSquares += val * val;
    }
    const rms = Math.sqrt(sumSquares / pauseFrameSize);
    rmsValues[i] = rms;
    sumRms += rms;
    if (rms > maxRms) maxRms = rms;
  }

  const avgRms = sumRms / (totalPauseFrames || 1);
  const silenceThreshold = Math.max(0.012, avgRms * 0.18);

  const minSilenceFrames = Math.ceil(1.0 / 0.05);
  const pauses: PauseEvent[] = [];
  let inSilence = false;
  let silenceStartFrame = 0;

  for (let i = 0; i < totalPauseFrames; i++) {
    const isSilent = rmsValues[i] < silenceThreshold;

    if (isSilent && !inSilence) {
      inSilence = true;
      silenceStartFrame = i;
    } else if (!isSilent && inSilence) {
      inSilence = false;
      const silenceFrames = i - silenceStartFrame;
      if (silenceFrames >= minSilenceFrames) {
        const startSec = Number((silenceStartFrame * 0.05).toFixed(2));
        const endSec = Number((i * 0.05).toFixed(2));
        pauses.push({
          start: startSec,
          end: endSec,
          duration: Number((endSec - startSec).toFixed(2)),
        });
      }
    }
  }

  if (inSilence) {
    const silenceFrames = totalPauseFrames - silenceStartFrame;
    if (silenceFrames >= minSilenceFrames) {
      const startSec = Number((silenceStartFrame * 0.05).toFixed(2));
      const endSec = Number((totalPauseFrames * 0.05).toFixed(2));
      pauses.push({
        start: startSec,
        end: endSec,
        duration: Number((endSec - startSec).toFixed(2)),
      });
    }
  }

  const longestPauseSeconds = pauses.reduce((max, p) => Math.max(max, p.duration), 0);
  const totalLongPauses = pauses.length;

  let volumeStdDev = 0;
  let speechSum = 0;
  let speechCount = 0;
  for (let i = 0; i < totalPauseFrames; i++) {
    if (rmsValues[i] >= silenceThreshold) {
      speechSum += rmsValues[i];
      speechCount++;
    }
  }
  if (speechCount > 5) {
    const speechAvg = speechSum / speechCount;
    let varSum = 0;
    for (let i = 0; i < totalPauseFrames; i++) {
      if (rmsValues[i] >= silenceThreshold) {
        const diff = rmsValues[i] - speechAvg;
        varSum += diff * diff;
      }
    }
    volumeStdDev = Math.sqrt(varSum / speechCount);
  }

  // Generate 140 waveform peaks for visualizer
  const targetPeakCount = 140;
  const waveformPeaks: number[] = [];
  const peakChunkSize = Math.max(1, Math.floor(samples.length / targetPeakCount));

  for (let i = 0; i < targetPeakCount; i++) {
    let maxVal = 0;
    const start = i * peakChunkSize;
    const end = Math.min(samples.length, start + peakChunkSize);
    for (let j = start; j < end; j += 4) {
      const absVal = Math.abs(samples[j]);
      if (absVal > maxVal) maxVal = absVal;
    }
    const normalized = Math.min(
      1.0,
      Math.max(0.08, maxRms > 0 ? maxVal / (maxRms * 1.4) : 0.1)
    );
    waveformPeaks.push(Number(normalized.toFixed(3)));
  }

  return {
    durationSeconds: Number(durationSeconds.toFixed(1)),
    pauses,
    longestPauseSeconds,
    totalLongPauses,
    silenceThreshold,
    volumeStdDev,
    waveformPeaks,
  };
}

function downsamplePitchContour(
  voicedFrames: PitchPoint[],
  maxPoints = 120
): PitchPoint[] {
  if (voicedFrames.length === 0) return [];
  if (voicedFrames.length <= maxPoints) {
    return voicedFrames.map((p) => ({
      time: Number(p.time.toFixed(2)),
      hz: Math.round(p.hz),
    }));
  }

  const bucketSize = voicedFrames.length / maxPoints;
  const result: PitchPoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const start = Math.floor(i * bucketSize);
    const end = Math.min(voicedFrames.length, Math.floor((i + 1) * bucketSize));
    if (end <= start) continue;

    let timeSum = 0;
    let hzSum = 0;
    for (let j = start; j < end; j++) {
      timeSum += voicedFrames[j].time;
      hzSum += voicedFrames[j].hz;
    }
    const count = end - start;
    result.push({
      time: Number((timeSum / count).toFixed(2)),
      hz: Math.round(hzSum / count),
    });
  }
  return result;
}

function finalizePitchStats(voicedFrames: PitchPoint[]) {
  const voicedFrameCount = voicedFrames.length;
  const hasEnoughVoicedAudio = voicedFrameCount >= MIN_VOICED_FRAMES;

  if (!hasEnoughVoicedAudio) {
    return {
      voicedFrameCount,
      hasEnoughVoicedAudio: false,
      medianPitchHz: 0,
      pitchVariationHz: 0,
      pitchSemitoneStdDev: 0,
      vocalDynamicScore: 0,
      pitchContour: [] as PitchPoint[],
    };
  }

  const voicedPitchesHz = voicedFrames.map((f) => f.hz);
  const sorted = [...voicedPitchesHz].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianPitchHz =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  const semitones = new Float64Array(voicedPitchesHz.length);
  let semitoneSum = 0;
  let hzSum = 0;

  for (let i = 0; i < voicedPitchesHz.length; i++) {
    const f = voicedPitchesHz[i];
    const st = 12 * Math.log2(f / medianPitchHz);
    semitones[i] = st;
    semitoneSum += st;
    hzSum += f;
  }

  const semitoneMean = semitoneSum / semitones.length;
  const hzMean = hzSum / voicedPitchesHz.length;

  let semitoneVar = 0;
  let hzVar = 0;
  for (let i = 0; i < voicedPitchesHz.length; i++) {
    const sDiff = semitones[i] - semitoneMean;
    semitoneVar += sDiff * sDiff;
    const hDiff = voicedPitchesHz[i] - hzMean;
    hzVar += hDiff * hDiff;
  }

  const rawSemitoneStdDev = Math.sqrt(semitoneVar / semitones.length);
  const pitchSemitoneStdDev = Number(rawSemitoneStdDev.toFixed(1));
  const pitchVariationHz = Math.round(Math.sqrt(hzVar / voicedPitchesHz.length));
  const vocalDynamicScore = mapSemitoneStdDevToScore(rawSemitoneStdDev);
  const pitchContour = downsamplePitchContour(voicedFrames, 120);

  return {
    voicedFrameCount,
    hasEnoughVoicedAudio: true,
    medianPitchHz: Math.round(medianPitchHz),
    pitchVariationHz,
    pitchSemitoneStdDev,
    vocalDynamicScore,
    pitchContour,
  };
}

/**
 * Synchronous full mono sample analysis (intended to run inside the Web Worker).
 */
export function analyzeMonoSamples(
  samples: Float32Array,
  sampleRate: number,
  durationSeconds: number
): MonoAudioAnalysisOutput {
  const base = computeWaveformAndPauses(samples, sampleRate, durationSeconds);

  const frameSize = Math.max(1, Math.round(sampleRate * 0.04)); // 40 ms
  const hopSize = Math.max(1, Math.round(sampleRate * 0.02)); // 20 ms
  const maxLag = Math.min(
    Math.floor(frameSize * 0.75),
    Math.ceil(sampleRate / MIN_PITCH_HZ)
  );

  const centeredBuffer = new Float32Array(frameSize);
  const cumSqBuffer = new Float64Array(frameSize + 1);
  const corrBuffer = new Float32Array(maxLag + 2);
  const voicedFrames: PitchPoint[] = [];

  for (let offset = 0; offset + frameSize <= samples.length; offset += hopSize) {
    const freq = estimateFramePitchHz(
      samples,
      offset,
      frameSize,
      sampleRate,
      base.silenceThreshold,
      centeredBuffer,
      cumSqBuffer,
      corrBuffer
    );
    if (freq !== null) {
      voicedFrames.push({
        time: (offset + frameSize * 0.5) / sampleRate,
        hz: freq,
      });
    }
  }

  const pitchStats = finalizePitchStats(voicedFrames);

  return {
    durationSeconds: base.durationSeconds,
    pauses: base.pauses,
    longestPauseSeconds: base.longestPauseSeconds,
    totalLongPauses: base.totalLongPauses,
    volumeStdDev: base.volumeStdDev,
    waveformPeaks: base.waveformPeaks,
    ...pitchStats,
  };
}

/**
 * Chunked async fallback that yields to the event loop every ~120 frames
 * so the UI never freezes if Web Workers are unavailable.
 */
export async function analyzeMonoSamplesChunked(
  samples: Float32Array,
  sampleRate: number,
  durationSeconds: number
): Promise<MonoAudioAnalysisOutput> {
  const base = computeWaveformAndPauses(samples, sampleRate, durationSeconds);

  const frameSize = Math.max(1, Math.round(sampleRate * 0.04)); // 40 ms
  const hopSize = Math.max(1, Math.round(sampleRate * 0.02)); // 20 ms
  const maxLag = Math.min(
    Math.floor(frameSize * 0.75),
    Math.ceil(sampleRate / MIN_PITCH_HZ)
  );

  const centeredBuffer = new Float32Array(frameSize);
  const cumSqBuffer = new Float64Array(frameSize + 1);
  const corrBuffer = new Float32Array(maxLag + 2);
  const voicedFrames: PitchPoint[] = [];

  const FRAMES_PER_CHUNK = 120;
  let processedInChunk = 0;

  for (let offset = 0; offset + frameSize <= samples.length; offset += hopSize) {
    const freq = estimateFramePitchHz(
      samples,
      offset,
      frameSize,
      sampleRate,
      base.silenceThreshold,
      centeredBuffer,
      cumSqBuffer,
      corrBuffer
    );
    if (freq !== null) {
      voicedFrames.push({
        time: (offset + frameSize * 0.5) / sampleRate,
        hz: freq,
      });
    }

    processedInChunk++;
    if (processedInChunk >= FRAMES_PER_CHUNK) {
      processedInChunk = 0;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  const pitchStats = finalizePitchStats(voicedFrames);

  return {
    durationSeconds: base.durationSeconds,
    pauses: base.pauses,
    longestPauseSeconds: base.longestPauseSeconds,
    totalLongPauses: base.totalLongPauses,
    volumeStdDev: base.volumeStdDev,
    waveformPeaks: base.waveformPeaks,
    ...pitchStats,
  };
}
