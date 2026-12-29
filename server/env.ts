import 'dotenv/config';

export const PORT = Number(process.env.PORT) || 3000;
export const IS_PROD = process.env.NODE_ENV === 'production';

// Keeping the key check behind a helper lets routes report readiness
// without ever reading or returning the secret value itself.
export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key !== 'MY_GEMINI_API_KEY' ? key : undefined;
}
