import { PauseEvent } from '../types/speech';

export interface AudioAnalysisResult {
  durationSeconds: number;
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number; // pauses > 2.0s
  averagePauseSeconds: number;
  naturalPausesCount: number; // 0.5 - 2.0s
  warningPausesCount: number; // 2.0 - 3.0s
  longPausesOver3sCount: number; // > 3.0s
  vocalDynamicScore: number; // 0 - 100
  volumeStdDev: number;
  pitchVariationHz: number;
  pitchVariationScore: number;
  loudnessVariationScore: number;
  vocalEmphasisScore: number;
  waveformPeaks: number[];
  maxRms: number;
}

function classifyPause(duration: number): PauseEvent['category'] {
  if (duration > 3.0) return 'long';
  if (duration > 2.0) return 'warning';
  return 'natural';
}

export interface PreparedWavChunk {
  blob: Blob;
  offsetSeconds: number;
  durationSeconds: number;
}

export interface AudioPreparationResult {
  audioMetrics: AudioAnalysisResult;
  wavChunks: PreparedWavChunk[];
}

function analyzeDecodedAudioBuffer(audioBuffer: AudioBuffer): AudioAnalysisResult {
  const durationSeconds = audioBuffer.duration;
  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;

    // 1. Compute frame-by-frame RMS (50ms frames)
    const frameSize = Math.floor(sampleRate * 0.05);
    const totalFrames = Math.floor(channelData.length / frameSize);
    const rmsValues: number[] = new Array(totalFrames);

    let sumRms = 0;
    let maxRms = 0;

    for (let i = 0; i < totalFrames; i++) {
      let sumSquares = 0;
      const start = i * frameSize;
      const end = start + frameSize;
      for (let j = start; j < end; j++) {
        const val = channelData[j];
        sumSquares += val * val;
      }
      const rms = Math.sqrt(sumSquares / frameSize);
      rmsValues[i] = rms;
      sumRms += rms;
      if (rms > maxRms) maxRms = rms;
    }

    const avgRms = sumRms / (totalFrames || 1);

    // Adaptive silence threshold: ambient noise is typically lower than ~18% of average speech
    const silenceThreshold = Math.max(0.012, avgRms * 0.18);

    // 2. Detect pauses >= 0.5 seconds (natural: 0.5-2s, warning: 2-3s, long: >3s)
    const minSilenceFrames = Math.ceil(0.5 / 0.05); // 10 frames for 0.5s
    const pauses: PauseEvent[] = [];

    let inSilence = false;
    let silenceStartFrame = 0;

    for (let i = 0; i < totalFrames; i++) {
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
          const duration = Number((endSec - startSec).toFixed(2));
          // Ignore tiny leading silence right at t=0
          if (startSec > 0.2) {
            pauses.push({
              start: startSec,
              end: endSec,
              duration,
              category: classifyPause(duration),
            });
          }
        }
      }
    }

    // Trailing silence (only count if speech already happened and silence isn't just end-of-recording tail > 0.5s after stopping)
    // Skip trailing silence at very end of clip unless inside speech, to avoid penalizing hitting Stop slightly late

    const naturalPausesCount = pauses.filter((p) => p.duration >= 0.5 && p.duration <= 2.0).length;
    const warningPausesCount = pauses.filter((p) => p.duration > 2.0 && p.duration <= 3.0).length;
    const longPausesOver3sCount = pauses.filter((p) => p.duration > 3.0).length;
    const totalLongPauses = warningPausesCount + longPausesOver3sCount;

    const longestPauseSeconds = pauses.reduce((max, p) => Math.max(max, p.duration), 0);
    const averagePauseSeconds =
      pauses.length > 0
        ? Number((pauses.reduce((acc, p) => acc + p.duration, 0) / pauses.length).toFixed(2))
        : 0;

    // 3. Compute Loudness Variation & Vocal Emphasis
    const speechRms = rmsValues.filter((r) => r >= silenceThreshold);
    let volumeStdDev = 0;
    let loudnessVariationScore = 50;
    let vocalEmphasisScore = 50;

    if (speechRms.length > 5) {
      const speechAvg = speechRms.reduce((a, b) => a + b, 0) / speechRms.length;
      const variance =
        speechRms.reduce((acc, val) => acc + Math.pow(val - speechAvg, 2), 0) / speechRms.length;
      volumeStdDev = Math.sqrt(variance);

      // Coefficient of variation: stdDev / mean
      const cov = speechAvg > 0 ? volumeStdDev / speechAvg : 0;
      if (cov < 0.2) {
        loudnessVariationScore = Math.max(25, Math.round(cov * 220));
      } else if (cov > 0.85) {
        loudnessVariationScore = Math.max(55, Math.round(100 - (cov - 0.85) * 60));
      } else {
        loudnessVariationScore = Math.min(98, Math.round(58 + ((cov - 0.2) / 0.65) * 40));
      }

      // Vocal Emphasis: proportion of active speech frames carrying natural stress/emphasis (1.35x - 2.4x mean)
      const emphasizedFrames = speechRms.filter(
        (r) => r >= speechAvg * 1.35 && r <= speechAvg * 2.8
      ).length;
      const emphasisRatio = emphasizedFrames / speechRms.length;
      // Ideal natural emphasis occurs on ~12% - 28% of voiced frames
      if (emphasisRatio < 0.05) {
        vocalEmphasisScore = Math.max(30, Math.round(30 + (emphasisRatio / 0.05) * 35));
      } else if (emphasisRatio <= 0.30) {
        vocalEmphasisScore = Math.min(
          98,
          Math.round(65 + ((emphasisRatio - 0.05) / 0.25) * 33)
        );
      } else {
        vocalEmphasisScore = Math.max(60, Math.round(95 - (emphasisRatio - 0.30) * 60));
      }
    }

    // 4. Compute Pitch Variation (Autocorrelation on voiced segments)
    const pitchSamples: number[] = [];
    const minPeriod = Math.floor(sampleRate / 400); // 400 Hz
    const maxPeriod = Math.floor(sampleRate / 80); // 80 Hz
    const pitchWindow = Math.min(2048, Math.floor(sampleRate * 0.04));

    const pitchStep = Math.floor(sampleRate * 0.15);
    for (let offset = 0; offset < channelData.length - pitchWindow; offset += pitchStep) {
      let localSum = 0;
      for (let k = 0; k < pitchWindow; k++) {
        localSum += channelData[offset + k] * channelData[offset + k];
      }
      const localRms = Math.sqrt(localSum / pitchWindow);
      if (localRms < silenceThreshold * 1.5) continue;

      let bestCorrelation = -1;
      let bestPeriod = -1;

      for (let lag = minPeriod; lag <= maxPeriod; lag++) {
        let corr = 0;
        for (let i = 0; i < pitchWindow - lag; i++) {
          corr += channelData[offset + i] * channelData[offset + i + lag];
        }
        if (corr > bestCorrelation) {
          bestCorrelation = corr;
          bestPeriod = lag;
        }
      }

      if (bestPeriod > 0 && bestCorrelation > localSum * 0.35) {
        const freq = sampleRate / bestPeriod;
        if (freq >= 80 && freq <= 400) {
          pitchSamples.push(freq);
        }
      }
    }

    let pitchVariationHz = 32;
    if (pitchSamples.length >= 4) {
      const pitchMean = pitchSamples.reduce((a, b) => a + b, 0) / pitchSamples.length;
      const pitchVar =
        pitchSamples.reduce((acc, f) => acc + Math.pow(f - pitchMean, 2), 0) / pitchSamples.length;
      pitchVariationHz = Math.round(Math.sqrt(pitchVar));
    }

    let pitchVariationScore = 70;
    if (pitchVariationHz < 16) {
      pitchVariationScore = Math.max(25, Math.round(25 + (pitchVariationHz / 16) * 35));
    } else if (pitchVariationHz <= 65) {
      pitchVariationScore = Math.min(
        98,
        Math.round(60 + ((pitchVariationHz - 16) / 49) * 38)
      );
    } else {
      pitchVariationScore = Math.max(65, Math.round(98 - (pitchVariationHz - 65) * 0.5));
    }

    // Composite Vocal Variation score (0-100)
    const vocalDynamicScore = Math.max(
      20,
      Math.min(
        100,
        Math.round(
          pitchVariationScore * 0.4 + loudnessVariationScore * 0.35 + vocalEmphasisScore * 0.25
        )
      )
    );

    // 5. Generate 140 waveform peaks for visualizer
    const targetPeakCount = 140;
    const waveformPeaks: number[] = [];
    const peakChunkSize = Math.max(1, Math.floor(channelData.length / targetPeakCount));

    for (let i = 0; i < targetPeakCount; i++) {
      let maxVal = 0;
      const start = i * peakChunkSize;
      const end = Math.min(channelData.length, start + peakChunkSize);
      for (let j = start; j < end; j += 4) {
        const absVal = Math.abs(channelData[j]);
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
    averagePauseSeconds,
    naturalPausesCount,
    warningPausesCount,
    longPausesOver3sCount,
    vocalDynamicScore,
    volumeStdDev,
    pitchVariationHz,
    pitchVariationScore,
    loudnessVariationScore,
    vocalEmphasisScore,
    waveformPeaks,
    maxRms: Number(maxRms.toFixed(4)),
  };
}

/**
 * Decodes audio blob/file and computes audio metrics (pauses >= 0.5s, vocal variation, emphasis, waveform)
 */
export async function analyzeAudioBlob(blob: Blob): Promise<AudioAnalysisResult> {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    return analyzeDecodedAudioBuffer(audioBuffer);
  } finally {
    if (audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  }
}

function writeWavString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeMono16kWavFromSamples(samples: Float32Array, targetRate = 16000): Blob {
  const dataByteLength = samples.length * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  writeWavString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeWavString(view, 8, 'WAVE');

  writeWavString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetRate, true); // 16 kHz
  view.setUint32(28, targetRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit

  writeWavString(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const intSample = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, Math.round(intSample), true);
    offset += 2;
  }

  return new Blob([wavBuffer], { type: 'audio/wav' });
}

async function decodeToMono16kSamples(decoded: AudioBuffer): Promise<Float32Array> {
  const targetRate = 16000;
  const targetLength = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const OfflineCtx =
    window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;

  if (OfflineCtx) {
    try {
      const offlineCtx = new OfflineCtx(1, targetLength, targetRate);
      const source = offlineCtx.createBufferSource();
      source.buffer = decoded;
      source.connect(offlineCtx.destination);
      source.start(0);
      const rendered = await offlineCtx.startRendering();
      return rendered.getChannelData(0);
    } catch {
      // Fall back to deterministic JS resampling below if OfflineAudioContext rejects sampleRate or buffer
    }
  }

  const numChannels = Math.max(1, decoded.numberOfChannels);
  const channels = Array.from({ length: numChannels }, (_, c) => decoded.getChannelData(c));
  const srcLen = channels[0].length;
  const monoSamples = new Float32Array(targetLength);
  const ratio = decoded.sampleRate / targetRate;

  for (let i = 0; i < targetLength; i++) {
    const srcIdx = Math.min(srcLen - 1, Math.floor(i * ratio));
    let mixed = 0;
    for (let c = 0; c < numChannels; c++) {
      mixed += channels[c][srcIdx] || 0;
    }
    monoSamples[i] = mixed / numChannels;
  }
  return monoSamples;
}

/**
 * Decodes audio via Web Audio API ONCE, computes audio metrics, and encodes mono 16 kHz WAV chunk(s).
 * Chunks >4 min recordings so every Gemini request stays well under payload limits.
 */
export async function analyzeAndPrepareAudio(blob: Blob): Promise<AudioPreparationResult> {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const audioMetrics = analyzeDecodedAudioBuffer(decoded);
    const monoSamples = await decodeToMono16kSamples(decoded);

    const targetRate = 16000;
    const maxChunkSamples = targetRate * 240; // 4 minutes (~7.68 MB WAV) per chunk
    const wavChunks: PreparedWavChunk[] = [];

    if (monoSamples.length <= maxChunkSamples) {
      wavChunks.push({
        blob: encodeMono16kWavFromSamples(monoSamples, targetRate),
        offsetSeconds: 0,
        durationSeconds: Number((monoSamples.length / targetRate).toFixed(2)),
      });
    } else {
      for (let start = 0; start < monoSamples.length; start += maxChunkSamples) {
        const end = Math.min(monoSamples.length, start + maxChunkSamples);
        const slice = monoSamples.subarray(start, end);
        wavChunks.push({
          blob: encodeMono16kWavFromSamples(slice, targetRate),
          offsetSeconds: Number((start / targetRate).toFixed(2)),
          durationSeconds: Number(((end - start) / targetRate).toFixed(2)),
        });
      }
    }

    return { audioMetrics, wavChunks };
  } finally {
    if (audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  }
}

/**
 * Decodes audio via Web Audio API and re-encodes as mono 16 kHz 16-bit PCM WAV (audio/wav)
 */
export async function transcodeToMono16kWav(blob: Blob): Promise<Blob> {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const monoSamples = await decodeToMono16kSamples(decoded);
    return encodeMono16kWavFromSamples(monoSamples, 16000);
  } finally {
    if (audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  }
}

/**
 * Converts a Blob to a Base64 string for API transmission
 */
export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
