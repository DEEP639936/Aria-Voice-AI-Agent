import { useCallback, useEffect, useState } from 'react';
import { History, SlidersHorizontal } from 'lucide-react';
import {
  fetchCalls,
  fetchOrders,
  fetchSettings,
  fetchVoices,
  resetDemoOrders,
  resetManagerSettings,
  scoreCall,
  updateSettings,
} from './api/client';
import { AuraWordmark } from './components/BotanicalMarks';
import { CallStage } from './components/CallStage';
import { ControlDrawer } from './components/ControlDrawer';
import { HandoffNoteCard } from './components/HandoffNote';
import { HistoryView } from './components/HistoryView';
import { OrderSlip } from './components/OrderSlip';
import { TestHelper } from './components/TestHelper';
import { ThemeToggle3D } from './components/ThemeToggle3D';
import { Transcript } from './components/Transcript';
import { testConnection } from './firebase';
import { useCallSession } from './live/useCallSession';
import { useTheme } from './theme/useTheme';
import type {
  AuraOrder,
  CallRecord,
  ManagerSettings,
  QualityScore,
  VoiceOption,
} from './types';

const FALLBACK_SETTINGS: ManagerSettings = {
  speed: 1.0,
  tone: 'Friendly',
  voice: 'Zephyr',
  language: 'Auto-detect',
  reply_length: 'Short',
  custom_instructions: '',
  updated_at: '',
};

const FALLBACK_VOICES: VoiceOption[] = [
  { id: 'Zephyr', label: 'Zephyr', description: 'Warm and welcoming' },
  { id: 'Kore', label: 'Kore', description: 'Calm and composed' },
  { id: 'Aoede', label: 'Aoede', description: 'Bright and gentle' },
];

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [view, setView] = useState<'call' | 'history'>('call');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [orders, setOrders] = useState<AuraOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [resettingOrders, setResettingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const [settings, setSettings] = useState<ManagerSettings>(FALLBACK_SETTINGS);
  const [voices, setVoices] = useState<VoiceOption[]>(FALLBACK_VOICES);
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [callsLoading, setCallsLoading] = useState(true);
  const [callsError, setCallsError] = useState<string | null>(null);

  const handleOrderUpdated = useCallback((updated: AuraOrder) => {
    setOrders((prev) =>
      prev.map((item) => (item.order_id === updated.order_id ? updated : item))
    );
  }, []);

  const handleCallEnded = useCallback((record: CallRecord) => {
    setCalls((prev) => [record, ...prev.filter((c) => c.call_id !== record.call_id)]);
  }, []);

  const handleCallScored = useCallback((callId: string, qualityScore: QualityScore) => {
    setCalls((prev) =>
      prev.map((c) => (c.call_id === callId ? { ...c, quality_score: qualityScore } : c))
    );
  }, []);

  const call = useCallSession({
    initialSpeed: settings.speed,
    onOrderUpdated: handleOrderUpdated,
    onCallEnded: handleCallEnded,
    onCallScored: handleCallScored,
  });

  const callActive =
    call.phase === 'connecting' ||
    call.phase === 'listening' ||
    call.phase === 'thinking' ||
    call.phase === 'speaking' ||
    call.phase === 'interrupted';

  useEffect(() => {
    void testConnection();
    fetchOrders()
      .then((list) => {
        setOrders(list);
        setOrdersError(null);
      })
      .catch(() => {
        setOrdersError('Could not load sample orders. Please refresh or click Reset demo data.');
      })
      .finally(() => setOrdersLoading(false));

    fetchSettings()
      .then(setSettings)
      .catch(() => {
        // Keep safe defaults if settings request fails on first boot.
      });

    fetchVoices()
      .then(setVoices)
      .catch(() => {});

    fetchCalls()
      .then((list) => {
        setCalls(list);
        setCallsError(null);
      })
      .catch(() => {
        setCallsError('Could not load call history right now.');
      })
      .finally(() => setCallsLoading(false));
  }, []);

  const handleResetDemo = useCallback(async () => {
    setResettingOrders(true);
    setOrdersError(null);
    try {
      const restored = await resetDemoOrders();
      setOrders(restored);
      call.syncOrderReset(restored);
    } catch {
      setOrdersError('Could not reset demo orders right now. Please try again.');
    } finally {
      setResettingOrders(false);
    }
  }, [call]);

  const handleSettingsChange = useCallback(
    (patch: Partial<ManagerSettings>) => {
      setSaveStatus(null);
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (callActive) {
          call.applyLiveSettings(patch);
        }
        return next;
      });
    },
    [call, callActive]
  );

  const handleSaveSettings = useCallback(async () => {
    setSavingSettings(true);
    setSaveStatus(null);
    try {
      const saved = await updateSettings(settings);
      setSettings(saved);
      if (callActive) {
        call.applyLiveSettings(saved);
        setSaveStatus('Applied to next reply');
      } else {
        setSaveStatus('Saved');
      }
    } catch {
      setSaveStatus('Save failed');
    } finally {
      setSavingSettings(false);
    }
  }, [call, callActive, settings]);

  const handleResetSettings = useCallback(async () => {
    setSavingSettings(true);
    setSaveStatus(null);
    try {
      const defaults = await resetManagerSettings();
      setSettings(defaults);
      if (callActive) {
        call.applyLiveSettings(defaults);
        setSaveStatus('Reset & applied');
      } else {
        setSaveStatus('Defaults restored');
      }
    } catch {
      setSaveStatus('Reset failed');
    } finally {
      setSavingSettings(false);
    }
  }, [call, callActive]);

  const handleScoreCall = useCallback(async (callId: string) => {
    const updated = await scoreCall(callId);
    setCalls((prev) => prev.map((c) => (c.call_id === callId ? updated : c)));
  }, []);

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--ink-primary)] flex flex-col transition-colors duration-300">
      <header className="border-b border-[var(--border-hairline)] bg-[var(--surface-canvas)] transition-colors duration-300">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-4 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setView('call')}
              aria-label="Aura Skincare home"
              className="inline-flex items-center min-h-[44px] whitespace-nowrap cursor-pointer rounded-[2px]"
            >
              <AuraWordmark />
            </button>
            <span className="hidden md:inline-block h-3.5 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
            <span className="hidden md:inline text-xs tracking-[0.04em] text-[var(--ink-muted)] whitespace-nowrap">
              Aria voice concierge
            </span>
          </div>

          <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setView(view === 'call' ? 'history' : 'call')}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-2 sm:px-3 text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] rounded-[2px] whitespace-nowrap cursor-pointer transition-colors"
            >
              <History className="w-4 h-4 shrink-0" strokeWidth={1.35} aria-hidden="true" />
              {view === 'call' ? (
                <span>
                  <span className="sm:hidden">Hist</span>
                  <span className="hidden sm:inline">History</span>
                </span>
              ) : (
                <>
                  <span className="sm:hidden">Call</span>
                  <span className="hidden sm:inline">Back to call</span>
                </>
              )}
              {view === 'call' && calls.length > 0 && (
                <span className="hidden sm:inline text-xs text-[var(--ink-muted)] tabular-nums">
                  · {calls.length}
                </span>
              )}
            </button>

            <ThemeToggle3D theme={theme} onToggle={toggleTheme} />

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-2.5 sm:px-3.5 text-sm font-medium bg-[var(--surface-paper)] border border-[var(--border-hairline)] text-[var(--ink-primary)] rounded-[2px] hover:border-[var(--border-strong)] whitespace-nowrap cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.35} aria-hidden="true" />
              <span>Controls</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-6 py-8 lg:py-10">
        {view === 'history' ? (
          <HistoryView
            calls={calls}
            loading={callsLoading}
            error={callsError}
            onScoreCall={handleScoreCall}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] gap-8 lg:gap-12 items-start">
              <div>
                <CallStage
                  phase={call.phase}
                  callId={call.callId}
                  muted={call.muted}
                  lastReplyMs={call.lastReplyMs}
                  silenceNotice={call.silenceNotice}
                  error={call.error}
                  callerLevelRef={call.callerLevelRef}
                  ariaLevelRef={call.ariaLevelRef}
                  onStartCall={call.startCall}
                  onEndCall={call.endCall}
                  onToggleMute={call.toggleMute}
                  onDismissError={call.clearError}
                />

                {call.lastCallRecord && call.phase === 'ended' && (
                  <div className="mt-4 max-w-md mx-auto border border-[var(--border-hairline)] bg-[var(--surface-paper)] px-4 py-3 rounded-[2px] flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--ink-secondary)]">
                      Call <span className="font-medium tabular-nums text-[var(--ink-primary)]">{call.lastCallRecord.call_id}</span> saved.
                    </span>
                    <button
                      type="button"
                      onClick={() => setView('history')}
                      className="text-xs font-medium text-[var(--ink-primary)] underline decoration-[var(--accent-amber)] underline-offset-4 cursor-pointer"
                    >
                      View record
                    </button>
                  </div>
                )}

                {(call.verifiedOrder || call.handoffNote) && (
                  <div className="mt-6 space-y-4 max-w-md mx-auto">
                    {call.verifiedOrder && <OrderSlip order={call.verifiedOrder} />}
                    {call.handoffNote && <HandoffNoteCard note={call.handoffNote} />}
                  </div>
                )}
              </div>

              <Transcript
                entries={call.transcript}
                traces={call.policyTraces}
                phase={call.phase}
              />
            </div>

            <TestHelper
              orders={orders}
              loading={ordersLoading}
              resetting={resettingOrders}
              error={ordersError}
              onReset={handleResetDemo}
            />
          </>
        )}
      </main>

      <ControlDrawer
        open={drawerOpen}
        callActive={callActive}
        settings={settings}
        voices={voices}
        saving={savingSettings}
        saveStatus={saveStatus}
        onClose={() => setDrawerOpen(false)}
        onChange={handleSettingsChange}
        onSave={() => void handleSaveSettings()}
        onReset={() => void handleResetSettings()}
      />

      <footer className="border-t border-[var(--border-hairline)] py-5 px-4 sm:px-6 mt-8">
        <div className="max-w-[1220px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs text-[var(--ink-muted)]">
          <span>Shipping free ₹499+ · Returns 7 days unopened · COD up to ₹2,500</span>
          <span>English · हिंदी · Hinglish · Aura Skincare</span>
        </div>
      </footer>
    </div>
  );
}
