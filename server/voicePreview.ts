import { Modality, type LiveServerMessage } from '@google/genai';
import { getLiveAiClient } from './gemini';
import { VOICE_OPTIONS } from './settings';

const PREVIEW_CACHE = new Map<string, { data: string; sampleRate: 24000 }>();

// Combine Gemini Live's streamed 24 kHz PCM chunks into one base64 buffer
// so the browser can preview each exact live voice with a single button click.
function concatBase64Pcm(chunks: string[]): string {
  const buffers = chunks.map((b64) => Buffer.from(b64, 'base64'));
  return Buffer.concat(buffers).toString('base64');
}

export async function generateVoicePreview(
  voiceId: string
): Promise<{ voice: string; data: string; sampleRate: 24000 }> {
  const allowed = VOICE_OPTIONS.find((v) => v.id === voiceId);
  if (!allowed) {
    throw new Error('Unknown voice requested.');
  }

  const cached = PREVIEW_CACHE.get(allowed.id);
  if (cached) {
    return { voice: allowed.id, ...cached };
  }

  const liveAi = getLiveAiClient();
  if (!liveAi) {
    throw new Error('Server GEMINI_API_KEY is not configured.');
  }

  const chunks: string[] = [];

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        session?.close();
      } catch {
        // Ignore close errors after timeout/completion.
      }
      if (err) reject(err);
      else resolve();
    };

    const timeout = setTimeout(() => {
      if (chunks.length > 0) finish();
      else finish(new Error('Voice preview timed out.'));
    }, 8000);

    liveAi.live
      .connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: allowed.id },
            },
          },
          systemInstruction:
            'You are Aria from Aura Skincare. Speak one warm, short greeting sentence and then stop.',
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            for (const part of message.serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                chunks.push(part.inlineData.data);
              }
            }
            if (message.serverContent?.turnComplete) {
              finish();
            }
          },
          onerror: (event: ErrorEvent) => {
            finish(new Error(event.message || 'Voice preview failed.'));
          },
          onclose: () => {
            if (chunks.length > 0) finish();
            else finish(new Error('Voice preview connection closed early.'));
          },
        },
      })
      .then((connected) => {
        session = connected;
        connected.sendRealtimeInput({
          text: 'Say: "Hello, welcome to Aura Skincare. I am Aria, how can I help today?"',
        });
      })
      .catch((err) => {
        finish(err instanceof Error ? err : new Error(String(err)));
      });
  });

  const combined = {
    data: concatBase64Pcm(chunks),
    sampleRate: 24000 as const,
  };
  PREVIEW_CACHE.set(allowed.id, combined);
  return { voice: allowed.id, ...combined };
}
