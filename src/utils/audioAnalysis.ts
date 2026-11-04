import { PauseEvent } from '../types/speech';

export interface AudioAnalysisResult {
  durationSeconds: number;
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number;
  vocalDynamicScore: number; // 0 - 100
  volumeStdDev: number;
  pitchVariationHz: number;
  waveformPeaks: number[];
}

/**
 * Decodes audio blob/file and computes audio metrics (pauses, vocal variation, waveform)
 */
export async function analyzeAudioBlob(blob: Blob): Promise<AudioAnalysisResult> {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await blob.arrayBuffer();
    // decodeAudioData consumes the buffer; make a copy if needed
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));

    const durationSeconds = audioBuffer.duration;
    const channelData = audioBuffer.getChannelData(0); // primary channel
    const sampleRate = audioBuffer.sampleRate;

    // 1. Compute frame-by-frame RMS (50ms frames)
    const frameSize = Math.floor(sampleRate * 0.05); // 50ms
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

    // Adaptive silence threshold: ambient noise is typically lower than 15% of average speech
    const silenceThreshold = Math.max(0.012, avgRms * 0.18);

    // 2. Detect pauses longer than 1.0 second
    const minSilenceFrames = Math.ceil(1.0 / 0.05); // 20 frames for 1.0 second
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
          pauses.push({
            start: startSec,
            end: endSec,
            duration,
          });
        }
      }
    }

    // Trailing silence check
    if (inSilence) {
      const silenceFrames = totalFrames - silenceStartFrame;
      if (silenceFrames >= minSilenceFrames) {
        const startSec = Number((silenceStartFrame * 0.05).toFixed(2));
        const endSec = Number((totalFrames * 0.05).toFixed(2));
        pauses.push({
          start: startSec,
          end: endSec,
          duration: Number((endSec - startSec).toFixed(2)),
        });
      }
    }

    const longestPauseSeconds = pauses.reduce((max, p) => Math.max(max, p.duration), 0);
    const totalLongPauses = pauses.length;

    // 3. Compute Vocal Volume Variation
    // Look at speech frames (non-silent) to evaluate dynamic range
    const speechRms = rmsValues.filter((r) => r >= silenceThreshold);
    let volumeStdDev = 0;
    let vocalDynamicScore = 50;

    if (speechRms.length > 5) {
      const speechAvg = speechRms.reduce((a, b) => a + b, 0) / speechRms.length;
      const variance = speechRms.reduce((acc, val) => acc + Math.pow(val - speechAvg, 2), 0) / speechRms.length;
      volumeStdDev = Math.sqrt(variance);

      // Coefficient of variation: stdDev / mean
      const cov = speechAvg > 0 ? volumeStdDev / speechAvg : 0;
      // Typical lively speech has CoV between 0.35 and 0.70. Monotone is < 0.22.
      if (cov < 0.2) {
        vocalDynamicScore = Math.max(25, Math.round(cov * 200));
      } else if (cov > 0.8) {
        // overly erratic
        vocalDynamicScore = Math.max(50, Math.round(100 - (cov - 0.8) * 60));
      } else {
        // optimal range
        vocalDynamicScore = Math.min(95, Math.round(55 + ((cov - 0.2) / 0.6) * 40));
      }
    }

    // 4. Compute Pitch Variation (Autocorrelation on voiced segments)
    const pitchSamples: number[] = [];
    const minPeriod = Math.floor(sampleRate / 400); // 400 Hz
    const maxPeriod = Math.floor(sampleRate / 80); // 80 Hz
    const pitchWindow = Math.min(2048, Math.floor(sampleRate * 0.04));

    // Sample every ~150ms during active speech
    const pitchStep = Math.floor(sampleRate * 0.15);
    for (let offset = 0; offset < channelData.length - pitchWindow; offset += pitchStep) {
      // Check RMS of this small slice
      let localSum = 0;
      for (let k = 0; k < pitchWindow; k++) {
        localSum += channelData[offset + k] * channelData[offset + k];
      }
      const localRms = Math.sqrt(localSum / pitchWindow);
      if (localRms < silenceThreshold * 1.5) continue; // skip silence

      // Autocorrelation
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

    let pitchVariationHz = 35; // reasonable default
    if (pitchSamples.length >= 4) {
      const pitchMean = pitchSamples.reduce((a, b) => a + b, 0) / pitchSamples.length;
      const pitchVar = pitchSamples.reduce((acc, f) => acc + Math.pow(f - pitchMean, 2), 0) / pitchSamples.length;
      pitchVariationHz = Math.round(Math.sqrt(pitchVar));
    }

    // Adjust vocalDynamicScore taking pitch variation into account
    if (pitchVariationHz < 18) {
      // flat pitch
      vocalDynamicScore = Math.max(30, vocalDynamicScore - 15);
    } else if (pitchVariationHz >= 28 && pitchVariationHz <= 65) {
      // lively intonation
      vocalDynamicScore = Math.min(98, vocalDynamicScore + 8);
    }

    // 5. Generate 140 waveform peaks for visualizer
    const targetPeakCount = 140;
    const waveformPeaks: number[] = [];
    const peakChunkSize = Math.floor(channelData.length / targetPeakCount);

    for (let i = 0; i < targetPeakCount; i++) {
      let maxVal = 0;
      const start = i * peakChunkSize;
      const end = Math.min(channelData.length, start + peakChunkSize);
      for (let j = start; j < end; j += 4) {
        const absVal = Math.abs(channelData[j]);
        if (absVal > maxVal) maxVal = absVal;
      }
      // Normalize with baseline
      const normalized = Math.min(1.0, Math.max(0.08, maxRms > 0 ? maxVal / (maxRms * 1.4) : 0.1));
      waveformPeaks.push(Number(normalized.toFixed(3)));
    }

    return {
      durationSeconds: Number(durationSeconds.toFixed(1)),
      pauses,
      longestPauseSeconds,
      totalLongPauses,
      vocalDynamicScore,
      volumeStdDev,
      pitchVariationHz,
      waveformPeaks,
    };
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
