import { useEffect, useMemo, useRef } from 'react';
import { Check, ShieldAlert } from 'lucide-react';
import { classifyLatency, formatLatency, formatTimestamp } from '../audio/pcmCodec';
import type { CallPhase, PolicyTrace, TranscriptEntry } from '../types';
import { DamaskRose } from './BotanicalMarks';

interface TranscriptProps {
  entries: TranscriptEntry[];
  traces: PolicyTrace[];
  phase: CallPhase;
}

type TimelineItem =
  | { kind: 'turn'; id: string; atMs: number; entry: TranscriptEntry }
  | { kind: 'trace'; id: string; atMs: number; trace: PolicyTrace };

export function Transcript({ entries, traces, phase }: TranscriptProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const timeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [
      ...entries.map((entry) => ({
        kind: 'turn' as const,
        id: entry.id,
        atMs: entry.atMs,
        entry,
      })),
      ...traces.map((trace, index) => ({
        kind: 'trace' as const,
        id: `trace-${trace.tool}-${trace.atMs}-${index}`,
        atMs: trace.atMs,
        trace,
      })),
    ];
    items.sort((a, b) => a.atMs - b.atMs);
    return items;
  }, [entries, traces]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [timeline]);

  return (
    <section
      aria-label="Conversation record"
      className="flex flex-col bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] h-[420px] lg:h-[calc(100vh-14rem)] min-h-[380px] max-h-[660px] transition-colors duration-300"
    >
      <div className="flex items-baseline justify-between gap-3 px-6 py-4 border-b border-[var(--border-hairline)]">
        <h2 className="font-display text-xl font-normal tracking-[-0.01em] text-[var(--ink-primary)]">
          Conversation record
        </h2>
        <span className="text-xs tracking-[0.04em] text-[var(--ink-muted)] tabular-nums">
          {entries.length === 0
            ? 'Awaiting call'
            : `${entries.length} ${entries.length === 1 ? 'turn' : 'turns'}`}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
        {timeline.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <DamaskRose className="w-[78px] h-[78px] opacity-28 mb-2" />
            <p className="font-display text-[22px] leading-snug text-[var(--ink-primary)]">
              Speak naturally when connected
            </p>
            <p className="mt-2 text-sm text-[var(--ink-secondary)] max-w-xs leading-relaxed">
              Ask about orders (for example ORD-103, last four digits 1177), returns, shipping, or cancellations.
            </p>
            {phase === 'connecting' && (
              <p className="mt-4 text-xs tracking-[0.04em] text-[var(--accent-amber-ink)]">
                Opening voice line…
              </p>
            )}
          </div>
        ) : (
          timeline.map((item) => {
            if (item.kind === 'trace') {
              const { trace } = item;
              return (
                <div
                  key={item.id}
                  className={`border-y py-2.5 px-3 text-xs leading-relaxed rounded-[2px] ${
                    trace.allowed
                      ? 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]/65 text-[var(--ink-secondary)]'
                      : 'border-[var(--border-alert)] bg-[var(--accent-alert)]/8 text-[var(--accent-alert-ink)]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-medium">
                    {trace.allowed ? (
                      <Check
                        className="w-3.5 h-3.5 text-[var(--ink-primary)] shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldAlert
                        className="w-3.5 h-3.5 text-[var(--accent-alert-ink)] shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                    )}
                    <span className="tracking-[0.02em]">
                      Rule check · {trace.rule}
                    </span>
                    <span className="ml-auto font-normal text-[var(--ink-muted)] tabular-nums">
                      {formatTimestamp(trace.atMs)}
                    </span>
                  </div>
                  <p className="mt-1 pl-[22px]">{trace.reason}</p>
                </div>
              );
            }

            const { entry } = item;
            const isAria = entry.speaker === 'aria';
            const speedBand =
              entry.replyTimeMs !== undefined
                ? classifyLatency(entry.replyTimeMs)
                : null;

            return (
              <article
                key={item.id}
                className="border-b border-[var(--border-hairline)] pb-4 last:border-b-0 last:pb-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <span
                      className={`text-[11px] font-medium uppercase tracking-[0.14em] ${
                        isAria ? 'text-[var(--accent-amber-ink)]' : 'text-[var(--ink-primary)]'
                      }`}
                    >
                      {isAria ? 'Aria' : 'Caller'}
                    </span>
                    <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                      {formatTimestamp(entry.atMs)}
                    </span>
                  </div>

                  {isAria && entry.replyTimeMs !== undefined && (
                    <span
                      className={`text-xs tabular-nums ${
                        speedBand === 'fast'
                          ? 'text-[var(--ink-muted)]'
                          : speedBand === 'ok'
                          ? 'text-[var(--accent-amber-ink)]'
                          : 'text-[var(--accent-alert-ink)]'
                      }`}
                    >
                      reply {formatLatency(entry.replyTimeMs)}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-[15px] leading-[1.65] text-[var(--ink-primary)]">
                  {entry.text}
                </p>
              </article>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </section>
  );
}
