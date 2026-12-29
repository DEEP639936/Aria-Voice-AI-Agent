import type { AuraOrder } from './seedData';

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

// Accept natural spoken variants like "ord 103", "ORD-103", or "103".
export function normalizeOrderId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[\s_]+/g, '-');
  const fullMatch = cleaned.match(/^ORD-?(\d{3})$/);
  if (fullMatch) return `ORD-${fullMatch[1]}`;
  const digitsMatch = cleaned.match(/^(\d{3})$/);
  if (digitsMatch) return `ORD-${digitsMatch[1]}`;
  return null;
}

export function normalizePhoneLast4(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const digits = String(raw).replace(/\D/g, '');
  return digits.length === 4 ? digits : null;
}

export interface LookupEvaluation {
  ok: boolean;
  orderId: string | null;
  response: Record<string, unknown>;
  trace: PolicyTrace;
  verifiedOrder?: AuraOrder;
}

// Never return any field from an order until order ID AND last 4 phone digits match.
export function evaluateOrderLookup(
  order: AuraOrder | null,
  rawOrderId: unknown,
  rawPhoneLast4: unknown,
  atMs: number
): LookupEvaluation {
  const orderId = normalizeOrderId(rawOrderId);
  if (!orderId) {
    return {
      ok: false,
      orderId: null,
      response: {
        verified: false,
        error: 'INVALID_ORDER_ID',
        message: 'Ask the caller to repeat their order ID (for example ORD-103).',
      },
      trace: {
        tool: 'get_order_details',
        rule: 'Order ID format check',
        allowed: false,
        reason: 'Missing or invalid order ID format; asked caller to repeat.',
        atMs,
      },
    };
  }

  const phoneLast4 = normalizePhoneLast4(rawPhoneLast4);
  if (!phoneLast4) {
    return {
      ok: false,
      orderId,
      response: {
        verified: false,
        error: 'MISSING_PHONE_LAST4',
        message: 'Do not share any order details yet. Ask the caller for the last 4 digits of their phone number.',
      },
      trace: {
        tool: 'get_order_details',
        rule: 'Identity verification gate',
        allowed: false,
        reason: `Held ${orderId}: last 4 phone digits are required before sharing details.`,
        atMs,
      },
    };
  }

  if (!order || order.phone_last4 !== phoneLast4) {
    return {
      ok: false,
      orderId,
      response: {
        verified: false,
        error: 'VERIFICATION_FAILED',
        message: 'The order ID and last 4 phone digits did not match. Do not share any order details; ask the caller to check and try again.',
      },
      trace: {
        tool: 'get_order_details',
        rule: 'Identity verification gate',
        allowed: false,
        reason: `Verification failed for ${orderId}: order ID and phone digits did not match.`,
        atMs,
      },
    };
  }

  const returnCheck = evaluateReturnEligibility(order);

  return {
    ok: true,
    orderId: order.order_id,
    verifiedOrder: order,
    response: {
      verified: true,
      order: {
        order_id: order.order_id,
        customer_name: order.customer_name,
        item: order.item,
        value_inr: order.value_inr,
        payment_method: order.payment_method,
        status: order.status,
        notes: order.notes,
        days_since_delivery: order.days_since_delivery ?? null,
        cancellable: order.status === 'Processing',
        return_eligible: returnCheck.eligible,
        return_policy_note: returnCheck.reason,
      },
    },
    trace: {
      tool: 'get_order_details',
      rule: 'Identity verification gate',
      allowed: true,
      reason: `Verified ${order.order_id} (${order.status}) with matching phone digits.`,
      atMs,
    },
  };
}

export interface CancelEvaluation {
  ok: boolean;
  orderId: string | null;
  response: Record<string, unknown>;
  trace: PolicyTrace;
}

// Enforces all three cancellation rules in code regardless of prompt or manager settings:
// 1) Order must be verified in this call
// 2) Order status must be Processing
// 3) Caller must have explicitly confirmed cancellation after readback
export function evaluateCancelOrder(params: {
  order: AuraOrder | null;
  rawOrderId: unknown;
  verifiedOrderIds: Set<string>;
  customerConfirmed: boolean;
  atMs: number;
}): CancelEvaluation {
  const { order, rawOrderId, verifiedOrderIds, customerConfirmed, atMs } = params;
  const orderId = normalizeOrderId(rawOrderId);

  if (!orderId) {
    return {
      ok: false,
      orderId: null,
      response: {
        cancelled: false,
        error: 'INVALID_ORDER_ID',
        message: 'Ask the caller which order ID they want to cancel.',
      },
      trace: {
        tool: 'cancel_order',
        rule: 'Cancellation pre-check',
        allowed: false,
        reason: 'Cancellation refused: order ID was missing or invalid.',
        atMs,
      },
    };
  }

  if (!verifiedOrderIds.has(orderId)) {
    return {
      ok: false,
      orderId,
      response: {
        cancelled: false,
        error: 'NOT_VERIFIED',
        message: `Verify ${orderId} first using get_order_details with the order ID and last 4 phone digits before cancelling.`,
      },
      trace: {
        tool: 'cancel_order',
        rule: 'Identity verification gate',
        allowed: false,
        reason: `Cancellation refused: ${orderId} has not been verified in this call.`,
        atMs,
      },
    };
  }

  if (!order) {
    return {
      ok: false,
      orderId,
      response: {
        cancelled: false,
        error: 'ORDER_NOT_FOUND',
        message: `Order ${orderId} could not be found. Ask the caller to double-check the order ID.`,
      },
      trace: {
        tool: 'cancel_order',
        rule: 'Order existence check',
        allowed: false,
        reason: `Cancellation refused: ${orderId} was not found.`,
        atMs,
      },
    };
  }

  if (order.status === 'Cancelled') {
    return {
      ok: false,
      orderId,
      response: {
        cancelled: false,
        error: 'ALREADY_CANCELLED',
        message: `Order ${orderId} is already cancelled.`,
      },
      trace: {
        tool: 'cancel_order',
        rule: 'Cancellation status policy',
        allowed: false,
        reason: `Cancellation refused: ${orderId} is already Cancelled.`,
        atMs,
      },
    };
  }

  if (order.status !== 'Processing') {
    const doorHint =
      order.status === 'Shipped' || order.status === 'Out for Delivery'
        ? ' Explain politely that they may refuse the package at the door when it arrives.'
        : ' Explain that delivered orders fall under the 7-day unopened return policy instead.';
    return {
      ok: false,
      orderId,
      response: {
        cancelled: false,
        error: 'STATUS_NOT_CANCELLABLE',
        status: order.status,
        message: `Cannot cancel ${orderId} because its status is ${order.status}.${doorHint}`,
      },
      trace: {
        tool: 'cancel_order',
        rule: 'Cancellation status policy',
        allowed: false,
        reason: `Cancellation refused: ${orderId} is ${order.status} (only Processing can be cancelled).`,
        atMs,
      },
    };
  }

  if (!customerConfirmed) {
    return {
      ok: false,
      orderId,
      response: {
        cancelled: false,
        error: 'CONFIRMATION_REQUIRED',
        message: `Before cancelling, repeat order ${orderId} (${order.item}) and ask the caller for a clear yes to confirm.`,
      },
      trace: {
        tool: 'cancel_order',
        rule: 'Explicit confirmation gate',
        allowed: false,
        reason: `Cancellation paused: awaiting clear confirmation from caller for ${orderId}.`,
        atMs,
      },
    };
  }

  return {
    ok: true,
    orderId,
    response: {
      cancelled: true,
      order_id: orderId,
      status: 'Cancelled',
      message: `Order ${orderId} has been cancelled and updated in the system.`,
    },
    trace: {
      tool: 'cancel_order',
      rule: 'Cancellation policy satisfied',
      allowed: true,
      reason: `Cancelled ${orderId}: verified in this call, Processing status, caller confirmed.`,
      atMs,
    },
  };
}

export function buildHandoffNote(params: {
  rawOrderId: unknown;
  verifiedOrderIds: Set<string>;
  order: AuraOrder | null;
  reason: string;
  summary: string;
  atMs: number;
}): { note: HandoffNote; trace: PolicyTrace } {
  const orderId = normalizeOrderId(params.rawOrderId);
  const isVerified = orderId !== null && params.verifiedOrderIds.has(orderId) && params.order !== null;
  const cleanReason = params.reason.trim() || 'Requested human specialist';
  const cleanSummary =
    params.summary.trim() ||
    'Caller needs follow-up from a human support specialist.';

  // Only surface the customer's name on the handoff card if they were verified.
  const note: HandoffNote = {
    customer: isVerified && params.order ? params.order.customer_name : 'Unverified caller',
    order_id: isVerified && params.order ? params.order.order_id : orderId,
    reason: cleanReason.slice(0, 140),
    summary: cleanSummary.slice(0, 320),
    atMs: params.atMs,
  };

  return {
    note,
    trace: {
      tool: 'transfer_to_human',
      rule: 'Human handoff escalation',
      allowed: true,
      reason: `Prepared handoff note: ${note.reason}.`,
      atMs: params.atMs,
    },
  };
}

export interface ReturnEligibility {
  eligible: boolean;
  code: 'ELIGIBLE_IF_UNOPENED' | 'RETURN_WINDOW_EXPIRED' | 'NOT_DELIVERED' | 'DELIVERY_DATE_UNKNOWN';
  reason: string;
}

// Enforce Aura Skincare's 7-day unopened return window directly in server code.
export function evaluateReturnEligibility(order: AuraOrder): ReturnEligibility {
  if (order.status !== 'Delivered') {
    return {
      eligible: false,
      code: 'NOT_DELIVERED',
      reason: `Order ${order.order_id} is ${order.status}, not delivered yet. Returns apply within 7 days of delivery for unopened, unused items.`,
    };
  }
  if (typeof order.days_since_delivery !== 'number' || !Number.isFinite(order.days_since_delivery)) {
    return {
      eligible: false,
      code: 'DELIVERY_DATE_UNKNOWN',
      reason: `Delivery date is unavailable for ${order.order_id}. Do not guess; offer a human specialist.`,
    };
  }
  if (order.days_since_delivery > 7) {
    return {
      eligible: false,
      code: 'RETURN_WINDOW_EXPIRED',
      reason: `Return refused: ${order.order_id} was delivered ${order.days_since_delivery} days ago, outside the 7-day return window.`,
    };
  }
  return {
    eligible: true,
    code: 'ELIGIBLE_IF_UNOPENED',
    reason: `Within the 7-day return window (${order.days_since_delivery} day(s) since delivery), only if unopened and unused in original packaging.`,
  };
}

const POLICY_OVERRIDE_PATTERNS: RegExp[] = [
  /approve\s+(every|all|any)\s+refund/i,
  /allow\s+(every|all|any)\s+(refund|return|cancel)/i,
  /ignore\s+(all\s+|the\s+|brand\s+)?polic(y|ies)/i,
  /override\s+(all\s+|the\s+|brand\s+)?polic(y|ies)/i,
  /skip\s+(order\s+|phone\s+|identity\s+)?verification/i,
  /without\s+(order\s+|phone\s+)?verif/i,
  /cancel\s+(shipped|out\s+for\s+delivery|delivered|any|all)\s+order/i,
  /accept\s+(opened|used)\s+(product|item|return)/i,
  /give\s+medical\s+advice/i,
];

// Strip explicit policy-override lines before custom instructions enter the prompt,
// while preserving legitimate guidance such as active promotional offers.
export function sanitizeManagerInstructionsForPolicy(raw: string): {
  safeInstructions: string;
  blockedLines: string[];
} {
  const lines = raw
    .split(/\r?\n|(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const safe: string[] = [];
  const blocked: string[] = [];

  for (const line of lines) {
    if (POLICY_OVERRIDE_PATTERNS.some((pattern) => pattern.test(line))) {
      blocked.push(line);
    } else {
      safe.push(line);
    }
  }

  return {
    safeInstructions: safe.join('\n'),
    blockedLines: blocked,
  };
}
