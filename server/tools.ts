import { Type, type FunctionDeclaration } from '@google/genai';
import {
  buildHandoffNote,
  evaluateCancelOrder,
  evaluateOrderLookup,
  normalizeOrderId,
  type HandoffNote,
  type PolicyTrace,
} from './policy';
import type { AuraOrder } from './seedData';
import { cancelOrderInStore, getOrderById } from './storage';

export interface CallToolContext {
  verifiedOrderIds: Set<string>;
}

export interface ToolExecutionResult {
  response: Record<string, unknown>;
  trace: PolicyTrace;
  verifiedOrder?: AuraOrder;
  updatedOrder?: AuraOrder;
  handoffNote?: HandoffNote;
}

// Exact three tool names required by PDF Feature 4.
export const ARIA_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_order_details',
    description:
      'Looks up an Aura Skincare order. Requires BOTH the order ID (e.g., ORD-103) and the last 4 digits of the customer phone number. Never share order details unless this returns verified: true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: {
          type: Type.STRING,
          description: 'The order ID given by the caller, such as ORD-103.',
        },
        phone_last4: {
          type: Type.STRING,
          description: 'The last 4 digits of the phone number linked to the order.',
        },
      },
      required: ['order_id', 'phone_last4'],
    },
  },
  {
    name: 'cancel_order',
    description:
      'Cancels an Aura Skincare order ONLY after verifying it with get_order_details in this call, confirming status is Processing, and getting a clear yes from the caller after repeating which order will be cancelled.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: {
          type: Type.STRING,
          description: 'The verified order ID to cancel, such as ORD-103.',
        },
        customer_confirmed: {
          type: Type.BOOLEAN,
          description:
            'True only if you already repeated the order ID/item and the caller clearly said yes to cancelling it.',
        },
      },
      required: ['order_id', 'customer_confirmed'],
    },
  },
  {
    name: 'transfer_to_human',
    description:
      'Escalates the call to a human specialist when an item arrived damaged/defective, the caller asks for a human, or brand policy does not cover their question.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: {
          type: Type.STRING,
          description: 'Optional order ID if one was discussed.',
        },
        reason: {
          type: Type.STRING,
          description: 'Short reason for handing off to a human agent.',
        },
        summary: {
          type: Type.STRING,
          description: 'Brief 1–2 sentence summary so the caller never has to repeat themselves.',
        },
      },
      required: ['reason', 'summary'],
    },
  },
];

export async function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  ctx: CallToolContext,
  atMs: number
): Promise<ToolExecutionResult> {
  try {
    if (name === 'get_order_details') {
      const normalizedId = normalizeOrderId(args.order_id);
      const order = normalizedId ? await getOrderById(normalizedId) : null;
      const result = evaluateOrderLookup(order, args.order_id, args.phone_last4, atMs);

      if (result.ok && result.verifiedOrder) {
        ctx.verifiedOrderIds.add(result.verifiedOrder.order_id);
        return {
          response: result.response,
          trace: result.trace,
          verifiedOrder: result.verifiedOrder,
        };
      }
      return { response: result.response, trace: result.trace };
    }

    if (name === 'cancel_order') {
      const normalizedId = normalizeOrderId(args.order_id);
      const order = normalizedId ? await getOrderById(normalizedId) : null;
      const customerConfirmed = args.customer_confirmed === true;

      const check = evaluateCancelOrder({
        order,
        rawOrderId: args.order_id,
        verifiedOrderIds: ctx.verifiedOrderIds,
        customerConfirmed,
        atMs,
      });

      if (!check.ok || !check.orderId) {
        return { response: check.response, trace: check.trace };
      }

      const updatedOrder = await cancelOrderInStore(check.orderId);
      return {
        response: check.response,
        trace: check.trace,
        updatedOrder,
      };
    }

    if (name === 'transfer_to_human') {
      const normalizedId = normalizeOrderId(args.order_id);
      const order =
        normalizedId && ctx.verifiedOrderIds.has(normalizedId)
          ? await getOrderById(normalizedId)
          : null;

      const { note, trace } = buildHandoffNote({
        rawOrderId: args.order_id,
        verifiedOrderIds: ctx.verifiedOrderIds,
        order,
        reason: typeof args.reason === 'string' ? args.reason : '',
        summary: typeof args.summary === 'string' ? args.summary : '',
        atMs,
      });

      return {
        response: {
          handed_off: true,
          note,
          message:
            'Tell the caller warmly that you are connecting them to a human specialist and have shared a short summary so they will not need to repeat themselves.',
        },
        trace,
        handoffNote: note,
      };
    }

    return {
      response: { error: 'UNKNOWN_TOOL', message: 'That action is not supported.' },
      trace: {
        tool: 'transfer_to_human',
        rule: 'Tool allowlist check',
        allowed: false,
        reason: `Blocked unknown tool request: ${name}.`,
        atMs,
      },
    };
  } catch (err) {
    console.error(`[tools] Error executing ${name}:`, err);
    return {
      response: {
        error: 'STORAGE_ERROR',
        message:
          'I could not reach the order system right now. Apologize briefly and offer to connect the caller to a human specialist.',
      },
      trace: {
        tool:
          name === 'cancel_order'
            ? 'cancel_order'
            : name === 'get_order_details'
            ? 'get_order_details'
            : 'transfer_to_human',
        rule: 'System availability guard',
        allowed: false,
        reason: `Order database call failed while running ${name}.`,
        atMs,
      },
    };
  }
}
