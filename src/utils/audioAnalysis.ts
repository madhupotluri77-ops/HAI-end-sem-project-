import { PauseEvent, PitchPoint } from '../types/speech';
import {
  MonoAudioAnalysisOutput,
  analyzeMonoSamplesChunked,
} from './pitchAnalysis';

export interface AudioAnalysisResult extends MonoAudioAnalysisOutput {
  durationSeconds: number;
  pauses: PauseEvent[];
  longestPauseSeconds: number;
  totalLongPauses: number;
  vocalDynamicScore: number; // 0 - 100
  volumeStdDev: number;
  pitchVariationHz: number;
  pitchSemitoneStdDev: number;
  medianPitchHz: number;
  voicedFrameCount: number;
  hasEnoughVoicedAudio: boolean;
  pitchContour: PitchPoint[];
  waveformPeaks: number[];
}

function mixAudioBufferToMono(audioBuffer: AudioBuffer): Float32Array {
  const { numberOfChannels, length } = audioBuffer;
  const mono = new Float32Array(length);

  if (numberOfChannels <= 1) {
    mono.set(audioBuffer.getChannelData(0));
    return mono;
  }

  for (let ch = 0; ch < numberOfChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += channelData[i];
    }
  }

  const inv = 1 / numberOfChannels;
  for (let i = 0; i < length; i++) {
    mono[i] *= inv;
  }

  return mono;
}

function runAnalysisInWorker(
  monoSamples: Float32Array,
  sampleRate: number,
  durationSeconds: number
): Promise<MonoAudioAnalysisOutput> {
  return new Promise((resolve, reject) => {
    if (typeof Worker === 'undefined') {
      reject(new Error('Web Workers unavailable'));
      return;
    }

    let worker: Worker;
    try {
      worker = new Worker(new URL('./audioAnalysisWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (err) {
      reject(err);
      return;
    }

    const requestId = Date.now();
    const cleanup = () => {
      worker.terminate();
    };

    worker.onmessage = (event: MessageEvent<{
      id: number;
      ok: boolean;
      result?: MonoAudioAnalysisOutput;
      error?: string;
    }>) => {
      if (!event.data || event.data.id !== requestId) return;
      cleanup();
      if (event.data.ok && event.data.result) {
        resolve(event.data.result);
      } else {
        reject(new Error(event.data.error || 'Worker analysis failed'));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(err instanceof Error ? err : new Error('Worker execution error'));
    };

    // Copy buffer so fallback remains safe if postMessage transfer fails
    const bufferCopy = monoSamples.slice().buffer;
    worker.postMessage(
      {
        id: requestId,
        samplesBuffer: bufferCopy,
        sampleRate,
        durationSeconds,
      },
      [bufferCopy]
    );
  });
}

/**
 * Decodes audio blob/file into mono samples and computes pause & pitch-based vocal variation metrics
 * off the main thread in a Web Worker (with chunked async fallback).
 */
export async function analyzeAudioBlob(blob: Blob): Promise<AudioAnalysisResult> {
  const AudioContextClass =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));

    const durationSeconds = audioBuffer.duration;
    const sampleRate = audioBuffer.sampleRate;
    const monoSamples = mixAudioBufferToMono(audioBuffer);

    try {
      return await runAnalysisInWorker(monoSamples, sampleRate, durationSeconds);
    } catch (workerErr) {
      console.warn('Web Worker audio analysis unavailable, falling back to chunked processing:', workerErr);
      return await analyzeMonoSamplesChunked(monoSamples, sampleRate, durationSeconds);
    }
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
