import { getAiClient } from './gemini';
import type { HandoffNote, PolicyTrace } from './policy';
import type { ToneOption, ReplyLengthOption } from './settings';

export interface TranscriptItem {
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

// Core JSON structure matches PDF Feature 5 verbatim, plus details for History view.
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
  transcript: TranscriptItem[];
  policy_traces: PolicyTrace[];
  handoff_note: HandoffNote | null;
  quality_score: QualityScore | null;
}

function inferFallbackIntent(toolsUsed: string[], handedOff: boolean): string {
  if (toolsUsed.includes('cancel_order')) return 'CANCEL_ORDER';
  if (handedOff) return 'HUMAN_HANDOFF';
  if (toolsUsed.includes('get_order_details')) return 'ORDER_STATUS';
  return 'GENERAL_INQUIRY';
}

function inferFallbackResolution(
  orderCancelled: boolean,
  handedOff: boolean,
  endReason: string
): string {
  if (orderCancelled || handedOff) return handedOff ? 'ESCALATED' : 'RESOLVED';
  if (endReason === 'silence_timeout') return 'UNRESOLVED';
  return 'RESOLVED';
}

function inferFallbackLanguage(transcript: TranscriptItem[]): string {
  const joined = transcript.map((t) => t.text).join(' ');
  const hasDevanagari = /[\u0900-\u097F]/.test(joined);
  const hasLatin = /[a-zA-Z]/.test(joined);
  if (hasDevanagari && hasLatin) return 'Hinglish';
  if (hasDevanagari) return 'Hindi';
  return 'English';
}

export async function buildCallRecord(params: {
  callId: string;
  startedAtIso: string;
  endedAtIso: string;
  durationSec: number;
  endReason: 'caller_ended' | 'silence_timeout' | 'provider_error';
  orderId: string | null;
  customerVerified: boolean;
  orderCancelled: boolean;
  toolsUsed: string[];
  handedOffToHuman: boolean;
  voiceSettings: { speed: number; tone: ToneOption; reply_length: ReplyLengthOption };
  transcript: TranscriptItem[];
  policyTraces: PolicyTrace[];
  handoffNote: HandoffNote | null;
}): Promise<CallRecord> {
  const uniqueTools = Array.from(new Set(params.toolsUsed));
  let customer_intent = inferFallbackIntent(uniqueTools, params.handedOffToHuman);
  let resolution_status = inferFallbackResolution(
    params.orderCancelled,
    params.handedOffToHuman,
    params.endReason
  );
  let language = inferFallbackLanguage(params.transcript);
  let customer_sentiment = 'NEUTRAL';
  let call_summary = params.orderCancelled && params.orderId
    ? `Customer verified and cancelled ${params.orderId}.`
    : params.handedOffToHuman
    ? `Call was escalated to a human specialist${params.handoffNote?.reason ? `: ${params.handoffNote.reason}` : '.'}`
    : params.transcript.length > 0
    ? `Call lasted ${params.durationSec}s with ${params.transcript.length} recorded ${params.transcript.length === 1 ? 'turn' : 'turns'}.`
    : 'Call ended before any conversation occurred.';

  const ai = getAiClient();
  if (ai && params.transcript.length >= 2) {
    const transcriptText = params.transcript
      .map((t) => `${t.speaker.toUpperCase()}: ${t.text}`)
      .join('\n');
    const traceText = params.policyTraces
      .map((p) => `${p.tool} [${p.allowed ? 'ALLOW' : 'BLOCK'}]: ${p.reason}`)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'Summarize an Aura Skincare support call strictly from the provided transcript and tool log. Never invent facts.',
        input: `Transcript:\n${transcriptText}\n\nTool checks:\n${traceText || 'None'}\n\nOrder cancelled: ${params.orderCancelled}\nHanded off: ${params.handedOffToHuman}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              customer_intent: {
                type: 'string',
                description:
                  'Short snake-case uppercase label such as ORDER_STATUS, CANCEL_ORDER, RETURN_REQUEST, DAMAGED_ITEM, POLICY_QUESTION, or HUMAN_HANDOFF.',
              },
              resolution_status: {
                type: 'string',
                enum: ['RESOLVED', 'ESCALATED', 'UNRESOLVED'],
              },
              language: {
                type: 'string',
                enum: ['English', 'Hindi', 'Hinglish'],
              },
              customer_sentiment: {
                type: 'string',
                enum: ['POSITIVE', 'NEUTRAL', 'FRUSTRATED'],
              },
              call_summary: {
                type: 'string',
                description: 'One or two factual sentences summarizing the call.',
              },
            },
            required: [
              'customer_intent',
              'resolution_status',
              'language',
              'customer_sentiment',
              'call_summary',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (rawJson) {
        const parsed = JSON.parse(rawJson) as {
          customer_intent?: string;
          resolution_status?: string;
          language?: string;
          customer_sentiment?: string;
          call_summary?: string;
        };
        if (parsed.customer_intent) customer_intent = parsed.customer_intent.slice(0, 64);
        if (parsed.resolution_status) resolution_status = parsed.resolution_status.slice(0, 32);
        if (parsed.language) language = parsed.language.slice(0, 32);
        if (parsed.customer_sentiment) customer_sentiment = parsed.customer_sentiment.slice(0, 32);
        if (parsed.call_summary) call_summary = parsed.call_summary.slice(0, 900);
      }
    } catch (err) {
      console.error(`[callRecord:${params.callId}] Summary model failed, kept factual metadata:`, err);
    }
  }

  return {
    call_id: params.callId,
    customer_intent,
    order_id: params.orderId,
    customer_verified: params.customerVerified,
    resolution_status,
    tools_used: uniqueTools,
    handed_off_to_human: params.handedOffToHuman,
    language,
    customer_sentiment,
    voice_settings: params.voiceSettings,
    call_summary,
    started_at: params.startedAtIso,
    ended_at: params.endedAtIso,
    duration_sec: params.durationSec,
    end_reason: params.endReason,
    transcript: params.transcript.slice(0, 280),
    policy_traces: params.policyTraces.slice(0, 80),
    handoff_note: params.handoffNote,
    quality_score: null,
  };
}
