import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import type { RefObject } from 'react';
import { classifyLatency, formatLatency } from '../audio/pcmCodec';
import type { CallError, CallPhase } from '../types';
import { GreenTeaLeaf } from './BotanicalMarks';
import { ErrorBanner } from './ErrorBanner';
import { SerumDrop } from './SerumDrop';

interface CallStageProps {
  phase: CallPhase;
  callId: string | null;
  muted: boolean;
  lastReplyMs: number | null;
  silenceNotice?: string | null;
  error: CallError | null;
  callerLevelRef: RefObject<number>;
  ariaLevelRef: RefObject<number>;
  onStartCall: () => void;
  onEndCall: () => void;
  onToggleMute: () => void;
  onDismissError: () => void;
}

const PHASE_COPY: Record<CallPhase, { label: string; hint: string }> = {
  idle: {
    label: 'Ready to speak with Aria',
    hint: 'Start a live call in English, Hindi, or Hinglish.',
  },
  connecting: {
    label: 'Connecting…',
    hint: 'Preparing your microphone and live voice session.',
  },
  listening: {
    label: 'Listening',
    hint: 'Speak anytime — Aria pauses when you interrupt.',
  },
  thinking: {
    label: 'Thinking…',
    hint: 'Preparing the next spoken reply.',
  },
  speaking: {
    label: 'Aria is speaking',
    hint: 'You can speak over her to interrupt naturally.',
  },
  interrupted: {
    label: 'Interrupted',
    hint: 'Stopping playback and listening to you.',
  },
  ended: {
    label: 'Call ended',
    hint: 'Start a new call whenever you are ready.',
  },
  error: {
    label: 'Unable to continue call',
    hint: 'Review the note below to reconnect.',
  },
};

export function CallStage({
  phase,
  callId,
  muted,
  lastReplyMs,
  silenceNotice,
  error,
  callerLevelRef,
  ariaLevelRef,
  onStartCall,
  onEndCall,
  onToggleMute,
  onDismissError,
}: CallStageProps) {
  const isActive =
    phase === 'connecting' ||
    phase === 'listening' ||
    phase === 'thinking' ||
    phase === 'speaking' ||
    phase === 'interrupted';

  const status = PHASE_COPY[phase];
  const speedBand = lastReplyMs !== null ? classifyLatency(lastReplyMs) : null;

  return (
    <section
      aria-label="Voice call stage"
      className="relative flex flex-col items-center justify-center text-center py-4 sm:py-8 px-2 sm:px-4 overflow-hidden"
    >
      {/* Subtle botanical sprig grounding the left margin on desktop */}
      <GreenTeaLeaf className="hidden xl:block absolute -left-8 top-4 w-[132px] opacity-20 dark:opacity-15 -rotate-12" />

      <SerumDrop
        phase={phase}
        callerLevelRef={callerLevelRef}
        ariaLevelRef={ariaLevelRef}
      />

      <div className="mt-1 min-h-[78px]" aria-live="polite">
        <h1 className="font-display text-[32px] sm:text-[42px] leading-[1.12] font-normal tracking-[-0.015em] text-[var(--ink-primary)]">
          {muted && isActive ? 'Microphone muted' : status.label}
        </h1>
        <p className="mt-2.5 text-sm text-[var(--ink-secondary)] max-w-sm mx-auto leading-relaxed">
          {muted && isActive
            ? 'Unmute to let Aria hear you again.'
            : status.hint}
        </p>
        {silenceNotice && (
          <p className="mt-2 text-xs text-[var(--accent-amber-ink)] max-w-sm mx-auto">
            {silenceNotice}
          </p>
        )}
      </div>

      {/* Measured reply-time strip aligned to the < 1.5s goal */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-[var(--ink-secondary)] border-y border-[var(--border-hairline)] py-2.5 px-5">
        <div className="flex items-baseline gap-2">
          <span className="text-xs uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Reply time
          </span>
          <span
            className={`font-medium tabular-nums ${
              lastReplyMs === null
                ? 'text-[var(--ink-muted)]'
                : speedBand === 'fast'
                ? 'text-[var(--ink-primary)]'
                : speedBand === 'ok'
                ? 'text-[var(--accent-amber-ink)]'
                : 'text-[var(--accent-alert-ink)]'
            }`}
          >
            {lastReplyMs !== null ? formatLatency(lastReplyMs) : '—'}
          </span>
        </div>
        <span className="h-3.5 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
        <div className="flex items-baseline gap-2">
          <span className="text-xs uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Target
          </span>
          <span className="tabular-nums text-[var(--ink-primary)]">&lt; 1.50 s</span>
        </div>
        {callId && (
          <>
            <span className="hidden sm:inline-block h-3.5 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
            <span className="hidden sm:inline-block text-xs tabular-nums tracking-[0.04em] text-[var(--ink-muted)]">
              {callId}
            </span>
          </>
        )}
      </div>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        {!isActive ? (
          <button
            type="button"
            onClick={onStartCall}
            className="inline-flex items-center justify-center gap-2.5 min-h-[46px] bg-[var(--accent-bottle)] text-[var(--ink-on-accent)] px-8 py-3 text-sm font-medium tracking-[0.02em] rounded-[2px] hover:bg-[var(--accent-bottle-hover)] transition-colors cursor-pointer"
          >
            <Phone className="w-4 h-4" strokeWidth={1.45} aria-hidden="true" />
            Start call
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={muted}
              className={`inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-3 text-sm font-medium rounded-[2px] border transition-colors cursor-pointer ${
                muted
                  ? 'border-[var(--border-amber)] bg-[var(--accent-amber)]/15 text-[var(--ink-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-paper)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {muted ? (
                <>
                  <MicOff className="w-4 h-4" strokeWidth={1.4} aria-hidden="true" />
                  Unmute
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" strokeWidth={1.4} aria-hidden="true" />
                  Mute
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onEndCall}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] bg-[var(--accent-alert)] text-white px-6 py-3 text-sm font-medium tracking-[0.02em] rounded-[2px] hover:opacity-92 transition-opacity cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" strokeWidth={1.4} aria-hidden="true" />
              End call
            </button>
          </>
        )}
      </div>

      {error && (
        <div className="mt-6 w-full flex justify-center">
          <ErrorBanner
            error={error}
            onRetry={onStartCall}
            onDismiss={onDismissError}
          />
        </div>
      )}
    </section>
  );
}
