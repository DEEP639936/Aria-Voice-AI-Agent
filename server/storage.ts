import fs from 'node:fs';
import path from 'node:path';
import type { CallRecord } from './callRecord';
import { createSeedOrders, type AuraOrder, type OrderStatus, type PaymentMethod } from './seedData';
import { createDefaultSettings, sanitizeSettings, type ManagerSettings } from './settings';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

let cachedConfig: FirebaseAppletConfig | null = null;

function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  cachedConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedConfig;
}

function getDocUrl(collectionPath: string, docId: string): string {
  const cfg = getFirebaseConfig();
  return `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents/${collectionPath}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`;
}

function toFirestoreValue(val: unknown): FirestoreValue {
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'boolean') return { booleanValue: val };
  if (val === null || val === undefined) return { nullValue: null };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function objectToFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function fieldsToObject(doc: FirestoreDocument): Record<string, unknown> | null {
  if (!doc.fields) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function toOrder(raw: Record<string, unknown> | null): AuraOrder | null {
  if (!raw || typeof raw.order_id !== 'string' || typeof raw.customer_name !== 'string') {
    return null;
  }
  const order: AuraOrder = {
    order_id: raw.order_id,
    customer_name: raw.customer_name,
    phone_last4: String(raw.phone_last4 ?? ''),
    item: String(raw.item ?? ''),
    value_inr: Number(raw.value_inr ?? 0),
    payment_method: raw.payment_method === 'COD' ? 'COD' : ('Prepaid' as PaymentMethod),
    status: String(raw.status ?? 'Processing') as OrderStatus,
    notes: String(raw.notes ?? ''),
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
  };
  if (typeof raw.days_since_delivery === 'number') {
    order.days_since_delivery = raw.days_since_delivery;
  }
  if (typeof raw.cancelled_at === 'string') {
    order.cancelled_at = raw.cancelled_at;
  }
  return order;
}

async function patchDoc(
  collectionPath: string,
  docId: string,
  data: Record<string, unknown>,
  updateMask?: string[]
): Promise<FirestoreDocument> {
  let url = getDocUrl(collectionPath, docId);
  if (updateMask && updateMask.length > 0) {
    const maskQuery = updateMask
      .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
      .join('&');
    url = `${url}&${maskQuery}`;
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: objectToFields(data) }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Firestore PATCH ${collectionPath}/${docId} failed (${res.status}): ${body}`);
  }
  return (await res.json()) as FirestoreDocument;
}

async function getDocRaw(
  collectionPath: string,
  docId: string
): Promise<Record<string, unknown> | null> {
  const res = await fetch(getDocUrl(collectionPath, docId));
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Firestore GET ${collectionPath}/${docId} failed (${res.status}): ${body}`);
  }
  return fieldsToObject((await res.json()) as FirestoreDocument);
}

// --- Orders (ORD-101..ORD-112) ---

const SEED_ORDER_IDS = [
  'ORD-101',
  'ORD-102',
  'ORD-103',
  'ORD-104',
  'ORD-105',
  'ORD-106',
  'ORD-107',
  'ORD-108',
  'ORD-109',
  'ORD-110',
  'ORD-111',
  'ORD-112',
];

export async function listOrders(): Promise<AuraOrder[]> {
  const results = await Promise.all(SEED_ORDER_IDS.map((id) => getOrderById(id)));
  const orders = results.filter((item): item is AuraOrder => item !== null);
  if (orders.length < SEED_ORDER_IDS.length) {
    return resetDemoData();
  }
  return orders;
}

export async function getOrderById(orderId: string): Promise<AuraOrder | null> {
  return toOrder(await getDocRaw('orders', orderId));
}

export async function cancelOrderInStore(orderId: string): Promise<AuraOrder> {
  const nowIso = new Date().toISOString();
  const doc = await patchDoc(
    'orders',
    orderId,
    { status: 'Cancelled', cancelled_at: nowIso, updated_at: nowIso },
    ['status', 'cancelled_at', 'updated_at']
  );
  const updated = toOrder(fieldsToObject(doc));
  if (!updated) throw new Error(`Firestore returned invalid order after cancelling ${orderId}`);
  return updated;
}

export async function resetDemoData(): Promise<AuraOrder[]> {
  const seeds = createSeedOrders(new Date().toISOString());
  await Promise.all(
    seeds.map((order) => patchDoc('orders', order.order_id, order as unknown as Record<string, unknown>))
  );
  return seeds;
}

// --- Manager Settings (/settings/manager) ---

export async function loadSettings(): Promise<ManagerSettings> {
  const raw = await getDocRaw('settings', 'manager');
  if (!raw) {
    const defaults = createDefaultSettings();
    await patchDoc('settings', 'manager', defaults as unknown as Record<string, unknown>);
    return defaults;
  }
  return sanitizeSettings(raw as Partial<ManagerSettings>);
}

export async function saveSettings(input: Partial<ManagerSettings>): Promise<ManagerSettings> {
  const clean = sanitizeSettings(input);
  await patchDoc('settings', 'manager', clean as unknown as Record<string, unknown>);
  return clean;
}

export async function resetSettings(): Promise<ManagerSettings> {
  const defaults = createDefaultSettings();
  await patchDoc('settings', 'manager', defaults as unknown as Record<string, unknown>);
  return defaults;
}

// --- Call Records (/meta/call_index + /calls/{call_id}) ---

interface CallIndexDoc {
  ids: string[];
  next_seq: number;
}

async function getCallIndex(): Promise<CallIndexDoc> {
  const raw = await getDocRaw('meta', 'call_index');
  if (!raw) {
    return { ids: [], next_seq: 1 };
  }
  const ids = Array.isArray(raw.ids)
    ? raw.ids.filter((id): id is string => typeof id === 'string')
    : [];
  const next_seq =
    typeof raw.next_seq === 'number' && Number.isFinite(raw.next_seq) && raw.next_seq >= 1
      ? Math.floor(raw.next_seq)
      : ids.length + 1;
  return { ids, next_seq };
}

export async function allocateNextCallId(): Promise<string> {
  const index = await getCallIndex();
  const seq = index.next_seq;
  const callId = `CALL-${String(seq).padStart(4, '0')}`;
  await patchDoc('meta', 'call_index', {
    ids: index.ids,
    next_seq: seq + 1,
    updated_at: new Date().toISOString(),
  });
  return callId;
}

export async function saveCallRecord(record: CallRecord): Promise<CallRecord> {
  await patchDoc('calls', record.call_id, record as unknown as Record<string, unknown>);
  const index = await getCallIndex();
  const filtered = index.ids.filter((id) => id !== record.call_id);
  const updatedIds = [record.call_id, ...filtered].slice(0, 100);
  const numeric = Number(record.call_id.replace('CALL-', '')) || 0;
  await patchDoc('meta', 'call_index', {
    ids: updatedIds,
    next_seq: Math.max(index.next_seq, numeric + 1),
    updated_at: new Date().toISOString(),
  });
  return record;
}

export async function getCallRecord(callId: string): Promise<CallRecord | null> {
  const raw = await getDocRaw('calls', callId);
  if (!raw || typeof raw.call_id !== 'string') return null;
  return raw as unknown as CallRecord;
}

export async function listCallRecords(): Promise<CallRecord[]> {
  const index = await getCallIndex();
  const recentIds = index.ids.slice(0, 40);
  if (recentIds.length === 0) return [];
  const docs = await Promise.all(recentIds.map((id) => getCallRecord(id)));
  return docs.filter((item): item is CallRecord => item !== null);
}
