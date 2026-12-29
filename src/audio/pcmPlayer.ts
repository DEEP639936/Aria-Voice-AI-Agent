import { int16Base64ToFloat32 } from './pcmCodec';
import { clampSpeechSpeed, StreamingTimeStretcher } from './timeStretch';

export interface PcmPlayerCallbacks {
  onPlaybackChange?: (playing: boolean) => void;
  onLevel?: (normalizedLevel: number) => void;
}

// Schedules Gemini Live's 24 kHz raw PCM chunks back-to-back using AudioContext time
// so network jitter cannot cause clicks, overlaps, or gaps, while applying
// pitch-preserving WSOLA time stretch when speed !== 1.0.
export class PcmPlayer {
  private readonly ctx: AudioContext;
  private readonly analyser: AnalyserNode;
  private readonly stretcher: StreamingTimeStretcher;
  private readonly activeSources = new Set<AudioBufferSourceNode>();
  private readonly timeData: Float32Array<ArrayBuffer>;
  private readonly callbacks: PcmPlayerCallbacks;
  private nextStartTime = 0;
  private levelRaf = 0;
  private disposed = false;

  constructor(callbacks: PcmPlayerCallbacks = {}, initialSpeed = 1.0) {
    this.callbacks = callbacks;
    this.ctx = new AudioContext({ sampleRate: 24000 });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.connect(this.ctx.destination);
    this.timeData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.stretcher = new StreamingTimeStretcher({ sampleRate: 24000 });
    this.stretcher.setRate(clampSpeechSpeed(initialSpeed));
    this.tickLevel();
  }

  setSpeed(speed: number): void {
    this.stretcher.setRate(clampSpeechSpeed(speed));
  }

  async resume(): Promise<void> {
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  enqueue(base64Pcm24k: string): void {
    if (this.disposed) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const raw = int16Base64ToFloat32(base64Pcm24k);
    if (raw.length === 0) return;

    const samples = this.stretcher.process(raw);
    if (samples.length === 0) return;
    this.scheduleSamples(samples);
  }

  flushRemainder(): void {
    if (this.disposed) return;
    const tail = this.stretcher.flush();
    if (tail.length > 0) {
      this.scheduleSamples(tail);
    }
  }

  private scheduleSamples(samples: Float32Array): void {
    const buffer = this.ctx.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.analyser);

    // Small lead-in prevents clipping when the first chunk starts after silence.
    const startAt = Math.max(this.ctx.currentTime + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    const wasEmpty = this.activeSources.size === 0;
    this.activeSources.add(source);
    if (wasEmpty) {
      this.callbacks.onPlaybackChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      source.disconnect();
      if (this.activeSources.size === 0) {
        this.callbacks.onPlaybackChange?.(false);
        this.callbacks.onLevel?.(0);
      }
    };

    source.start(startAt);
  }

  // Stops every scheduled chunk and drops buffered overlap immediately on barge-in.
  interrupt(): void {
    this.stretcher.reset();
    this.activeSources.forEach((source) => {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Source may have finished right before stop() executed.
      }
    });
    this.activeSources.clear();
    this.nextStartTime = this.ctx.currentTime;
    this.callbacks.onPlaybackChange?.(false);
    this.callbacks.onLevel?.(0);
  }

  private tickLevel = (): void => {
    if (this.disposed) return;
    if (this.activeSources.size > 0) {
      this.analyser.getFloatTimeDomainData(this.timeData);
      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i += 1) {
        const s = this.timeData[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);
      this.callbacks.onLevel?.(Math.min(1, rms * 4.5));
    }
    this.levelRaf = requestAnimationFrame(this.tickLevel);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.levelRaf);
    this.interrupt();
    this.analyser.disconnect();
    this.ctx.close().catch(() => {});
  }
}
