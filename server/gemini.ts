import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from './env';

let cachedLiveClient: GoogleGenAI | null = null;
let cachedStandardClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function refreshIfRotated(): string | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (cachedKey !== apiKey) {
    cachedLiveClient = null;
    cachedStandardClient = null;
    cachedKey = apiKey;
  }
  return apiKey;
}

// Live API (BidiGenerateContent) is v1beta-only; SDK 3.x defaults to v1,
// so we pin apiVersion here on a dedicated module-scope client.
export function getLiveAiClient(): GoogleGenAI | null {
  const apiKey = refreshIfRotated();
  if (!apiKey) return null;

  if (!cachedLiveClient) {
    cachedLiveClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveClient;
}

// Shared client for Interactions API (post-call summary & Option C quality score).
export function getAiClient(): GoogleGenAI | null {
  const apiKey = refreshIfRotated();
  if (!apiKey) return null;

  if (!cachedStandardClient) {
    cachedStandardClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedStandardClient;
}
