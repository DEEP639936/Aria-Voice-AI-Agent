import { useCallback, useEffect, useRef, useState } from 'react';
import { startMicCapture, type MicCaptureHandle } from '../audio/micCapture';
import { PcmPlayer } from '../audio/pcmPlayer';
import type {
  AuraOrder,
  CallError,
  CallPhase,
  CallRecord,
  HandoffNote,
  ManagerSettings,
  PolicyTrace,
  QualityScore,
  ServerLiveMessage,
  TranscriptEntry,
} from '../types';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/live`;
}

function appendStreamingEntry(
  prev: TranscriptEntry[],
  speaker: 'caller' | 'aria',
  text: string,
  atMs: number,
  replyTimeMs?: number
): TranscriptEntry[] {
  if (!text) return prev;
  const last = prev[prev.length - 1];

  if (last && last.speaker === speaker) {
    const needsSpace =
      last.text.length > 0 &&
      !/\s$/.test(last.text) &&
      !/^[\s.,!?;:।]/.test(text);
    const updated: TranscriptEntry = {
      ...last,
      text: `${last.text}${needsSpace ? ' ' : ''}${text}`,
      replyTimeMs: last.replyTimeMs ?? replyTimeMs,
    };
    return [...prev.slice(0, -1), updated];
  }

  return [
    ...prev,
    {
      id: `${speaker}-${atMs}-${prev.length}`,
      speaker,
      text: text.trimStart(),
      atMs,
      replyTimeMs,
    },
  ];
}

interface UseCallSessionOptions {
  initialSpeed?: number;
  onOrderUpdated?: (order: AuraOrder) => void;
  onCallEnded?: (record: CallRecord) => void;
  onCallScored?: (callId: string, qualityScore: QualityScore) => void;
}

export function useCallSession(options: UseCallSessionOptions = {}) {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [callId, setCallId] = useState<string | null>(null);
  const [voiceName, setVoiceName] = useState<string>('Zephyr');
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [policyTraces, setPolicyTraces] = useState<PolicyTrace[]>([]);
  const [verifiedOrder, setVerifiedOrder] = useState<AuraOrder | null>(null);
  const [handoffNote, setHandoffNote] = useState<HandoffNote | null>(null);
  const [lastCallRecord, setLastCallRecord] = useState<CallRecord | null>(null);
  const [silenceNotice, setSilenceNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [lastReplyMs, setLastReplyMs] = useState<number | null>(null);
  const [error, setError] = useState<CallError | null>(null);

  const callerLevelRef = useRef(0);
  const ariaLevelRef = useRef(0);
  const speedRef = useRef(options.initialSpeed ?? 1.0);
  const onOrderUpdatedRef = useRef(options.onOrderUpdated);
  const onCallEndedRef = useRef(options.onCallEnded);
  const onCallScoredRef = useRef(options.onCallScored);

  useEffect(() => {
    speedRef.current = options.initialSpeed ?? 1.0;
    playerRef.current?.setSpeed(speedRef.current);
  }, [options.initialSpeed]);

  useEffect(() => {
    onOrderUpdatedRef.current = options.onOrderUpdated;
    onCallEndedRef.current = options.onCallEnded;
    onCallScoredRef.current = options.onCallScored;
  }, [options.onOrderUpdated, options.onCallEnded, options.onCallScored]);

  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicCaptureHandle | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const callStartedAtRef = useRef<number>(0);
  const lastCallerSpeechEndRef = useRef<number | null>(null);
  const awaitingFirstAudioRef = useRef<boolean>(false);
  const pendingReplyMsRef = useRef<number | undefined>(undefined);
  const userEndedRef = useRef<boolean>(false);
  const currentAriaPlayingRef = useRef<boolean>(false);
  const turnBoundaryRef = useRef<boolean>(false);
  const startingRef = useRef<boolean>(false);
  const callTokenRef = useRef<number>(0);

  const teardownMedia = useCallback(() => {
    micRef.current?.stop();
    micRef.current = null;
    playerRef.current?.dispose();
    playerRef.current = null;
    callerLevelRef.current = 0;
    ariaLevelRef.current = 0;
    currentAriaPlayingRef.current = false;
  }, []);

  const applyLiveSettings = useCallback((settings: Partial<ManagerSettings>) => {
    if (typeof settings.speed === 'number') {
      speedRef.current = settings.speed;
      playerRef.current?.setSpeed(settings.speed);
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'settings_update', settings }));
    }
  }, []);

  const endCall = useCallback(() => {
    userEndedRef.current = true;
    startingRef.current = false;
    // Bump token so any in-flight startMicCapture releases its tracks immediately.
    callTokenRef.current += 1;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'end' }));
      } catch {
        // Ignore send errors while closing.
      }
      // Give the server a brief window to deliver call_ended before tearing down.
      window.setTimeout(() => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          ws.close(1000);
        }
      }, 2500);
    } else if (ws) {
      wsRef.current = null;
      ws.close();
    }
    teardownMedia();
    setMuted(false);
    setSilenceNotice(null);
    setPhase((prev) => (prev === 'idle' || prev === 'error' ? prev : 'ended'));
  }, [teardownMedia]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      micRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setPhase('idle');
  }, []);

  const syncOrderReset = useCallback((orders: AuraOrder[]) => {
    setVerifiedOrder((prev) => {
      if (!prev) return null;
      return orders.find((o) => o.order_id === prev.order_id) ?? null;
    });
  }, []);

  const startCall = useCallback(async () => {
    // Prevent rapid double-clicks from opening duplicate mics or WebSockets.
    if (startingRef.current || wsRef.current) return;
    startingRef.current = true;
    const myToken = callTokenRef.current + 1;
    callTokenRef.current = myToken;

    userEndedRef.current = false;
    setError(null);
    setTranscript([]);
    setPolicyTraces([]);
    setVerifiedOrder(null);
    setHandoffNote(null);
    setLastCallRecord(null);
    setSilenceNotice(null);
    setLastReplyMs(null);
    setCallId(null);
    setMuted(false);
    setPhase('connecting');
    callStartedAtRef.current = performance.now();
    lastCallerSpeechEndRef.current = null;
    awaitingFirstAudioRef.current = false;
    pendingReplyMsRef.current = undefined;
    turnBoundaryRef.current = false;

    const player = new PcmPlayer(
      {
        onLevel: (lvl) => {
          ariaLevelRef.current = lvl;
        },
        onPlaybackChange: (playing) => {
          currentAriaPlayingRef.current = playing;
          setPhase((prev) => {
            if (prev === 'error' || prev === 'ended' || prev === 'idle') return prev;
            return playing ? 'speaking' : 'listening';
          });
        },
      },
      speedRef.current
    );
    playerRef.current = player;
    await player.resume();

    let mic: MicCaptureHandle;
    try {
      mic = await startMicCapture({
        onAudioChunk: (base64Pcm16k, speaking) => {
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'audio', data: base64Pcm16k, speaking }));
          }
        },
        onStreamEnd: () => {
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'audio_stream_end' }));
          }
        },
        isAriaSpeaking: () => currentAriaPlayingRef.current,
        onLevel: (lvl) => {
          callerLevelRef.current = lvl;
        },
        onSpeechStart: () => {
          setSilenceNotice(null);
          awaitingFirstAudioRef.current = false;
          turnBoundaryRef.current = true;
          if (!currentAriaPlayingRef.current) {
            setPhase((prev) =>
              prev === 'error' || prev === 'ended' || prev === 'idle' ? prev : 'listening'
            );
          }
        },
        onSpeechEnd: (lastLoudPerfMs) => {
          lastCallerSpeechEndRef.current = lastLoudPerfMs;
          awaitingFirstAudioRef.current = true;
          if (!currentAriaPlayingRef.current) {
            setPhase((prev) => (prev === 'listening' ? 'thinking' : prev));
          }
        },
      });
      // If End Call fired while the browser mic prompt was open, release immediately.
      if (callTokenRef.current !== myToken || userEndedRef.current) {
        mic.stop();
        player.dispose();
        startingRef.current = false;
        return;
      }
      micRef.current = mic;
    } catch (err) {
      startingRef.current = false;
      if (callTokenRef.current !== myToken) return;
      teardownMedia();
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError({
          code: 'mic_denied',
          message:
            'Microphone access is blocked. Allow microphone permission in your browser bar and click Try Again.',
        });
      } else {
        setError({
          code: 'mic_unavailable',
          message:
            'No working microphone was detected. Check your input device and click Try Again.',
        });
      }
      setPhase('error');
      return;
    }

    if (callTokenRef.current !== myToken || userEndedRef.current) {
      startingRef.current = false;
      teardownMedia();
      return;
    }

    const ws = new WebSocket(buildWsUrl());
    wsRef.current = ws;
    startingRef.current = false;

    ws.onmessage = (event) => {
      let msg: ServerLiveMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerLiveMessage;
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        setCallId(msg.callId);
        setVoiceName(msg.voiceName);
        setSilenceNotice(null);
        speedRef.current = msg.settings.speed;
        playerRef.current?.setSpeed(msg.settings.speed);
        setPhase('thinking');
        lastCallerSpeechEndRef.current = callStartedAtRef.current;
        awaitingFirstAudioRef.current = true;
        return;
      }

      if (msg.type === 'reconnecting') {
        playerRef.current?.interrupt();
        setSilenceNotice(
          `Connection interrupted — reconnecting (${msg.attempt}/${msg.maxAttempts}) while keeping your call…`
        );
        setPhase('connecting');
        return;
      }

      if (msg.type === 'audio') {
        if (awaitingFirstAudioRef.current && lastCallerSpeechEndRef.current !== null) {
          const measured = Math.max(
            0,
            Math.round(performance.now() - lastCallerSpeechEndRef.current)
          );
          setLastReplyMs(measured);
          pendingReplyMsRef.current = measured;
          awaitingFirstAudioRef.current = false;
        }
        playerRef.current?.enqueue(msg.data);
        return;
      }

      if (msg.type === 'transcript') {
        const replyMs = msg.speaker === 'aria' ? pendingReplyMsRef.current : undefined;
        if (msg.speaker === 'aria' && replyMs !== undefined) {
          pendingReplyMsRef.current = undefined;
        }
        setTranscript((prev) => {
          const forceNew =
            turnBoundaryRef.current &&
            prev.length > 0 &&
            prev[prev.length - 1].speaker === msg.speaker;
          if (forceNew) {
            turnBoundaryRef.current = false;
            return [
              ...prev,
              {
                id: `${msg.speaker}-${msg.atMs}-${prev.length}`,
                speaker: msg.speaker,
                text: msg.text.trimStart(),
                atMs: msg.atMs,
                replyTimeMs: replyMs,
              },
            ];
          }
          turnBoundaryRef.current = false;
          return appendStreamingEntry(prev, msg.speaker, msg.text, msg.atMs, replyMs);
        });
        return;
      }

      if (msg.type === 'policy_trace') {
        setPolicyTraces((prev) => [...prev, msg.trace]);
        return;
      }

      if (msg.type === 'order_verified') {
        setVerifiedOrder(msg.order);
        return;
      }

      if (msg.type === 'order_updated') {
        setVerifiedOrder(msg.order);
        onOrderUpdatedRef.current?.(msg.order);
        return;
      }

      if (msg.type === 'handoff_note') {
        setHandoffNote(msg.note);
        return;
      }

      if (msg.type === 'silence_checkin') {
        setSilenceNotice('Quiet for 8 seconds — Aria is checking in once.');
        return;
      }

      if (msg.type === 'silence_ending') {
        setSilenceNotice('Still quiet — Aria is saying goodbye and ending the call.');
        return;
      }

      if (msg.type === 'interrupted') {
        playerRef.current?.interrupt();
        awaitingFirstAudioRef.current = false;
        pendingReplyMsRef.current = undefined;
        turnBoundaryRef.current = true;
        setPhase('interrupted');
        window.setTimeout(() => {
          setPhase((prev) => (prev === 'interrupted' ? 'listening' : prev));
        }, 420);
        return;
      }

      if (msg.type === 'turn_complete') {
        playerRef.current?.flushRemainder();
        turnBoundaryRef.current = true;
        return;
      }

      if (msg.type === 'call_ended') {
        setSilenceNotice(null);
        if (msg.record) {
          setLastCallRecord(msg.record);
          onCallEndedRef.current?.(msg.record);
        }
        teardownMedia();
        setPhase((prev) => (prev === 'error' ? 'error' : 'ended'));
        return;
      }

      if (msg.type === 'call_scored') {
        setLastCallRecord((prev) =>
          prev && prev.call_id === msg.callId
            ? { ...prev, quality_score: msg.qualityScore }
            : prev
        );
        onCallScoredRef.current?.(msg.callId, msg.qualityScore);
        return;
      }

      if (msg.type === 'error') {
        setError({ code: msg.code, message: msg.message });
        setPhase('error');
        teardownMedia();
      }
    };

    ws.onerror = () => {
      if (userEndedRef.current) return;
      setError({
        code: 'ws_dropped',
        message: 'Connection to the Aria voice server dropped. Click Try Again to reconnect.',
      });
      setPhase('error');
      teardownMedia();
    };

    ws.onclose = () => {
      if (wsRef.current === ws) wsRef.current = null;
      teardownMedia();
      setSilenceNotice(null);
      if (userEndedRef.current) {
        setPhase('ended');
      } else {
        setPhase((prev) => (prev === 'error' ? 'error' : 'ended'));
      }
    };
  }, [teardownMedia]);

  useEffect(() => {
    return () => {
      userEndedRef.current = true;
      wsRef.current?.close();
      teardownMedia();
    };
  }, [teardownMedia]);

  return {
    phase,
    callId,
    voiceName,
    transcript,
    policyTraces,
    verifiedOrder,
    handoffNote,
    lastCallRecord,
    silenceNotice,
    muted,
    lastReplyMs,
    error,
    callerLevelRef,
    ariaLevelRef,
    startCall,
    endCall,
    toggleMute,
    clearError,
    syncOrderReset,
    applyLiveSettings,
  };
}
