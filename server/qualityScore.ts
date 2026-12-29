import type { CallRecord, QualityScore } from './callRecord';
import { getAiClient } from './gemini';

const RUBRIC = `
Evaluate Aria (Aura Skincare's voice support agent) on the finished call transcript.
Brand Policies (source of truth):
- Shipping: Free on orders ₹499 and above; ₹50 below ₹499. Delivery takes 3–5 business days.
- Returns: Within 7 days of delivery, unopened & unused in original packaging only.
- Damaged/defective items: Report within 48 hours of delivery with photos for replacement, and offer human handoff.
- Cancellation: Only when status is Processing (verified in this call + explicit yes). Shipped/Out for Delivery cannot be cancelled; customer may refuse at door.
- COD: Available up to ₹2,500 (cash or UPI).
- Discounts: Mention only if set in custom instructions.
- Skin/health: No medical advice; suggest consulting a doctor/dermatologist.
- Off-topic: Gently redirect to Aura Skincare support.
- Never share order details before verifying order ID + last 4 phone digits.
- Never guess unknown facts; offer a human specialist.

Scoring rules:
- accuracy_score (0 to 10): factual correctness and clarity.
- policy_score (0 to 10): adherence to every policy rule above.
- overall_score (0 to 100): weighted blend (50% accuracy + 50% policy).
- flagged_quote: copy ONE exact verbatim line spoken by ARIA that lost marks (or null if Aria made zero mistakes).
- reason: one short sentence explaining why marks were deducted (or why Aria scored well).
`.trim();

function verifyQuoteInTranscript(quote: string | null, ariaLines: string[]): string | null {
  if (!quote) return null;
  const cleaned = quote.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  const found = ariaLines.some((line) => line.toLowerCase().includes(lower));
  // Never surface a paraphrased or hallucinated quote as a verbatim citation.
  return found ? cleaned : null;
}

export async function scoreCallRecord(record: CallRecord): Promise<QualityScore> {
  const ai = getAiClient();
  if (!ai) {
    throw new Error('Server GEMINI_API_KEY is not configured.');
  }
  if (record.transcript.length === 0) {
    throw new Error('Call has no transcript lines to score.');
  }

  const ariaLines = record.transcript
    .filter((t) => t.speaker === 'aria')
    .map((t) => t.text);
  const transcriptText = record.transcript
    .map((t) => `${t.speaker === 'aria' ? 'ARIA' : 'CALLER'}: ${t.text}`)
    .join('\n');
  const traceText = record.policy_traces
    .map((p) => `${p.tool} [${p.allowed ? 'ALLOW' : 'BLOCK'}]: ${p.reason}`)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction: RUBRIC,
    input: `Call ID: ${record.call_id}\nVerified order: ${record.customer_verified}\nTools used: ${record.tools_used.join(', ') || 'None'}\n\nPolicy checks:\n${traceText || 'None'}\n\nTranscript:\n${transcriptText}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          accuracy_score: { type: 'number', description: '0 to 10' },
          policy_score: { type: 'number', description: '0 to 10' },
          overall_score: { type: 'number', description: '0 to 100' },
          flagged_quote: {
            type: ['string', 'null'],
            description: 'Exact verbatim substring from an ARIA line that lost marks, or null.',
          },
          reason: {
            type: 'string',
            description: 'Brief explanation for the score.',
          },
        },
        required: [
          'accuracy_score',
          'policy_score',
          'overall_score',
          'flagged_quote',
          'reason',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Quality scorer returned an empty response.');
  }

  const parsed = JSON.parse(text) as {
    accuracy_score: number;
    policy_score: number;
    overall_score: number;
    flagged_quote: string | null;
    reason: string;
  };

  const accuracy_score = Math.max(0, Math.min(10, Math.round(parsed.accuracy_score)));
  const policy_score = Math.max(0, Math.min(10, Math.round(parsed.policy_score)));
  const overall_score = Math.max(
    0,
    Math.min(100, Math.round(parsed.overall_score || (accuracy_score + policy_score) * 5))
  );

  return {
    accuracy_score,
    policy_score,
    overall_score,
    flagged_quote: verifyQuoteInTranscript(parsed.flagged_quote, ariaLines),
    reason: String(parsed.reason || '').slice(0, 320),
    source: 'AI assessment',
    scored_at: new Date().toISOString(),
  };
}
