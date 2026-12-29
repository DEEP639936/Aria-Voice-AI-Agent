import { AlertCircle, RotateCcw, X } from 'lucide-react';
import type { CallError } from '../types';

interface ErrorBannerProps {
  error: CallError;
  onRetry: () => void;
  onDismiss: () => void;
}

export function ErrorBanner({ error, onRetry, onDismiss }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="w-full max-w-md border border-[var(--border-alert)] bg-[var(--surface-paper)] px-5 py-4 text-left rounded-[2px] transition-colors duration-300"
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="w-4 h-4 text-[var(--accent-alert-ink)] shrink-0 mt-0.5"
          strokeWidth={1.4}
          aria-hidden="true"
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[var(--accent-alert-ink)]">
            {error.code === 'mic_denied'
              ? 'Microphone access blocked'
              : error.code === 'mic_unavailable'
              ? 'Microphone not available'
              : error.code === 'rate_limited'
              ? 'Quota exhausted or rate-limited'
              : error.code === 'missing_key'
              ? 'Voice service unavailable'
              : 'Call disconnected'}
          </p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)] leading-relaxed">
            {error.message}
          </p>
          <div className="mt-3.5 flex items-center gap-4 text-sm">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 min-h-[36px] font-medium text-[var(--ink-primary)] underline decoration-[var(--accent-amber)] decoration-1 underline-offset-4 hover:opacity-80 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.4} aria-hidden="true" />
              Try again
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center gap-1 min-h-[36px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.4} aria-hidden="true" />
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
