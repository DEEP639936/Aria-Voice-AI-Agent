import { RotateCcw } from 'lucide-react';
import type { AuraOrder } from '../types';
import { DamaskRose } from './BotanicalMarks';

interface TestHelperProps {
  orders: AuraOrder[];
  loading: boolean;
  resetting: boolean;
  error: string | null;
  onReset: () => void;
}

const TRY_PROMPTS = [
  {
    prompt: '“Cancel ORD-103”',
    detail: 'Last 4: 1177 · Confirm yes when Aria repeats the item.',
  },
  {
    prompt: '“Ask for a return on ORD-102”',
    detail: 'Last 4: 8890 · Delivered 14 days ago (outside 7-day window).',
  },
  {
    prompt: '“Cancel ORD-105”',
    detail: 'Last 4: 7345 · Shipped order — Aria refuses and suggests door refusal.',
  },
  {
    prompt: '“Check ORD-101 with 9999”',
    detail: 'Wrong digits test — no order details may be shared.',
  },
  {
    prompt: '“My bottle arrived broken on ORD-106”',
    detail: 'Last 4: 2468 · Creates a concise human handoff note.',
  },
  {
    prompt: '“Mera order kahan hai? ORD-101”',
    detail: 'Last 4: 4321 · Tests Hinglish/Hindi switching naturally.',
  },
  {
    prompt: '“Can I return ORD-109?”',
    detail: 'Last 4: 9284 · Exact day-7 boundary (eligible if unopened).',
  },
];

function getStatusColor(status: AuraOrder['status']): string {
  if (status === 'Cancelled') return 'text-[var(--accent-alert-ink)]';
  if (status === 'Processing') return 'text-[var(--accent-amber-ink)]';
  return 'text-[var(--ink-secondary)]';
}

export function TestHelper({
  orders,
  loading,
  resetting,
  error,
  onReset,
}: TestHelperProps) {
  return (
    <section
      aria-label="Sample orders for testing"
      className="relative mt-14 pt-8 border-t border-[var(--border-hairline)]"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div className="flex items-start gap-3">
          <div>
            <h2 className="font-display text-2xl font-normal tracking-[-0.01em] text-[var(--ink-primary)]">
              Sample orders
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed max-w-xl">
              {orders.length > 0 ? `${orders.length} demo slips loaded. ` : ''}
              Share an order ID and matching last 4 digits when Aria asks. Only Processing orders can be cancelled.
            </p>
          </div>
          <DamaskRose className="hidden md:block w-12 h-12 opacity-22 -mt-2 shrink-0" />
        </div>

        <button
          type="button"
          onClick={onReset}
          disabled={resetting || loading}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto min-h-[40px] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer shrink-0 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.35} aria-hidden="true" />
          {resetting ? 'Resetting…' : 'Reset demo data'}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs text-[var(--accent-alert-ink)] border border-[var(--border-alert)] bg-[var(--surface-paper)] px-4 py-3 rounded-[2px] mb-5"
        >
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_316px] gap-6 items-start">
        <div>
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" aria-label="Loading demo orders">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] p-5 space-y-3"
                >
                  <div className="flex justify-between">
                    <div className="aura-skeleton h-5 w-24" />
                    <div className="aura-skeleton h-3.5 w-16" />
                  </div>
                  <div className="aura-skeleton h-3.5 w-3/4" />
                  <div className="aura-skeleton h-3.5 w-1/2" />
                </div>
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] px-6 py-12 text-center">
              <DamaskRose className="w-16 h-16 opacity-25 mx-auto mb-2" />
              <p className="font-display text-xl text-[var(--ink-primary)]">
                No sample orders loaded
              </p>
              <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                Click Reset demo data to restore ORD-101 through ORD-112.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {orders.map((order) => {
                const isCancelled = order.status === 'Cancelled';
                return (
                  <article
                    key={order.order_id}
                    className={`aura-label-rule bg-[var(--surface-paper)] border rounded-[2px] p-4 sm:p-5 flex flex-col justify-between transition-colors duration-300 ${
                      isCancelled
                        ? 'border-[var(--border-alert)]'
                        : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2 pb-2.5 pt-1 border-b border-[var(--border-hairline)]">
                        <h3 className="font-display text-lg tabular-nums tracking-[0.01em] text-[var(--ink-primary)]">
                          {order.order_id}
                        </h3>
                        <span
                          className={`text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ${getStatusColor(
                            order.status
                          )}`}
                        >
                          {order.status}
                        </span>
                      </div>

                      <p
                        className={`mt-3 text-sm leading-snug text-[var(--ink-primary)] ${
                          isCancelled ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {order.item}
                      </p>

                      {typeof order.days_since_delivery === 'number' && (
                        <p className="mt-1 text-xs text-[var(--ink-muted)] tabular-nums">
                          Delivered {order.days_since_delivery} {order.days_since_delivery === 1 ? 'day' : 'days'} ago
                        </p>
                      )}
                    </div>

                    <dl className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
                      <div className="flex items-baseline gap-1.5 text-[var(--ink-secondary)]">
                        <dt className="sr-only">Customer and verification digits</dt>
                        <dd>
                          {order.customer_name} · Last 4:{' '}
                          <span className="font-medium tabular-nums text-[var(--ink-primary)]">
                            {order.phone_last4}
                          </span>
                        </dd>
                      </div>
                      <div className="tabular-nums text-[var(--ink-primary)]">
                        <dt className="sr-only">Value and payment method</dt>
                        <dd>
                          ₹{order.value_inr.toLocaleString('en-IN')}{' '}
                          <span className="text-[var(--ink-muted)]">· {order.payment_method}</span>
                        </dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Evaluator guide slip */}
        <aside
          aria-label="Try these prompts"
          className="aura-label-rule bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] px-5 py-5 lg:sticky lg:top-6 transition-colors duration-300"
        >
          <h3 className="font-display text-lg font-normal text-[var(--ink-primary)] pt-0.5 pb-2.5 border-b border-[var(--border-hairline)]">
            Try these
          </h3>
          <ul className="divide-y divide-[var(--border-hairline)] text-xs leading-relaxed mt-1">
            {TRY_PROMPTS.map((item) => (
              <li key={item.prompt} className="py-2.5 last:pb-0">
                <p className="font-medium text-[var(--ink-primary)]">{item.prompt}</p>
                <p className="text-[var(--ink-muted)] mt-0.5">{item.detail}</p>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </section>
  );
}
