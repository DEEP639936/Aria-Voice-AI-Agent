import type { HandoffNote } from '../types';

interface HandoffNoteCardProps {
  note: HandoffNote;
}

export function HandoffNoteCard({ note }: HandoffNoteCardProps) {
  return (
    <article
      aria-label="Human handoff summary"
      className="border border-[var(--border-amber)] bg-[var(--accent-amber)]/7 dark:bg-[var(--surface-paper)] rounded-[2px] p-5 transition-colors duration-300"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border-amber)] pb-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--accent-amber-ink)]">
            Escalated to specialist
          </p>
          <h3 className="font-display text-xl text-[var(--ink-primary)] mt-0.5 leading-tight">
            Handoff note
          </h3>
        </div>
        <span className="text-xs text-[var(--ink-muted)] whitespace-nowrap">
          Simulated transfer
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
        <div>
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Customer
          </dt>
          <dd className="mt-0.5 text-[var(--ink-primary)] font-medium">
            {note.customer}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Order
          </dt>
          <dd className="mt-0.5 text-[var(--ink-primary)] tabular-nums">
            {note.order_id ?? 'Not specified'}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Reason
          </dt>
          <dd className="mt-0.5 text-[var(--ink-primary)]">{note.reason}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            10-second summary
          </dt>
          <dd className="mt-0.5 text-[var(--ink-secondary)] leading-relaxed">
            {note.summary}
          </dd>
        </div>
      </dl>
    </article>
  );
}
