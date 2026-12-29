import type { Express } from 'express';
import { getGeminiApiKey } from './env';
import { scoreCallRecord } from './qualityScore';
import { sanitizeSettings, VOICE_OPTIONS, type ManagerSettings } from './settings';
import {
  getCallRecord,
  listCallRecords,
  listOrders,
  loadSettings,
  resetDemoData,
  resetSettings,
  saveCallRecord,
  saveSettings,
} from './storage';
import { generateVoicePreview } from './voicePreview';

export function registerApiRoutes(app: Express): void {
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      liveConfigured: Boolean(getGeminiApiKey()),
      model: 'gemini-4-live',
    });
  });

  app.get('/api/orders', async (_req, res) => {
    try {
      const orders = await listOrders();
      res.json({ orders });
    } catch (err) {
      console.error('[api/orders] Failed:', err);
      res.status(502).json({ error: 'Could not load demo orders from Firestore right now.' });
    }
  });

  app.post('/api/reset', async (_req, res) => {
    try {
      const orders = await resetDemoData();
      res.json({ ok: true, orders });
    } catch (err) {
      console.error('[api/reset] Failed:', err);
      res.status(502).json({ error: 'Could not reset demo orders in Firestore right now.' });
    }
  });

  app.get('/api/voices', (_req, res) => {
    res.json({ voices: VOICE_OPTIONS });
  });

  app.post('/api/voices/preview', async (req, res) => {
    try {
      const voice = typeof req.body?.voice === 'string' ? req.body.voice : '';
      const preview = await generateVoicePreview(voice);
      res.json(preview);
    } catch (err) {
      console.error('[api/voices/preview] Failed:', err);
      res.status(502).json({ error: 'Could not generate voice preview right now.' });
    }
  });

  app.get('/api/settings', async (_req, res) => {
    try {
      const settings = await loadSettings();
      res.json({ settings });
    } catch (err) {
      console.error('[api/settings GET] Failed:', err);
      res.status(502).json({ error: 'Could not load manager settings from Firestore.' });
    }
  });

  app.put('/api/settings', async (req, res) => {
    try {
      const incoming = sanitizeSettings((req.body ?? {}) as Partial<ManagerSettings>);
      const saved = await saveSettings(incoming);
      res.json({ settings: saved });
    } catch (err) {
      console.error('[api/settings PUT] Failed:', err);
      res.status(502).json({ error: 'Could not save manager settings right now.' });
    }
  });

  app.post('/api/settings/reset', async (_req, res) => {
    try {
      const settings = await resetSettings();
      res.json({ settings });
    } catch (err) {
      console.error('[api/settings/reset] Failed:', err);
      res.status(502).json({ error: 'Could not reset settings right now.' });
    }
  });

  app.get('/api/calls', async (_req, res) => {
    try {
      const calls = await listCallRecords();
      res.json({ calls });
    } catch (err) {
      console.error('[api/calls] Failed:', err);
      res.status(502).json({ error: 'Could not load call history from Firestore.' });
    }
  });

  app.get('/api/calls/:callId', async (req, res) => {
    try {
      const callId = String(req.params.callId ?? '');
      if (!/^CALL-\d{4}$/.test(callId)) {
        res.status(400).json({ error: 'Invalid call ID.' });
        return;
      }
      const record = await getCallRecord(callId);
      if (!record) {
        res.status(404).json({ error: 'Call record not found.' });
        return;
      }
      res.json({ call: record });
    } catch (err) {
      console.error('[api/calls/:id] Failed:', err);
      res.status(502).json({ error: 'Could not load call record.' });
    }
  });

  app.post('/api/calls/:callId/score', async (req, res) => {
    try {
      const callId = String(req.params.callId ?? '');
      if (!/^CALL-\d{4}$/.test(callId)) {
        res.status(400).json({ error: 'Invalid call ID.' });
        return;
      }
      const record = await getCallRecord(callId);
      if (!record) {
        res.status(404).json({ error: 'Call record not found.' });
        return;
      }
      const qualityScore = await scoreCallRecord(record);
      const updated = { ...record, quality_score: qualityScore };
      await saveCallRecord(updated);
      res.json({ call: updated });
    } catch (err) {
      console.error('[api/calls/:id/score] Failed:', err);
      res.status(502).json({ error: 'Could not generate AI quality assessment right now.' });
    }
  });
}
