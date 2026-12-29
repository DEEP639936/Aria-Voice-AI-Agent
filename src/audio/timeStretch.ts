// Streaming WSOLA (Waveform Similarity Overlap-Add) time stretcher for mono PCM.
// Unlike AudioBufferSourceNode.playbackRate, WSOLA changes speaking duration
// while preserving vocal pitch across the 0.7x–1.3x control panel range.

export interface TimeStretchOptions {
  sampleRate?: number;
  windowMs?: number;
  overlapMs?: number;
  seekMs?: number;
}

export class StreamingTimeStretcher {
  private readonly sampleRate: number;
  private readonly windowSize: number;
  private readonly overlapSize: number;
  private readonly synthesisHop: number;
  private readonly seekRadius: number;
  private readonly fadeIn: Float32Array;
  private readonly fadeOut: Float32Array;

  private rate = 1.0;
  private inputBuffer: Float32Array = new Float32Array(0);
  private overlapTail: Float32Array = new Float32Array(0);
  private inputCursor = 0;

  constructor(options: TimeStretchOptions = {}) {
    this.sampleRate = options.sampleRate ?? 24000;
    this.windowSize = Math.round(((options.windowMs ?? 32) / 1000) * this.sampleRate);
    this.overlapSize = Math.round(((options.overlapMs ?? 8) / 1000) * this.sampleRate);
    this.synthesisHop = this.windowSize - this.overlapSize;
    this.seekRadius = Math.round(((options.seekMs ?? 6) / 1000) * this.sampleRate);

    // Complementary cosine crossfade keeps overlapping frames at constant energy.
    this.fadeIn = new Float32Array(this.overlapSize);
    this.fadeOut = new Float32Array(this.overlapSize);
    for (let i = 0; i < this.overlapSize; i += 1) {
      const w = 0.5 * (1 - Math.cos((Math.PI * i) / Math.max(1, this.overlapSize - 1)));
      this.fadeIn[i] = w;
      this.fadeOut[i] = 1 - w;
    }
  }

  getRate(): number {
    return this.rate;
  }

  setRate(nextRate: number): void {
    this.rate = Math.max(0.7, Math.min(1.3, nextRate));
  }

  reset(): void {
    this.inputBuffer = new Float32Array(0);
    this.overlapTail = new Float32Array(0);
    this.inputCursor = 0;
  }

  // Feed 24 kHz mono PCM and receive pitch-preserved time-stretched PCM.
  process(chunk: Float32Array): Float32Array {
    if (chunk.length === 0) return new Float32Array(0);

    // Exact 1.0x bypasses overlap-add completely for zero latency and zero coloration.
    if (Math.abs(this.rate - 1.0) < 0.01 && this.inputBuffer.length === 0) {
      return chunk;
    }

    this.appendInput(chunk);

    const outputChunks: Float32Array[] = [];
    const analysisHop = this.synthesisHop * this.rate;

    while (true) {
      const center = Math.round(this.inputCursor);
      const maxStart = center + this.seekRadius;
      if (maxStart + this.windowSize > this.inputBuffer.length) {
        break;
      }

      const minStart = Math.max(0, center - this.seekRadius);
      const chosenStart =
        this.overlapTail.length === this.overlapSize
          ? this.findBestOffset(minStart, maxStart)
          : Math.max(0, center);

      const frame = new Float32Array(this.synthesisHop);

      if (this.overlapTail.length === this.overlapSize) {
        for (let i = 0; i < this.overlapSize; i += 1) {
          frame[i] =
            this.overlapTail[i] * this.fadeOut[i] +
            this.inputBuffer[chosenStart + i] * this.fadeIn[i];
        }
        for (let i = this.overlapSize; i < this.synthesisHop; i += 1) {
          frame[i] = this.inputBuffer[chosenStart + i];
        }
      } else {
        for (let i = 0; i < this.synthesisHop; i += 1) {
          frame[i] = this.inputBuffer[chosenStart + i];
        }
      }

      this.overlapTail = this.inputBuffer.slice(
        chosenStart + this.synthesisHop,
        chosenStart + this.windowSize
      );

      outputChunks.push(frame);
      this.inputCursor += analysisHop;
    }

    this.trimConsumedInput();
    return concatFloat32(outputChunks);
  }

  flush(): Float32Array {
    const pieces: Float32Array[] = [];
    if (this.overlapTail.length > 0) pieces.push(this.overlapTail);
    const start = Math.min(this.inputBuffer.length, Math.max(0, Math.round(this.inputCursor)));
    if (start < this.inputBuffer.length) {
      pieces.push(this.inputBuffer.slice(start));
    }
    this.reset();
    return concatFloat32(pieces);
  }

  private findBestOffset(minStart: number, maxStart: number): number {
    let bestOffset = minStart;
    let bestScore = -Infinity;

    // Step by 2 samples for speed while keeping phase alignment accurate for speech.
    for (let offset = minStart; offset <= maxStart; offset += 2) {
      let corr = 0;
      let energy = 0;
      for (let i = 0; i < this.overlapSize; i += 2) {
        const a = this.overlapTail[i];
        const b = this.inputBuffer[offset + i];
        corr += a * b;
        energy += b * b;
      }
      const score = energy > 1e-8 ? corr / Math.sqrt(energy) : 0;
      if (score > bestScore) {
        bestScore = score;
        bestOffset = offset;
      }
    }
    return bestOffset;
  }

  private appendInput(chunk: Float32Array): void {
    const combined = new Float32Array(this.inputBuffer.length + chunk.length);
    combined.set(this.inputBuffer, 0);
    combined.set(chunk, this.inputBuffer.length);
    this.inputBuffer = combined;
  }

  private trimConsumedInput(): void {
    const drop = Math.max(0, Math.floor(this.inputCursor) - this.seekRadius - 1);
    if (drop > 0 && drop < this.inputBuffer.length) {
      this.inputBuffer = this.inputBuffer.slice(drop);
      this.inputCursor -= drop;
    } else if (drop >= this.inputBuffer.length) {
      this.inputBuffer = new Float32Array(0);
      this.inputCursor = 0;
    }
  }
}

function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function clampSpeechSpeed(raw: number): number {
  if (!Number.isFinite(raw)) return 1.0;
  return Math.round(Math.max(0.7, Math.min(1.3, raw)) * 100) / 100;
}
