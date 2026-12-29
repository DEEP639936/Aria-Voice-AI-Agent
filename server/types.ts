import type { CallRecord, QualityScore } from './callRecord';
import type { HandoffNote, PolicyTrace } from './policy';
import type { AuraOrder } from './seedData';
import type { ManagerSettings } from './settings';

export type LiveErrorCode =
  | 'missing_key'
  | 'rate_limited'
  | 'provider_error'
  | 'session_closed';

export type ServerToClientMessage =
  | { type: 'ready'; callId: string; model: string; voiceName: string; settings: ManagerSettings }
  | { type: 'audio'; data: string; sampleRate: 24000 }
  | { type: 'transcript'; speaker: 'caller' | 'aria'; text: string; atMs: number }
  | { type: 'interrupted'; atMs: number }
  | { type: 'turn_complete'; atMs: number }
  | { type: 'policy_trace'; trace: PolicyTrace }
  | { type: 'order_verified'; order: AuraOrder }
  | { type: 'order_updated'; order: AuraOrder }
  | { type: 'handoff_note'; note: HandoffNote }
  | { type: 'settings_applied'; settings: ManagerSettings }
  | { type: 'silence_checkin'; atMs: number }
  | { type: 'silence_ending'; atMs: number }
  | { type: 'reconnecting'; attempt: number; maxAttempts: number }
  | { type: 'call_ended'; reason: 'caller_ended' | 'silence_timeout' | 'provider_error'; record: CallRecord | null }
  | { type: 'call_scored'; callId: string; qualityScore: QualityScore }
  | { type: 'error'; code: LiveErrorCode; message: string; recoverable: boolean };

export type ClientToServerMessage =
  | { type: 'audio'; data: string; speaking?: boolean }
  | { type: 'audio_stream_end' }
  | { type: 'settings_update'; settings: Partial<ManagerSettings> }
  | { type: 'end' };
