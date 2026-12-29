import crypto from 'node:crypto';
import { Modality, type LiveServerMessage } from '@google/genai';
import type WebSocket from 'ws';
import { buildCallRecord, type TranscriptItem } from './callRecord';
import { getLiveAiClient } from './gemini';
import type { HandoffNote, PolicyTrace } from './policy';
import { buildSystemPrompt } from './prompt';
import { scoreCallRecord } from './qualityScore';
import { createDefaultSettings, sanitizeSettings, type ManagerSettings } from './settings';
import { allocateNextCallId, loadSettings, saveCallRecord } from './storage';
import { ARIA_TOOL_DECLARATIONS, executeToolCall, type CallToolContext } from './tools';
import type {
  ClientToServerMessage,
  LiveErrorCode,
  ServerToClientMessage,
} from './types';

const LIVE_MODEL = 'gemini-4-live';
const SILENCE_MS = 8000;
const GOODBYE_MAX_WAIT_MS = 5000;
const MAX_RECONNECT_ATTEMPTS = 2;

type LiveSessionHandle = Awaited<
  ReturnType<NonNullable<ReturnType<typeof getLiveAiClient>>['live']['connect']>
>;

function sendJson(ws: WebSocket, payload: ServerToClientMessage): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function appendTurn(
  list: TranscriptItem[],
  speaker: 'caller' | 'aria',
  text: string,
  atMs: number,
  forceNewTurn: boolean,
  replyTimeMs?: number
): void {
  if (!text) return;
  const last = list[list.length - 1];
  if (!forceNewTurn && last && last.speaker === speaker) {
    const needsSpace =
      last.text.length > 0 &&
      !/\s$/.test(last.text) &&
      !/^[\s.,!?;:।]/.test(text);
    last.text = `${last.text}${needsSpace ? ' ' : ''}${text}`;
    if (last.replyTimeMs === undefined && replyTimeMs !== undefined) {
      last.replyTimeMs = replyTimeMs;
    }
    return;
  }
  const entry: TranscriptItem = { speaker, text: text.trimStart(), atMs };
  if (replyTimeMs !== undefined) entry.replyTimeMs = replyTimeMs;
  list.push(entry);
}

function isQuotaError(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('limit exceeded') ||
    lower.includes('billing')
  );
}

function isNonRecoverableClose(code: number, reason: string): boolean {
  if (code === 1000 || code === 1005 || code === 1007 || code === 1008) return true;
  const lower = reason.toLowerCase();
  return (
    isQuotaError(reason) ||
    lower.includes('api_key') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('permission')
  );
}

function classifyProviderError(err: unknown): {
  code: LiveErrorCode;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (isQuotaError(raw)) {
    return {
      code: 'rate_limited',
      message:
        'Free Gemini API quota is exhausted or rate-limited. Wait a minute or check your Gemini quota, then click Try again.',
    };
  }
  if (lower.includes('api_key') || lower.includes('401') || lower.includes('403') || lower.includes('permission')) {
    return {
      code: 'missing_key',
      message: 'Voice service could not authenticate with Gemini. Please check the server GEMINI_API_KEY configuration.',
    };
  }
  return {
    code: 'provider_error',
    message: 'Could not connect to Aria right now. Please try starting the call again.',
  };
}

export function attachLiveSession(ws: WebSocket): void {
  const liveAi = getLiveAiClient();

  if (!liveAi) {
    sendJson(ws, {
      type: 'error',
      code: 'missing_key',
      message: 'Server GEMINI_API_KEY is missing. Add it to your environment secrets to start a live voice call.',
      recoverable: true,
    });
    ws.close(1011, 'missing_api_key');
    return;
  }

  let callId = `CALL-${String(crypto.randomInt(1, 9999)).padStart(4, '0')}`;
  const startedAtMs = Date.now();
  const startedAtIso = new Date(startedAtMs).toISOString();

  let currentSettings: ManagerSettings = createDefaultSettings(startedAtIso);
  let closed = false;
  let finalized = false;
  let session: LiveSessionHandle | null = null;
  let sessionReady = false;
  let greeted = false;
  let ariaSpeaking = false;
  let lastActivityAt = Date.now();
  let silenceStage: 0 | 1 | 2 = 0;
  let goodbyeFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  let reconnecting = false;
  let turnBoundary = false;
  let callerWasSpeaking = false;
  let lastCallerSpeechEndAt = Date.now();
  let awaitingAriaAudio = false;
  let pendingAriaReplyMs: number | undefined = undefined;

  const toolCtx: CallToolContext = {
    verifiedOrderIds: new Set<string>(),
  };

  const transcript: TranscriptItem[] = [];
  const policyTraces: PolicyTrace[] = [];
  const toolsUsed: string[] = [];
  let activeOrderId: string | null = null;
  let orderCancelled = false;
  let handoffNote: HandoffNote | null = null;

  const finalizeCall = async (
    endReason: 'caller_ended' | 'silence_timeout' | 'provider_error'
  ) => {
    if (finalized) return;
    finalized = true;

    const endedAtMs = Date.now();
    const endedAtIso = new Date(endedAtMs).toISOString();
    const durationSec = Math.max(0, Math.round((endedAtMs - startedAtMs) / 1000));

    let savedRecord = null;
    if (transcript.length > 0 || toolsUsed.length > 0) {
      try {
        const record = await buildCallRecord({
          callId,
          startedAtIso,
          endedAtIso,
          durationSec,
          endReason,
          orderId: activeOrderId,
          customerVerified: toolCtx.verifiedOrderIds.size > 0,
          orderCancelled,
          toolsUsed,
          handedOffToHuman: Boolean(handoffNote),
          voiceSettings: {
            speed: currentSettings.speed,
            tone: currentSettings.tone,
            reply_length: currentSettings.reply_length,
          },
          transcript,
          policyTraces,
          handoffNote,
        });
        savedRecord = await saveCallRecord(record);
      } catch (err) {
        console.error(`[live:${callId}] Failed saving call record:`, err);
      }
    }

    sendJson(ws, { type: 'call_ended', reason: endReason, record: savedRecord });

    // Score finished calls asynchronously (Option C) so hang-up stays instant.
    if (savedRecord && savedRecord.transcript.length >= 2) {
      void scoreCallRecord(savedRecord)
        .then(async (qualityScore) => {
          const scored = { ...savedRecord, quality_score: qualityScore };
          await saveCallRecord(scored);
          sendJson(ws, { type: 'call_scored', callId, qualityScore });
        })
        .catch((err) => {
          console.error(`[live:${callId}] Quality score failed:`, err);
        });
    }
  };

  const cleanup = (endReason: 'caller_ended' | 'silence_timeout' | 'provider_error' = 'caller_ended') => {
    if (closed) return;
    closed = true;
    clearInterval(silenceTimer);
    if (goodbyeFallbackTimer) clearTimeout(goodbyeFallbackTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try {
      session?.close();
    } catch {
      // Session may already be tearing down after an upstream close.
    }
    session = null;
    void finalizeCall(endReason);
  };

  // Monitor caller silence only when Aria has finished speaking so long replies
  // never falsely trigger an 8-second check-in.
  const silenceTimer = setInterval(() => {
    if (closed || !sessionReady || !session || ariaSpeaking) return;
    const quietMs = Date.now() - lastActivityAt;
    if (quietMs < SILENCE_MS) return;

    const atMs = Date.now() - startedAtMs;
    if (silenceStage === 0) {
      silenceStage = 1;
      lastActivityAt = Date.now();
      sendJson(ws, { type: 'silence_checkin', atMs });
      try {
        session.sendRealtimeInput({
          text: 'The caller has been silent for 8 seconds. Check in warmly once to ask if they are still there or need help with anything else.',
        });
      } catch {
        // Ignore if closing.
      }
    } else if (silenceStage === 1) {
      silenceStage = 2;
      lastActivityAt = Date.now();
      sendJson(ws, { type: 'silence_ending', atMs });
      try {
        session.sendRealtimeInput({
          text: 'The caller is still silent after your check-in. Say one brief, polite goodbye and invite them to call back anytime.',
        });
      } catch {
        cleanup('silence_timeout');
        if (ws.readyState === ws.OPEN) ws.close(1000);
        return;
      }
      goodbyeFallbackTimer = setTimeout(() => {
        cleanup('silence_timeout');
        if (ws.readyState === ws.OPEN) ws.close(1000);
      }, GOODBYE_MAX_WAIT_MS);
    }
  }, 1000);

  const buildResumePrompt = (): string => {
    const recent = transcript
      .slice(-8)
      .map((t) => `${t.speaker === 'aria' ? 'Aria' : 'Caller'}: ${t.text}`)
      .join('\n');
    const verifiedList = Array.from(toolCtx.verifiedOrderIds).join(', ') || 'None';
    return `${buildSystemPrompt(currentSettings)}

Ongoing call recovery context (the voice line reconnected seamlessly — do NOT repeat the welcome greeting):
- Verified orders in this call: ${verifiedList}
- Active order ID: ${activeOrderId ?? 'None'}
- Order already cancelled: ${orderCancelled ? 'Yes' : 'No'}
- Recent transcript:
${recent || '(none yet)'}`;
  };

  let sessionPromise: Promise<LiveSessionHandle | null> = Promise.resolve(null);

  const connectGemini = async (isResume: boolean): Promise<LiveSessionHandle | null> => {
    if (closed) return null;

    let connected!: LiveSessionHandle;
    connected = await liveAi.live.connect({
      model: LIVE_MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: currentSettings.voice },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: ARIA_TOOL_DECLARATIONS }],
        systemInstruction: isResume ? buildResumePrompt() : buildSystemPrompt(currentSettings),
      },
      callbacks: {
        onopen: () => {
          sessionReady = true;
          reconnecting = false;
          reconnectAttempts = 0;
          lastActivityAt = Date.now();
          if (!isResume) {
            lastCallerSpeechEndAt = Date.now();
            awaitingAriaAudio = true;
          }
          sendJson(ws, {
            type: 'ready',
            callId,
            model: LIVE_MODEL,
            voiceName: currentSettings.voice,
            settings: currentSettings,
          });
        },
        onmessage: (message: LiveServerMessage) => {
          // Ignore stale callbacks from a superseded Gemini session after reconnect.
          if (closed || (session && session !== connected)) return;
          const nowMs = Date.now() - startedAtMs;
          const content = message.serverContent;

          if (content?.inputTranscription?.text) {
            lastActivityAt = Date.now();
            silenceStage = 0;
            appendTurn(transcript, 'caller', content.inputTranscription.text, nowMs, turnBoundary);
            turnBoundary = false;
            sendJson(ws, {
              type: 'transcript',
              speaker: 'caller',
              text: content.inputTranscription.text,
              atMs: nowMs,
            });
          }

          if (content?.outputTranscription?.text) {
            const replyMs = pendingAriaReplyMs;
            pendingAriaReplyMs = undefined;
            appendTurn(transcript, 'aria', content.outputTranscription.text, nowMs, turnBoundary, replyMs);
            turnBoundary = false;
            sendJson(ws, {
              type: 'transcript',
              speaker: 'aria',
              text: content.outputTranscription.text,
              atMs: nowMs,
            });
          }

          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              if (awaitingAriaAudio) {
                pendingAriaReplyMs = Math.max(0, Date.now() - lastCallerSpeechEndAt);
                awaitingAriaAudio = false;
              }
              ariaSpeaking = true;
              sendJson(ws, {
                type: 'audio',
                data: part.inlineData.data,
                sampleRate: 24000,
              });
            }
          }

          const functionCalls = message.toolCall?.functionCalls ?? [];
          if (functionCalls.length > 0) {
            lastActivityAt = Date.now();
            void Promise.all(
              functionCalls.map(async (call) => {
                const name = call.name ?? '';
                toolsUsed.push(name);
                const args = (call.args ?? {}) as Record<string, unknown>;
                const result = await executeToolCall(name, args, toolCtx, Date.now() - startedAtMs);

                policyTraces.push(result.trace);
                sendJson(ws, { type: 'policy_trace', trace: result.trace });

                if (result.verifiedOrder) {
                  activeOrderId = result.verifiedOrder.order_id;
                  sendJson(ws, { type: 'order_verified', order: result.verifiedOrder });
                }
                if (result.updatedOrder) {
                  activeOrderId = result.updatedOrder.order_id;
                  orderCancelled = true;
                  sendJson(ws, { type: 'order_updated', order: result.updatedOrder });
                }
                if (result.handoffNote) {
                  handoffNote = result.handoffNote;
                  if (!activeOrderId && result.handoffNote.order_id) {
                    activeOrderId = result.handoffNote.order_id;
                  }
                  sendJson(ws, { type: 'handoff_note', note: result.handoffNote });
                }

                return {
                  id: call.id,
                  name: call.name,
                  response: result.response,
                };
              })
            ).then((functionResponses) => {
              if (!closed && session) {
                session.sendToolResponse({ functionResponses });
              }
            });
          }

          if (content?.interrupted) {
            ariaSpeaking = false;
            awaitingAriaAudio = false;
            pendingAriaReplyMs = undefined;
            lastActivityAt = Date.now();
            silenceStage = 0;
            turnBoundary = true;
            sendJson(ws, { type: 'interrupted', atMs: nowMs });
          }

          if (content?.turnComplete) {
            ariaSpeaking = false;
            lastActivityAt = Date.now();
            turnBoundary = true;
            sendJson(ws, { type: 'turn_complete', atMs: nowMs });

            if (silenceStage === 2) {
              if (goodbyeFallbackTimer) clearTimeout(goodbyeFallbackTimer);
              setTimeout(() => {
                cleanup('silence_timeout');
                if (ws.readyState === ws.OPEN) ws.close(1000);
              }, 1200);
            }
          }
        },
        onerror: (event: ErrorEvent) => {
          if (closed || (session && session !== connected)) return;
          const classified = classifyProviderError(event.error ?? event.message);
          console.error(`[live:${callId}] Gemini error:`, event.message);
          if (classified.code === 'provider_error' && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            scheduleReconnect(event.message || 'Upstream voice error');
            return;
          }
          sendJson(ws, {
            type: 'error',
            code: classified.code,
            message: classified.message,
            recoverable: true,
          });
          cleanup('provider_error');
        },
        onclose: (event: CloseEvent) => {
          if (closed || (session && session !== connected)) return;
          console.info(`[live:${callId}] Gemini closed (${event.code}): ${event.reason}`);
          if (event.code === 1000 || event.code === 1005) {
            cleanup(silenceStage === 2 ? 'silence_timeout' : 'caller_ended');
            if (ws.readyState === ws.OPEN) ws.close(1000);
            return;
          }

          if (!isNonRecoverableClose(event.code, event.reason ?? '') && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            scheduleReconnect(event.reason ?? '');
            return;
          }

          const classified = classifyProviderError(event.reason);
          sendJson(ws, {
            type: 'error',
            code: event.reason ? classified.code : 'session_closed',
            message: event.reason
              ? classified.message
              : 'The voice session ended unexpectedly. Click Start call to reconnect.',
            recoverable: true,
          });
          cleanup('provider_error');
          if (ws.readyState === ws.OPEN) ws.close(1000);
        },
      },
    });

    session = connected;
    if (closed) {
      connected.close();
      return null;
    }

    if (!isResume && !greeted) {
      greeted = true;
      connected.sendRealtimeInput({
        text: 'The caller just connected. Greet them briefly matching your tone and language setting, and ask how you can help.',
      });
    } else if (isResume) {
      connected.sendRealtimeInput({
        text: 'The voice connection briefly dropped and is now restored. Say one brief sentence like "Sorry, I am back — please go ahead" and continue naturally.',
      });
    }
    return connected;
  };

  const scheduleReconnect = (reason: string) => {
    if (closed || reconnecting) return;
    reconnecting = true;
    sessionReady = false;
    session = null;
    ariaSpeaking = false;
    reconnectAttempts += 1;
    console.info(`[live:${callId}] Reconnecting (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}): ${reason}`);
    sendJson(ws, {
      type: 'reconnecting',
      attempt: reconnectAttempts,
      maxAttempts: MAX_RECONNECT_ATTEMPTS,
    });

    reconnectTimer = setTimeout(() => {
      if (closed) return;
      sessionPromise = connectGemini(true).catch((err) => {
        console.error(`[live:${callId}] Reconnect failed:`, err);
        reconnecting = false;
        const classified = classifyProviderError(err);
        if (classified.code === 'provider_error' && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
          scheduleReconnect('retry');
          return null;
        }
        sendJson(ws, {
          type: 'error',
          code: classified.code,
          message: classified.message,
          recoverable: true,
        });
        cleanup('provider_error');
        if (ws.readyState === ws.OPEN) ws.close(1011);
        return null;
      });
    }, 800 * reconnectAttempts);
  };

  const initAndConnect = async (): Promise<LiveSessionHandle | null> => {
    try {
      const [allocatedId, savedSettings] = await Promise.all([
        allocateNextCallId().catch(() => callId),
        loadSettings().catch(() => currentSettings),
      ]);
      callId = allocatedId;
      currentSettings = savedSettings;
    } catch {
      // Proceed with safe defaults if storage is momentarily slow.
    }
    return connectGemini(false);
  };

  sessionPromise = initAndConnect().catch((err) => {
    console.error(`[live:${callId}] Failed to connect:`, err);
    const classified = classifyProviderError(err);
    sendJson(ws, {
      type: 'error',
      code: classified.code,
      message: classified.message,
      recoverable: true,
    });
    cleanup('provider_error');
    if (ws.readyState === ws.OPEN) ws.close(1011);
    return null;
  });

  ws.on('message', (raw) => {
    let msg: ClientToServerMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientToServerMessage;
    } catch {
      return;
    }

    if (msg.type === 'end') {
      cleanup('caller_ended');
      if (ws.readyState === ws.OPEN) ws.close(1000);
      return;
    }

    if (msg.type === 'settings_update' && msg.settings) {
      const merged = sanitizeSettings({
        ...currentSettings,
        ...msg.settings,
        // Voice stays locked for the active live connection ("Applies from next call").
        voice: currentSettings.voice,
      });
      currentSettings = merged;
      const applyUpdate = (active: LiveSessionHandle | null) => {
        if (!active || closed) return;
        try {
          active.sendContextUpdate({
            systemInstruction: buildSystemPrompt(currentSettings),
          });
          sendJson(ws, { type: 'settings_applied', settings: currentSettings });
        } catch (err) {
          console.error(`[live:${callId}] sendContextUpdate failed:`, err);
        }
      };
      if (session) {
        applyUpdate(session);
      } else {
        void sessionPromise.then(applyUpdate);
      }
      return;
    }

    if (msg.type === 'audio_stream_end') {
      const sendEnd = (active: LiveSessionHandle | null) => {
        if (!active || closed) return;
        try {
          active.sendRealtimeInput({ audioStreamEnd: true });
        } catch (err) {
          console.error(`[live:${callId}] Failed sending audioStreamEnd:`, err);
        }
      };
      if (session) {
        sendEnd(session);
      } else {
        void sessionPromise.then(sendEnd);
      }
      return;
    }

    if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
      // Only real caller speech resets the 8s silence countdown so continuous
      // ambient/silence frames for Gemini VAD never disable silence check-in.
      const isSpeaking = msg.speaking !== false;
      if (isSpeaking) {
        lastActivityAt = Date.now();
        silenceStage = 0;
        callerWasSpeaking = true;
      } else if (callerWasSpeaking) {
        callerWasSpeaking = false;
        lastCallerSpeechEndAt = Date.now();
        awaitingAriaAudio = true;
      }

      const sendAudio = (active: LiveSessionHandle | null) => {
        if (!active || closed) return;
        try {
          active.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch (err) {
          console.error(`[live:${callId}] Failed forwarding audio:`, err);
        }
      };

      if (session) {
        sendAudio(session);
      } else {
        void sessionPromise.then(sendAudio);
      }
    }
  });

  ws.on('close', () => cleanup('caller_ended'));
  ws.on('error', () => cleanup('provider_error'));
}
