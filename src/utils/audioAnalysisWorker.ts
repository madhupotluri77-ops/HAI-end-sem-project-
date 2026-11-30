import { analyzeMonoSamples } from './pitchAnalysis';

interface WorkerRequest {
  id: number;
  samplesBuffer: ArrayBuffer;
  sampleRate: number;
  durationSeconds: number;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: unknown) => void;
};

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, samplesBuffer, sampleRate, durationSeconds } = event.data;
  try {
    const samples = new Float32Array(samplesBuffer);
    const result = analyzeMonoSamples(samples, sampleRate, durationSeconds);
    workerScope.postMessage({ id, ok: true, result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Audio worker analysis failed';
    workerScope.postMessage({ id, ok: false, error: message });
  }
};
