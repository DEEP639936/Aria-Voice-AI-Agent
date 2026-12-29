export type CallPhase =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'ended'
  | 'error';

export type CallErrorCode =
  | 'mic_denied'
  | 'mic_unavailable'
  | 'ws_dropped'
  | 'missing_key'
  | 'rate_limited'
  | 'provider_error'
  | 'session_closed';

export type OrderStatus =
  | 'Processing'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type ToneOption = 'Friendly' | 'Formal' | 'Empathetic';
export type LanguageOption = 'Auto-detect' | 'English' | 'Hindi' | 'Hinglish';
export type ReplyLengthOption = 'Short' | 'Detailed';

export interface VoiceOption {
  id: string;
  label: string;
  description: string;
}

export interface ManagerSettings {
  speed: number;
  tone: ToneOption;
  voice: string;
  language: LanguageOption;
  reply_length: ReplyLengthOption;
  custom_instructions: string;
  updated_at: string;
}

export interface AuraOrder {
  order_id: string;
  customer_name: string;
  phone_last4: string;
  item: string;
  value_inr: number;
  payment_method: 'Prepaid' | 'COD';
  status: OrderStatus;
  notes: string;
  days_since_delivery?: number;
  cancelled_at?: string;
  updated_at: string;
}

export interface PolicyTrace {
  tool: 'get_order_details' | 'cancel_order' | 'transfer_to_human';
  rule: string;
  allowed: boolean;
  reason: string;
  atMs: number;
}

export interface HandoffNote {
  customer: string;
  order_id: string | null;
  reason: string;
  summary: string;
  atMs: number;
}

export interface TranscriptEntry {
  id: string;
  speaker: 'caller' | 'aria';
  text: string;
  atMs: number;
  replyTimeMs?: number;
}

export interface QualityScore {
  accuracy_score: number;
  policy_score: number;
  overall_score: number;
  flagged_quote: string | null;
  reason: string;
  source: 'AI assessment';
  scored_at: string;
}

export interface CallRecord {
  call_id: string;
  customer_intent: string;
  order_id: string | null;
  customer_verified: boolean;
  resolution_status: string;
  tools_used: string[];
  handed_off_to_human: boolean;
  language: string;
  customer_sentiment: string;
  voice_settings: {
    speed: number;
    tone: ToneOption;
    reply_length: ReplyLengthOption;
  };
  call_summary: string;
  started_at: string;
  ended_at: string;
  duration_sec: number;
  end_reason: 'caller_ended' | 'silence_timeout' | 'provider_error';
  transcript: Array<{ speaker: 'caller' | 'aria'; text: string; atMs: number; replyTimeMs?: number }>;
  policy_traces: PolicyTrace[];
  handoff_note: HandoffNote | null;
  quality_score: QualityScore | null;
}

export interface CallError {
  code: CallErrorCode;
  message: string;
}

export type ServerLiveMessage =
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
  | { type: 'error'; code: CallErrorCode; message: string; recoverable: boolean };
