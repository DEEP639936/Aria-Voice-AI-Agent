import {
  computeRms,
  downsampleTo16k,
  float32ToInt16Base64,
  NoiseGate,
} from './pcmCodec';

export interface MicCaptureCallbacks {
  onAudioChunk: (base64Pcm16k: string, speaking: boolean) => void;
  onStreamEnd?: () => void;
  onLevel: (normalizedLevel: number) => void;
  onSpeechStart: () => void;
  onSpeechEnd: (lastLoudPerfMs: number) => void;
  isAriaSpeaking?: () => boolean;
}

export interface MicCaptureHandle {
  setMuted: (muted: boolean) => void;
  stop: () => void;
}

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    const targetChunk = Math.max(512, Math.round(sampleRate * 0.064));
    this._buffer = new Float32Array(targetChunk);
    this._offset = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i += 1) {
      this._buffer[this._offset++] = channel[i];
      if (this._offset >= this._buffer.length) {
        this.port.postMessage(this._buffer.slice(0));
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

function createInputAudioContext(): AudioContext {
  try {
    return new AudioContext({ sampleRate: 16000 });
  } catch {
    // Some drivers reject explicit 16kHz; downsampleTo16k converts any native rate.
    return new AudioContext();
  }
}

// Stream continuous 16kHz PCM frames while unmuted so Gemini Live receives soft
// voices, leading consonants, and trailing silence for reliable end-of-turn VAD.
// NoiseGate only drives UI/latency/silence-timer state and light floor suppression
// while Aria is speaking so quiet room noise does not falsely interrupt her.
export async function startMicCapture(
  callbacks: MicCaptureCallbacks
): Promise<MicCaptureHandle> {
  // Create the AudioContext before awaiting getUserMedia so the click gesture
  // unlocks playback/capture reliably even if the permission dialog stays open.
  const audioCtx = createInputAudioContext();
  const resumePromise =
    audioCtx.state === 'suspended' ? audioCtx.resume().catch(() => {}) : Promise.resolve();

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    audioCtx.close().catch(() => {});
    throw err;
  }

  await resumePromise;
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }

  const source = audioCtx.createMediaStreamSource(stream);
  // Zero-gain sink keeps graph pulling frames without echoing the caller's mic to speakers.
  const silentSink = audioCtx.createGain();
  silentSink.gain.value = 0;
  silentSink.connect(audioCtx.destination);

  // Lower threshold ensures quiet laptop/headset mics reliably register speech.
  const speechDetector = new NoiseGate({
    threshold: 0.008,
    attackFrames: 2,
    releaseMs: 550,
  });
  let muted = false;
  let stopped = false;

  const handleStateChange = () => {
    if (!stopped && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  };
  audioCtx.addEventListener('statechange', handleStateChange);

  const handleSamples = (raw: Float32Array) => {
    if (stopped) return;
    if (muted) {
      callbacks.onLevel(0);
      return;
    }

    const pcm16k = downsampleTo16k(raw, audioCtx.sampleRate, 16000);
    const rms = computeRms(pcm16k);
    const now = performance.now();
    const step = speechDetector.process(rms, now);

    // Responsive ripple across both soft and normal speaking volumes.
    const visualLevel = step.open ? Math.min(1, rms * 9.5) : Math.min(0.22, rms * 6.5);
    callbacks.onLevel(visualLevel);

    if (step.speechStarted) callbacks.onSpeechStart();
    if (step.speechEnded) callbacks.onSpeechEnd(speechDetector.getLastLoudAtMs());

    // While Aria is speaking, suppress very faint noise-floor frames to true zero
    // so fan hum never interrupts her mid-sentence, while real speech passes straight through.
    const ariaSpeaking = callbacks.isAriaSpeaking?.() ?? false;
    const outbound =
      ariaSpeaking && !step.open && rms < 0.007 ? new Float32Array(pcm16k.length) : pcm16k;

    callbacks.onAudioChunk(float32ToInt16Base64(outbound), step.open);
  };

  let cleanupNode = () => {};

  if (audioCtx.audioWorklet) {
    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    try {
      await audioCtx.audioWorklet.addModule(url);
      const workletNode = new AudioWorkletNode(audioCtx, 'pcm-capture-processor');
      workletNode.port.onmessage = (event) => {
        if (event.data instanceof Float32Array) {
          handleSamples(event.data);
        }
      };
      source.connect(workletNode);
      workletNode.connect(silentSink);
      cleanupNode = () => {
        workletNode.port.onmessage = null;
        workletNode.disconnect();
      };
    } catch {
      const processor = audioCtx.createScriptProcessor(2048, 1, 1);
      processor.onaudioprocess = (event) => {
        handleSamples(event.inputBuffer.getChannelData(0).slice(0));
      };
      source.connect(processor);
      processor.connect(silentSink);
      cleanupNode = () => {
        processor.onaudioprocess = null;
        processor.disconnect();
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  } else {
    const processor = audioCtx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (event) => {
      handleSamples(event.inputBuffer.getChannelData(0).slice(0));
    };
    source.connect(processor);
    processor.connect(silentSink);
    cleanupNode = () => {
      processor.onaudioprocess = null;
      processor.disconnect();
    };
  }

  return {
    setMuted(nextMuted: boolean) {
      muted = nextMuted;
      if (muted) {
        speechDetector.reset();
        callbacks.onLevel(0);
        callbacks.onStreamEnd?.();
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      audioCtx.removeEventListener('statechange', handleStateChange);
      cleanupNode();
      source.disconnect();
      silentSink.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      audioCtx.close().catch(() => {});
    },
  };
}
