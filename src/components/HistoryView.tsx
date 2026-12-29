import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, ShieldAlert, Sparkles } from 'lucide-react';
import { classifyLatency, formatLatency, formatTimestamp } from '../audio/pcmCodec';
import type { CallRecord, PolicyTrace } from '../types';
import { DamaskRose } from './BotanicalMarks';
import { HandoffNoteCard } from './HandoffNote';

type ReplayItem =
  | {
      kind: 'turn';
      key: string;
      atMs: number;
      speaker: 'caller' | 'aria';
      text: string;
      replyTimeMs?: number;
    }
  | {
      kind: 'trace';
      key: string;
      atMs: number;
      trace: PolicyTrace;
    };

interface HistoryViewProps {
  calls: CallRecord[];
  loading: boolean;
  error: string | null;
  onScoreCall: (callId: string) => Promise<void>;
}

function formatRecordLabel(value: string): string {
  const cleaned = value.trim().replaceAll('_', ' ').toLowerCase();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : value;
}

function buildCorePdfJson(call: CallRecord) {
  return {
    call_id: call.call_id,
    customer_intent: call.customer_intent,
    order_id: call.order_id,
    customer_verified: call.customer_verified,
    resolution_status: call.resolution_status,
    tools_used: call.tools_used,
    handed_off_to_human: call.handed_off_to_human,
    language: call.language,
    customer_sentiment: call.customer_sentiment,
    voice_settings: call.voice_settings,
    call_summary: call.call_summary,
  };
}

export function HistoryView({ calls, loading, error, onScoreCall }: HistoryViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scoringId, setScoringId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const selected =
    calls.find((c) => c.call_id === selectedId) ?? calls[0] ?? null;

  const replayTimeline = useMemo<ReplayItem[]>(() => {
    if (!selected) return [];
    const items: ReplayItem[] = [
      ...(selected.transcript ?? []).map((item, idx) => ({
        kind: 'turn' as const,
        key: `turn-${idx}-${item.atMs}`,
        atMs: item.atMs,
        speaker: item.speaker,
        text: item.text,
        replyTimeMs: item.replyTimeMs,
      })),
      ...(selected.policy_traces ?? []).map((trace, idx) => ({
        kind: 'trace' as const,
        key: `trace-${idx}-${trace.atMs}-${trace.tool}`,
        atMs: trace.atMs,
        trace,
      })),
    ];
    items.sort((a, b) => a.atMs - b.atMs);
    return items;
  }, [selected]);

  const handleCopyJson = async (call: CallRecord) => {
    const json = JSON.stringify(buildCorePdfJson(call), null, 2);
    try {
      await navigator.clipboard.writeText(json);
      setCopiedId(call.call_id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard may be unavailable inside restricted iframes.
    }
  };

  const handleScore = async (callId: string) => {
    setScoringId(callId);
    setScoreError(null);
    try {
      await onScoreCall(callId);
    } catch {
      setScoreError('Could not run quality assessment right now.');
    } finally {
      setScoringId(null);
    }
  };

  return (
    <section aria-label="Call history" className="w-full">
      <div className="mb-8 flex items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-normal tracking-[-0.015em] text-[var(--ink-primary)]">
            Call history
          </h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            Finished calls, rule checks, replay timelines, and quality assessments.
          </p>
        </div>
        {calls.length > 0 && (
          <span className="text-xs uppercase tracking-[0.12em] text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
            {calls.length} {calls.length === 1 ? 'record' : 'records'}
          </span>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="text-sm text-[var(--accent-alert-ink)] border border-[var(--border-alert)] bg-[var(--surface-paper)] px-4 py-3 rounded-[2px] mb-5"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-6 items-start">
          <div className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] p-5 space-y-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2 pb-3 border-b border-[var(--border-hairline)] last:border-b-0 last:pb-0">
                <div className="aura-skeleton h-4 w-24" />
                <div className="aura-skeleton h-3 w-3/4" />
                <div className="aura-skeleton h-3 w-1/2" />
              </div>
            ))}
          </div>
          <div className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] p-6 space-y-4">
            <div className="aura-skeleton h-7 w-40" />
            <div className="aura-skeleton h-4 w-full" />
            <div className="aura-skeleton h-4 w-2/3" />
          </div>
        </div>
      ) : calls.length === 0 ? (
        <div className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] px-6 py-16 text-center">
          <DamaskRose className="w-20 h-20 opacity-28 mx-auto mb-2" />
          <p className="font-display text-2xl text-[var(--ink-primary)]">
            Quiet ledger awaiting its first call
          </p>
          <p className="mt-2 text-sm text-[var(--ink-secondary)] max-w-sm mx-auto leading-relaxed">
            Complete a voice call with Aria and its transcript, replay timeline, and AI quality score will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-8 items-start">
          {/* Editorial ledger list */}
          <div
            aria-label="Saved calls"
            className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] divide-y divide-[var(--border-hairline)] lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto transition-colors duration-300"
          >
            <div className="px-4 py-3 text-[11px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              Saved calls
            </div>
            {calls.map((call) => {
              const active = selected?.call_id === call.call_id;
              return (
                <button
                  key={call.call_id}
                  type="button"
                  onClick={() => {
                    setSelectedId(call.call_id);
                    setScoreError(null);
                  }}
                  aria-current={active ? 'true' : undefined}
                  className={`w-full text-left px-4 py-4 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--surface-subtle)]'
                      : 'hover:bg-[var(--surface-subtle)]/50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-base text-[var(--ink-primary)] tabular-nums">
                      {call.call_id}
                    </span>
                    <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                      {call.quality_score
                        ? `${call.quality_score.overall_score}/100`
                        : `${call.duration_sec}s`}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--ink-secondary)] truncate">
                    {call.order_id ? `${call.order_id} · ` : ''}
                    {formatRecordLabel(call.customer_intent)}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {formatRecordLabel(call.resolution_status)} · {call.language}
                  </p>
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="space-y-6 min-w-0">
              {/* Main editorial summary slip */}
              <article className="aura-label-rule bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] p-6 sm:p-7 transition-colors duration-300">
                <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border-hairline)] pb-4 pt-0.5">
                  <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-normal text-[var(--ink-primary)] tabular-nums">
                      {selected.call_id}
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)] mt-1 tabular-nums">
                      {new Date(selected.started_at).toLocaleString()} · {selected.duration_sec}s
                    </p>
                  </div>
                  <span className="text-xs font-medium uppercase tracking-[0.12em] text-[var(--ink-primary)]">
                    {formatRecordLabel(selected.resolution_status)}
                  </span>
                </div>

                <p className="mt-5 text-[15px] leading-[1.68] text-[var(--ink-primary)] max-w-prose">
                  {selected.call_summary}
                </p>

                <dl className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm border-t border-[var(--border-hairline)] pt-5">
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      Intent
                    </dt>
                    <dd className="mt-1 text-[var(--ink-primary)] font-medium">
                      {formatRecordLabel(selected.customer_intent)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      Order
                    </dt>
                    <dd className="mt-1 text-[var(--ink-primary)] tabular-nums">
                      {selected.order_id ?? 'None'}
                      {selected.customer_verified ? ' · verified' : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      Language
                    </dt>
                    <dd className="mt-1 text-[var(--ink-primary)]">{selected.language}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      Sentiment
                    </dt>
                    <dd className="mt-1 text-[var(--ink-primary)]">
                      {formatRecordLabel(selected.customer_sentiment)}
                    </dd>
                  </div>
                </dl>

                <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-t border-[var(--border-hairline)] pt-4">
                  <div>
                    <dt className="uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      Tools used
                    </dt>
                    <dd className="mt-1 text-[var(--ink-primary)]">
                      {selected.tools_used.length > 0
                        ? selected.tools_used.join(' · ')
                        : 'None'}
                    </dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      Voice settings
                    </dt>
                    <dd className="mt-1 text-[var(--ink-primary)] tabular-nums">
                      {selected.voice_settings.speed.toFixed(2)}× · {selected.voice_settings.tone} ·{' '}
                      {selected.voice_settings.reply_length}
                    </dd>
                  </div>
                </dl>
              </article>

              {/* AI Call Quality Score */}
              <article className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] p-6 sm:p-7 transition-colors duration-300">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
                  <div>
                    <h3 className="font-display text-xl font-normal text-[var(--ink-primary)]">
                      Call quality score
                    </h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                      AI assessment · accuracy and policy adherence
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={scoringId === selected.call_id || selected.transcript.length === 0}
                    onClick={() => void handleScore(selected.call_id)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] text-xs font-medium px-3.5 py-2 border border-[var(--border-hairline)] rounded-[2px] text-[var(--ink-primary)] hover:border-[var(--border-strong)] cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Sparkles
                      className="w-3.5 h-3.5 text-[var(--accent-amber)]"
                      strokeWidth={1.35}
                      aria-hidden="true"
                    />
                    {scoringId === selected.call_id
                      ? 'Scoring…'
                      : selected.quality_score
                      ? 'Re-run assessment'
                      : 'Score this call'}
                  </button>
                </div>

                {scoreError && (
                  <p className="mt-3 text-xs text-[var(--accent-alert-ink)]">{scoreError}</p>
                )}

                {selected.quality_score ? (
                  <div className="mt-5 space-y-4">
                    <div className="flex flex-wrap items-baseline gap-8">
                      <div>
                        <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] block">
                          Overall
                        </span>
                        <span className="font-display text-4xl text-[var(--ink-primary)] tabular-nums leading-none mt-1 inline-block">
                          {selected.quality_score.overall_score}
                          <span className="text-base text-[var(--ink-muted)] ml-0.5">/100</span>
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] block">
                          Accuracy
                        </span>
                        <span className="text-xl font-medium text-[var(--ink-primary)] tabular-nums mt-1 inline-block">
                          {selected.quality_score.accuracy_score}/10
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] block">
                          Policy
                        </span>
                        <span className="text-xl font-medium text-[var(--ink-primary)] tabular-nums mt-1 inline-block">
                          {selected.quality_score.policy_score}/10
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-[var(--ink-secondary)] leading-relaxed max-w-prose">
                      {selected.quality_score.reason}
                    </p>

                    {selected.quality_score.flagged_quote && (
                      <blockquote className="border-y border-[var(--border-alert)] bg-[var(--accent-alert)]/7 px-4 py-3 text-sm text-[var(--accent-alert-ink)] rounded-[2px]">
                        <span className="block text-[11px] uppercase tracking-[0.1em] mb-1 opacity-85">
                          Line that lost marks
                        </span>
                        “{selected.quality_score.flagged_quote}”
                      </blockquote>
                    )}
                  </div>
                ) : (
                  <p className="mt-5 text-sm text-[var(--ink-muted)]">
                    No AI assessment saved yet for this call.
                  </p>
                )}
              </article>

              {selected.handoff_note && (
                <HandoffNoteCard note={selected.handoff_note} />
              )}

              {/* Call replay timeline */}
              <article className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] p-6 sm:p-7 transition-colors duration-300">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5 border-b border-[var(--border-hairline)] pb-4">
                  <h3 className="font-display text-xl font-normal text-[var(--ink-primary)]">
                    Call replay timeline
                  </h3>
                  <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                    {selected.transcript.length}{' '}
                    {selected.transcript.length === 1 ? 'turn' : 'turns'} ·{' '}
                    {(selected.policy_traces ?? []).length}{' '}
                    {(selected.policy_traces ?? []).length === 1 ? 'rule check' : 'rule checks'}
                  </span>
                </div>

                {replayTimeline.length === 0 ? (
                  <p className="text-sm text-[var(--ink-muted)]">
                    No timeline events recorded for this call.
                  </p>
                ) : (
                  <ol className="space-y-4">
                    {replayTimeline.map((item) => {
                      if (item.kind === 'trace') {
                        const { trace } = item;
                        return (
                          <li
                            key={item.key}
                            className={`border-y py-2.5 px-3 text-xs leading-relaxed rounded-[2px] ${
                              trace.allowed
                                ? 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]/65 text-[var(--ink-secondary)]'
                                : 'border-[var(--border-alert)] bg-[var(--accent-alert)]/8 text-[var(--accent-alert-ink)]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2 font-medium">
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
                              <span>
                                {trace.tool} · {trace.rule} · {trace.allowed ? 'Allowed' : 'Blocked'}
                              </span>
                              <span className="ml-auto font-normal text-[var(--ink-muted)] tabular-nums">
                                {formatTimestamp(trace.atMs)}
                              </span>
                            </div>
                            <p className="mt-1 pl-[22px]">{trace.reason}</p>
                          </li>
                        );
                      }

                      const speedBand =
                        item.replyTimeMs !== undefined
                          ? classifyLatency(item.replyTimeMs)
                          : null;

                      return (
                        <li
                          key={item.key}
                          className="border-b border-[var(--border-hairline)] pb-4 last:border-b-0 last:pb-0"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="inline-flex items-baseline gap-2.5">
                              <span
                                className={`text-[11px] font-medium uppercase tracking-[0.14em] ${
                                  item.speaker === 'aria'
                                    ? 'text-[var(--accent-amber-ink)]'
                                    : 'text-[var(--ink-primary)]'
                                }`}
                              >
                                {item.speaker === 'aria' ? 'Aria' : 'Caller'}
                              </span>
                              <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                                {formatTimestamp(item.atMs)}
                              </span>
                            </span>
                            {item.speaker === 'aria' && item.replyTimeMs !== undefined && (
                              <span
                                className={`text-xs tabular-nums ${
                                  speedBand === 'fast'
                                    ? 'text-[var(--ink-muted)]'
                                    : speedBand === 'ok'
                                    ? 'text-[var(--accent-amber-ink)]'
                                    : 'text-[var(--accent-alert-ink)]'
                                }`}
                              >
                                reply {formatLatency(item.replyTimeMs)}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-sm text-[var(--ink-primary)] leading-relaxed">
                            {item.text}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </article>

              {/* Raw JSON record tucked behind a clean collapsible toggle */}
              <article className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] px-6 py-4 transition-colors duration-300">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-expanded={showRawJson}
                    aria-controls="raw-call-json"
                    onClick={() => setShowRawJson((prev) => !prev)}
                    className="inline-flex items-center gap-2 min-h-[40px] text-sm font-medium text-[var(--ink-primary)] hover:text-[var(--accent-amber-ink)] cursor-pointer transition-colors"
                  >
                    {showRawJson ? (
                      <ChevronUp className="w-4 h-4 shrink-0" strokeWidth={1.4} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" strokeWidth={1.4} aria-hidden="true" />
                    )}
                    <span>{showRawJson ? 'Hide raw JSON record' : 'Show raw JSON record'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyJson(selected)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-[var(--ink-secondary)] border border-[var(--border-hairline)] px-3 py-1.5 rounded-[2px] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                  >
                    {copiedId === selected.call_id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--accent-amber)]" strokeWidth={1.5} aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.35} aria-hidden="true" />
                        Copy JSON
                      </>
                    )}
                  </button>
                </div>

                {showRawJson && (
                  <pre
                    id="raw-call-json"
                    className="mt-4 text-xs leading-relaxed bg-[var(--surface-subtle)] border border-[var(--border-hairline)] p-4 rounded-[2px] overflow-x-auto whitespace-pre-wrap break-words text-[var(--ink-primary)]"
                  >
                    {JSON.stringify(buildCorePdfJson(selected), null, 2)}
                  </pre>
                )}
              </article>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
