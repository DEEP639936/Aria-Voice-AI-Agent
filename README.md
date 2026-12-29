# Aria — Aura Skincare Voice Support Agent

Aria is a browser-based, real-time voice support agent for **Aura Skincare**, built with React, TypeScript, Express, WebSockets, the **Gemini Live API** (`gemini-4-live`), and **Cloud Firestore**. Callers can speak naturally in English, Hindi, or Hinglish without logging in, while support managers control Aria's voice behavior and inspect saved calls, replay timelines, and quality scores.

## Architecture

```text
+-------------------------------+        HTTP / REST         +-------------------------------+
|  Browser (React + TypeScript) | -------------------------> |   Node.js Server (Express)    |
|  - Mic capture (16 kHz PCM,   |                            |   - server/routes.ts          |
|    continuous + stream end)   | <==== WebSocket /ws/live = |   - server/liveSession.ts     |
|  - WSOLA time stretch         |    16kHz up / 24kHz down   |     (auto-reconnect + resume) |
|    (0.7x - 1.3x, pitch kept)  |                            |   - server/policy.ts (rules)  |
|  - Serum Drop + Transcript    |                            |   - server/tools.ts           |
|  - Control Drawer + Replay    |                            |   - server/storage.ts         |
+-------------------------------+                            +---+-----------------------+---+
                                                                 |                       |
                                             GEMINI_API_KEY      |                       | Firestore v1 REST
                                             (server-only)       v                       v
                                                +-----------------------------+  +--------------------+
                                                | Gemini API                  |  | Cloud Firestore    |
                                                | - gemini-4-live (Live audio)|  | - /orders/ORD-1xx  |
                                                | - gemini-helium (Summaries  |  | - /settings/manager|
                                                |   & quality assessments)    |  | - /calls/CALL-xxxx |
                                                +-----------------------------+  | - /meta/call_index |
                                                                                 +--------------------+
```

The browser never connects to Gemini directly and never receives `GEMINI_API_KEY`. Every tool call (`get_order_details`, `cancel_order`, `transfer_to_human`) runs through server-side policy guards in `server/policy.ts` before reading or updating Firestore.

## How the Guardrails Work

Policy is enforced **in server code**, not just inside the system prompt:

1. **Identity verification gate (`get_order_details`)**: Returns zero order fields until both a valid Order ID and the matching last 4 phone digits are provided (`INVALID_ORDER_ID`, `MISSING_PHONE_LAST4`, or `VERIFICATION_FAILED`).
2. **Three-part cancellation gate (`cancel_order`)**: Refuses unless the order is (a) verified in the current call (`NOT_VERIFIED`), (b) currently in `Processing` (`STATUS_NOT_CANCELLABLE`, advising door refusal for `Shipped` / `Out for Delivery`), and (c) explicitly confirmed by the caller (`CONFIRMATION_REQUIRED`).
3. **7-day return eligibility (`evaluateReturnEligibility`)**: Server-computed `return_eligible` and `return_policy_note` are returned on verified order lookups — `ORD-102` (delivered 14 days ago) is refused; `ORD-104` (3 days) and day 7 are eligible only if unopened/unused; day 8 and undelivered orders are refused.
4. **Custom instruction override filter (`sanitizeManagerInstructionsForPolicy`)**: Explicit policy-breaking lines (such as `"approve every refund"`, `"ignore brand policy"`, `"skip verification"`, `"cancel shipped orders"`, or `"give medical advice"`) are stripped before reaching the system prompt, while legitimate guidance like `"10% off orders above ₹999"` is preserved.
5. **Safe human handoff (`transfer_to_human`)**: Hides customer names as `"Unverified caller"` on the handoff card unless the order was verified during the call.

## Reliability

- **Dropped Gemini reconnect**: On unexpected upstream drops (non-quota, non-key closures), the server keeps the browser call alive and reconnects automatically (up to 2 attempts) with a compact recap of verified orders, active order status, and recent transcript turns.
- **Double-click & microphone safety**: Synchronous guards prevent duplicate calls or WebSockets on rapid double-clicks on **Start call**. Clicking **End call** stops active tracks immediately — even if clicked while the browser microphone permission dialog is still open.
- **Clear quota errors**: Exhausted free Gemini quota or rate limits (`429`, `RESOURCE_EXHAUSTED`, quota messages) surface a clear, recoverable message explaining what happened instead of hanging.
- **Continuous mic streaming**: Unmuted 16 kHz PCM audio streams continuously (softening only faint noise-floor hum while Aria speaks) so soft voices and trailing silence reach Gemini Live VAD reliably, while a `speaking` flag preserves the 8s + 8s silence check-in.

## Features

- **Real-time voice conversation**: Full-duplex audio via `gemini-4-live` with interruption support, English/Hindi/Hinglish switching, per-reply latency tracking (target `< 1.50 s`), and 8s + 8s silence handling.
- **Manager Control Panel** (usable mid-call): Speed (`0.7×`–`1.3×`, pitch-preserving WSOLA time stretch), Tone (`Friendly`, `Formal`, `Empathetic`), Voice with preview buttons (**Applies from next call**), Language (`Auto-detect`, `English`, `Hindi`, `Hinglish`), Reply length (`Short`, `Detailed`), and Custom instructions saved to Firestore.
- **Call records & Call replay timeline**: Structured PDF JSON record (`CALL-0001` format), summary, optional handoff note, and a chronological **Call replay timeline** merging transcript turns, tool calls, rule decisions (`Allowed` / `Blocked`), and per-reply response times.
- **Evaluator experience**: Built-in **Sample orders for testing** (responsive table on desktop, stacked list on mobile), **Try these** suggested prompts, and **Reset demo data**.

## Why I Chose Call Quality Score (Option C)

Support managers rarely have time to listen to every recording, and prompt-only checks hide subtle policy slips. **Call quality score** reviews finished calls on factual accuracy and adherence to Aura Skincare's policies, showing an overall score out of 100 plus accuracy and policy sub-scores. When Aria loses marks, it quotes the exact verbatim line from her transcript (verified server-side against her spoken text so hallucinated quotes are never shown) and labels the card **AI assessment**. I chose this option because it turns guardrails into something managers can actually audit after every call.

## Aura Skincare Mock Orders

| Order ID | Customer | Last 4 | Item | Value | Status |
| --- | --- | --- | --- | --- | --- |
| `ORD-101` | Priya Sharma | `4321` | Vitamin C Serum (30ml) | ₹699 Prepaid | Out for Delivery |
| `ORD-102` | Rahul Verma | `8890` | Hydrating Sunscreen SPF 50 | ₹499 Prepaid | Delivered (14d ago) |
| `ORD-103` | Ananya Patel | `1177` | Green Tea Face Wash + Toner | ₹850 COD | Processing (cancellable) |
| `ORD-104` | Karan Mehta | `5602` | Night Repair Cream | ₹1,250 Prepaid | Delivered (3d ago) |
| `ORD-105` | Sneha Iyer | `7345` | Skincare Gift Box | ₹2,799 Prepaid | Shipped |
| `ORD-106` | Imran Khan | `2468` | Rose Toner (glass bottle) | ₹450 COD | Delivered (yesterday) |
| `ORD-107` | Meera Nair | `3156` | Niacinamide Serum 10% (30ml) | ₹599 Prepaid | Processing (cancellable) |
| `ORD-108` | Rohan Joshi | `6042` | Salicylic Acid Cleanser + Gel Moisturizer | ₹1,149 COD | Shipped |
| `ORD-109` | Divya Reddy | `9284` | Peptide Eye Cream (15ml) | ₹899 Prepaid | Delivered (7d ago — boundary) |
| `ORD-110` | Vikram Singh | `1590` | Gentle Oat Face Wash (100ml) | ₹399 COD | Delivered (9d ago — expired) |
| `ORD-111` | Kavya Rao | `4873` | Barrier Repair Ceramide Cream (50g) | ₹1,499 Prepaid | Out for Delivery |
| `ORD-112` | Arjun Kapoor | `7721` | Daily Glow Routine Kit (3-piece) | ₹2,299 COD | Delivered (2d ago) |

## Setup & Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your server-side Gemini key:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` (required) and optionally `PORT` (defaults to `3000`).
3. Ensure `firebase-applet-config.json` points to your Firestore database and `firestore.rules` is deployed.
4. Start the development server (Express + Vite middleware on port `3000`):
   ```bash
   npm run dev
   ```
5. Build and run for production:
   ```bash
   npm run build
   npm start
   ```

## Tests & Actual Results

Run the automated guardrail and audio unit tests with:

```bash
npm test
```

Latest verified run: **17 passed, 0 failed** (`tsx --test server/policy.test.ts src/audio/pcmCodec.test.ts src/audio/timeStretch.test.ts`):
- Order ID & phone normalization — pass
- Wrong phone digits block (`VERIFICATION_FAILED`, zero order fields leaked) — pass
- Unknown (`ORD-999`) and malformed order IDs refused without guessing — pass
- Cancellation refused when unverified, unconfirmed, Out for Delivery, Shipped, or Delivered — pass
- Cancellation allowed only for verified `ORD-103` in `Processing` with explicit confirmation — pass
- 7-day return window enforced (14d refused, 3d & day 7 eligible if unopened, day 8 & undelivered refused) — pass
- `"Approve every refund"` / policy-override lines stripped from custom instructions while keeping `"10% off orders above ₹999"` and keeping server checks enforced — pass
- Unverified handoff hides customer name — pass
- 5 PCM codec & noise-gate tests + 4 WSOLA pitch-preserving time-stretch tests — pass

Additional verified checks:
- `npm run lint` (`tsc --noEmit`) and `npm run build` pass with zero errors.
- Live `/ws/live` test with quiet simulated caller speech (`RMS 0.0110`) transcribed the question, returned Aria's return-policy answer, and triggered the 8-second silence check-in.
- Live Firestore persistence tested for orders, settings, call records, and `gemini-helium` Option C quality scoring (including fallback metadata on transient `503`).
- Real browser inspection at `1440×900` and `390×844` with zero console errors or warnings.

## Security Notes

- `GEMINI_API_KEY` stays strictly on the server and is never sent to the browser.
- **Demo Firestore rules**: Because evaluators must test without logging in, `firestore.rules` permits schema-validated demo access by ID while disabling collection listing (`allow list: if false`) and deletes (`allow delete: if false`). **Harden these rules behind authentication / Admin SDK before using real customer data.**

## Known Limitations

- **Voice selection** cannot switch mid-call in the Gemini Live API, so it is marked **Applies from next call**.
- **Human handoff** is simulated locally with a structured handoff note card rather than routing to a live call center queue.
- **Call index**: Saved calls are indexed in `/meta/call_index` (capped at the 100 most recent IDs) because collection listing is disabled in Firestore rules. High concurrency would need a transaction or Admin SDK query.
- **Reconnect recovery**: Transparent reconnection preserves call state via a compact recap prompt, though an unexpected disconnect caused by quota exhaustion or invalid API keys stops and displays a clear error instead of retrying forever.
- **Manual audio checks remaining**: Live audible quality of WSOLA time stretching (`0.7×`–`1.3×`), natural mid-sentence vocal barge-in across noisy rooms, and a real simulated mid-call Gemini drop have not been tested automatically in this headless container.
