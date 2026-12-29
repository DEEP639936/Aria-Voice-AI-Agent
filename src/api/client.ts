import type { AuraOrder, CallRecord, ManagerSettings, VoiceOption } from '../types';

export async function fetchOrders(): Promise<AuraOrder[]> {
  const res = await fetch('/api/orders');
  if (!res.ok) throw new Error('Could not load demo orders.');
  const data = (await res.json()) as { orders: AuraOrder[] };
  return data.orders;
}

export async function resetDemoOrders(): Promise<AuraOrder[]> {
  const res = await fetch('/api/reset', { method: 'POST' });
  if (!res.ok) throw new Error('Could not reset demo orders.');
  const data = (await res.json()) as { orders: AuraOrder[] };
  return data.orders;
}

export async function fetchVoices(): Promise<VoiceOption[]> {
  const res = await fetch('/api/voices');
  if (!res.ok) throw new Error('Could not load voices.');
  const data = (await res.json()) as { voices: VoiceOption[] };
  return data.voices;
}

export async function fetchVoicePreview(
  voice: string
): Promise<{ voice: string; data: string; sampleRate: 24000 }> {
  const res = await fetch('/api/voices/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice }),
  });
  if (!res.ok) throw new Error('Could not play voice preview.');
  return (await res.json()) as { voice: string; data: string; sampleRate: 24000 };
}

export async function fetchSettings(): Promise<ManagerSettings> {
  const res = await fetch('/api/settings');
  if (!res.ok) throw new Error('Could not load settings.');
  const data = (await res.json()) as { settings: ManagerSettings };
  return data.settings;
}

export async function updateSettings(
  settings: Partial<ManagerSettings>
): Promise<ManagerSettings> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error('Could not save settings.');
  const data = (await res.json()) as { settings: ManagerSettings };
  return data.settings;
}

export async function resetManagerSettings(): Promise<ManagerSettings> {
  const res = await fetch('/api/settings/reset', { method: 'POST' });
  if (!res.ok) throw new Error('Could not reset settings.');
  const data = (await res.json()) as { settings: ManagerSettings };
  return data.settings;
}

export async function fetchCalls(): Promise<CallRecord[]> {
  const res = await fetch('/api/calls');
  if (!res.ok) throw new Error('Could not load call history.');
  const data = (await res.json()) as { calls: CallRecord[] };
  return data.calls;
}

export async function scoreCall(callId: string): Promise<CallRecord> {
  const res = await fetch(`/api/calls/${encodeURIComponent(callId)}/score`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Could not score call.');
  const data = (await res.json()) as { call: CallRecord };
  return data.call;
}
