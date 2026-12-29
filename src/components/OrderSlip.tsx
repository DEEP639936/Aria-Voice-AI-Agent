import type { AuraOrder } from '../types';

interface OrderSlipProps {
  order: AuraOrder;
}

export function OrderSlip({ order }: OrderSlipProps) {
  const isCancelled = order.status === 'Cancelled';
  const isProcessing = order.status === 'Processing';

  return (
    <article
      aria-label={`Verified order ${order.order_id}`}
      className={`aura-label-rule border rounded-[2px] bg-[var(--surface-paper)] p-5 transition-colors duration-300 ${
        isCancelled ? 'border-[var(--border-alert)]' : 'border-[var(--border-hairline)]'
      }`}
    >
      <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border-hairline)] pb-3 pt-1">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Verified order slip
          </p>
          <h3 className="font-display text-2xl text-[var(--ink-primary)] mt-0.5 tabular-nums leading-tight">
            {order.order_id}
          </h3>
        </div>
        <span
          className={`text-xs font-medium uppercase tracking-[0.1em] whitespace-nowrap ${
            isCancelled
              ? 'text-[var(--accent-alert-ink)]'
              : isProcessing
              ? 'text-[var(--accent-amber-ink)]'
              : 'text-[var(--ink-secondary)]'
          }`}
        >
          {order.status}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
        <div>
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Customer
          </dt>
          <dd className="mt-0.5 text-[var(--ink-primary)] font-medium">
            {order.customer_name}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Total
          </dt>
          <dd className="mt-0.5 text-[var(--ink-primary)] tabular-nums">
            ₹{order.value_inr.toLocaleString('en-IN')} · {order.payment_method}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Item
          </dt>
          <dd
            className={`mt-0.5 text-[var(--ink-primary)] ${
              isCancelled ? 'line-through opacity-60' : ''
            }`}
          >
            {order.item}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Notes
          </dt>
          <dd className="mt-0.5 text-[var(--ink-secondary)] leading-relaxed">
            {order.notes}
          </dd>
        </div>
      </dl>

      {isCancelled && (
        <p className="mt-4 pt-3 border-t border-[var(--border-alert)] text-xs text-[var(--accent-alert-ink)] leading-relaxed">
          Order cancelled and saved. Future lookups show Cancelled until demo data is reset.
        </p>
      )}
    </article>
  );
}
