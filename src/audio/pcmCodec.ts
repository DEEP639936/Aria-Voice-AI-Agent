// Pure audio conversion, resampling, noise-gate, and latency helpers.
// Kept DOM-free so they can run directly under Node's test runner.

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

export function downsampleTo16k(
  input: Float32Array,
  inputSampleRate: number,
  targetRate = 16000
): Float32Array {
  if (inputSampleRate === targetRate || input.length === 0) return input;
  const ratio = inputSampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j];
      count += 1;
    }
    out[i] = count > 0 ? sum / count : input[Math.min(start, input.length - 1)];
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

export function float32ToInt16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    // Gemini Live expects 16-bit signed little-endian PCM.
    view.setInt16(i * 2, Math.round(int16), true);
  }
  return bytesToBase64(bytes);
}

export function int16Base64ToFloat32(base64: string): Float32Array {
  const bytes = base64ToBytes(base64);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

export interface NoiseGateOptions {
  threshold?: number;
  attackFrames?: number;
  releaseMs?: number;
}

export interface NoiseGateStep {
  open: boolean;
  speechStarted: boolean;
  speechEnded: boolean;
  rms: number;
}

// Requires multiple consecutive loud frames before opening (so a single cough or
// desk tap does not cut Aria off) and holds open briefly across word pauses.
export class NoiseGate {
  private readonly threshold: number;
  private readonly attackFrames: number;
  private readonly releaseMs: number;
  private loudStreak = 0;
  private lastLoudAtMs = -Infinity;
  private isOpen = false;

  constructor(options: NoiseGateOptions = {}) {
    this.threshold = options.threshold ?? 0.018;
    this.attackFrames = options.attackFrames ?? 2;
    this.releaseMs = options.releaseMs ?? 450;
  }

  process(rms: number, nowMs: number): NoiseGateStep {
    const isLoud = rms >= this.threshold;
    let speechStarted = false;
    let speechEnded = false;

    if (isLoud) {
      this.loudStreak += 1;
      this.lastLoudAtMs = nowMs;
      if (!this.isOpen && this.loudStreak >= this.attackFrames) {
        this.isOpen = true;
        speechStarted = true;
      }
    } else {
      this.loudStreak = 0;
      if (this.isOpen && nowMs - this.lastLoudAtMs >= this.releaseMs) {
        this.isOpen = false;
        speechEnded = true;
      }
    }

    return { open: this.isOpen, speechStarted, speechEnded, rms };
  }

  getLastLoudAtMs(): number {
    return this.lastLoudAtMs;
  }

  reset(): void {
    this.loudStreak = 0;
    this.lastLoudAtMs = -Infinity;
    this.isOpen = false;
  }
}

export function classifyLatency(ms: number): 'fast' | 'ok' | 'slow' {
  if (ms < 1500) return 'fast';
  if (ms <= 2000) return 'ok';
  return 'slow';
}

export function formatLatency(ms: number): string {
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatTimestamp(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
