import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, Play, RotateCcw, Square, X } from 'lucide-react';
import { fetchVoicePreview } from '../api/client';
import { int16Base64ToFloat32 } from '../audio/pcmCodec';
import type {
  LanguageOption,
  ManagerSettings,
  ReplyLengthOption,
  ToneOption,
  VoiceOption,
} from '../types';

interface ControlDrawerProps {
  open: boolean;
  callActive: boolean;
  settings: ManagerSettings;
  voices: VoiceOption[];
  saving: boolean;
  saveStatus: string | null;
  onClose: () => void;
  onChange: (patch: Partial<ManagerSettings>) => void;
  onSave: () => void;
  onReset: () => void;
}

const TONES: ToneOption[] = ['Friendly', 'Formal', 'Empathetic'];
const LANGUAGES: LanguageOption[] = ['Auto-detect', 'English', 'Hindi', 'Hinglish'];
const LENGTHS: ReplyLengthOption[] = ['Short', 'Detailed'];

export function ControlDrawer({
  open,
  callActive,
  settings,
  voices,
  saving,
  saveStatus,
  onClose,
  onChange,
  onSave,
  onReset,
}: ControlDrawerProps) {
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSrcRef = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      previewSrcRef.current?.stop();
      previewCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const stopPreview = () => {
    try {
      previewSrcRef.current?.stop();
    } catch {
      // Source may already be stopped.
    }
    previewSrcRef.current = null;
    setPreviewingVoice(null);
  };

  const handlePreview = async (voiceId: string) => {
    if (previewingVoice === voiceId) {
      stopPreview();
      return;
    }
    stopPreview();
    setPreviewError(null);
    setPreviewingVoice(voiceId);
    try {
      const result = await fetchVoicePreview(voiceId);
      if (!previewCtxRef.current || previewCtxRef.current.state === 'closed') {
        previewCtxRef.current = new AudioContext({ sampleRate: 24000 });
      }
      const ctx = previewCtxRef.current;
      if (ctx.state === 'suspended') await ctx.resume();

      const samples = int16Base64ToFloat32(result.data);
      const buffer = ctx.createBuffer(1, samples.length, 24000);
      buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      previewSrcRef.current = src;
      src.onended = () => {
        if (previewSrcRef.current === src) {
          previewSrcRef.current = null;
          setPreviewingVoice(null);
        }
      };
      src.start();
    } catch {
      setPreviewingVoice(null);
      setPreviewError('Could not load voice preview right now.');
    }
  };

  if (!open) return null;

  const sliderPct = ((settings.speed - 0.7) / (1.3 - 0.7)) * 100;
  const sliderStyle = {
    '--slider-pct': `${Math.max(0, Math.min(100, sliderPct)).toFixed(1)}%`,
  } as CSSProperties;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button
        type="button"
        aria-label="Close control panel"
        onClick={onClose}
        className="flex-1 bg-[var(--surface-scrim)] cursor-pointer transition-opacity"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Voice control panel"
        style={{ boxShadow: 'var(--shadow-float)' }}
        className="relative w-full max-w-[400px] bg-[var(--surface-paper)] border-l border-[var(--border-hairline)] h-full flex flex-col transition-colors duration-300"
      >
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[var(--border-hairline)]">
          <div>
            <h2 className="font-display text-2xl font-normal tracking-[-0.01em] text-[var(--ink-primary)] leading-tight">
              Voice controls
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              {callActive ? 'Most changes apply from the next reply' : 'Saved for your upcoming calls'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] -mr-2 -mt-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] rounded-[2px] cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" strokeWidth={1.35} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* Precision speaking speed slider */}
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <label
                htmlFor="aria-speed"
                className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--ink-primary)]"
              >
                Speaking speed
              </label>
              <span className="font-display text-xl tabular-nums text-[var(--ink-primary)]">
                {settings.speed.toFixed(2)}×
              </span>
            </div>
            <input
              id="aria-speed"
              type="range"
              min={0.7}
              max={1.3}
              step={0.05}
              value={settings.speed}
              style={sliderStyle}
              onChange={(e) => onChange({ speed: Number(e.target.value) })}
              className="aura-slider"
            />
            <div className="flex justify-between text-[11px] tabular-nums text-[var(--ink-muted)] mt-1">
              <span>0.70×</span>
              <span className="tracking-[0.04em]">1.00× natural</span>
              <span>1.30×</span>
            </div>
          </div>

          {/* Tone */}
          <fieldset className="border-t border-[var(--border-hairline)] pt-5">
            <legend className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--ink-primary)] mb-3">
              Tone
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {TONES.map((tone) => {
                const active = settings.tone === tone;
                return (
                  <button
                    key={tone}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ tone })}
                    className={`min-h-[40px] py-2 text-xs font-medium tracking-[0.02em] rounded-[2px] border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-bottle)] text-[var(--ink-on-accent)] border-[var(--accent-bottle)]'
                        : 'bg-[var(--surface-paper)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {tone}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Voice cards with preview */}
          <fieldset className="border-t border-[var(--border-hairline)] pt-5">
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <legend className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--ink-primary)]">
                Voice
              </legend>
              <span className="text-[11px] text-[var(--accent-amber-ink)]">
                Applies from next call
              </span>
            </div>
            <div className="space-y-2.5">
              {voices.map((voice) => {
                const selected = settings.voice === voice.id;
                const playing = previewingVoice === voice.id;
                return (
                  <div
                    key={voice.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-3 border rounded-[2px] transition-colors ${
                      selected
                        ? 'border-[var(--border-strong)] bg-[var(--surface-subtle)]/75'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-paper)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <label className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer">
                      <span
                        className={`relative flex items-center justify-center w-4 h-4 rounded-full border shrink-0 transition-colors ${
                          selected
                            ? 'border-[var(--accent-amber)]'
                            : 'border-[var(--border-strong)]'
                        }`}
                        aria-hidden="true"
                      >
                        <input
                          type="radio"
                          name="aria-voice"
                          checked={selected}
                          onChange={() => onChange({ voice: voice.id })}
                          className="sr-only"
                        />
                        {selected && (
                          <span className="w-2 h-2 rounded-full bg-[var(--accent-amber)]" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-[var(--ink-primary)]">
                          {voice.label}
                        </span>
                        <span className="block text-xs text-[var(--ink-muted)] truncate">
                          {voice.description}
                        </span>
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => void handlePreview(voice.id)}
                      aria-label={
                        playing
                          ? `Stop preview for ${voice.label}`
                          : `Preview ${voice.label}`
                      }
                      className={`inline-flex items-center gap-1.5 min-h-[34px] text-xs font-medium px-2.5 py-1.5 border rounded-[2px] transition-colors cursor-pointer shrink-0 ${
                        playing
                          ? 'border-[var(--border-amber)] bg-[var(--accent-amber)]/15 text-[var(--ink-primary)]'
                          : 'border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {playing ? (
                        <>
                          <Square className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                          Stop
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                          Preview
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
            {previewError && (
              <p className="mt-2 text-xs text-[var(--accent-alert-ink)]">{previewError}</p>
            )}
          </fieldset>

          {/* Language & Reply length */}
          <div className="border-t border-[var(--border-hairline)] pt-5 grid grid-cols-1 gap-5">
            <div>
              <label
                htmlFor="aria-language"
                className="block text-xs font-medium uppercase tracking-[0.1em] text-[var(--ink-primary)] mb-2.5"
              >
                Language
              </label>
              <div className="relative">
                <select
                  id="aria-language"
                  value={settings.language}
                  onChange={(e) => onChange({ language: e.target.value as LanguageOption })}
                  className="appearance-none w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="w-4 h-4 text-[var(--ink-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                  strokeWidth={1.35}
                  aria-hidden="true"
                />
              </div>
            </div>

            <fieldset>
              <legend className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--ink-primary)] mb-2.5">
                Reply length
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {LENGTHS.map((len) => {
                  const active = settings.reply_length === len;
                  return (
                    <button
                      key={len}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange({ reply_length: len })}
                      className={`min-h-[40px] py-2 text-xs font-medium tracking-[0.02em] rounded-[2px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-bottle)] text-[var(--ink-on-accent)] border-[var(--accent-bottle)]'
                          : 'bg-[var(--surface-paper)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {len}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Custom instructions */}
          <div className="border-t border-[var(--border-hairline)] pt-5">
            <label
              htmlFor="aria-custom"
              className="block text-xs font-medium uppercase tracking-[0.1em] text-[var(--ink-primary)] mb-2.5"
            >
              Custom instructions
            </label>
            <textarea
              id="aria-custom"
              rows={3}
              maxLength={1000}
              value={settings.custom_instructions}
              onChange={(e) => onChange({ custom_instructions: e.target.value })}
              placeholder="Tell customers about this week's offer, 10% off orders above ₹999."
              className="w-full px-3 py-2.5 text-sm leading-relaxed bg-[var(--surface-paper)] border border-[var(--border-hairline)] rounded-[2px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--border-strong)] resize-y transition-colors"
            />
            <p className="mt-2 text-xs text-[var(--ink-muted)] leading-relaxed">
              Brand policy always wins. Notes here cannot bypass verification, cancellation limits, or medical advice rules.
            </p>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/65 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onReset}
            disabled={saving}
            className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.35} aria-hidden="true" />
            Reset defaults
          </button>

          <div className="flex items-center gap-3">
            {saveStatus && (
              <span className="text-xs text-[var(--ink-muted)]">{saveStatus}</span>
            )}
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="min-h-[40px] bg-[var(--accent-bottle)] text-[var(--ink-on-accent)] px-5 py-2 text-sm font-medium rounded-[2px] hover:bg-[var(--accent-bottle-hover)] disabled:opacity-50 cursor-pointer transition-colors"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
