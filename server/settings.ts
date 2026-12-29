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

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'Zephyr',
    label: 'Zephyr',
    description: 'Warm and welcoming',
  },
  {
    id: 'Kore',
    label: 'Kore',
    description: 'Calm and composed',
  },
  {
    id: 'Aoede',
    label: 'Aoede',
    description: 'Bright and gentle',
  },
];

const VALID_TONES: ToneOption[] = ['Friendly', 'Formal', 'Empathetic'];
const VALID_LANGUAGES: LanguageOption[] = ['Auto-detect', 'English', 'Hindi', 'Hinglish'];
const VALID_LENGTHS: ReplyLengthOption[] = ['Short', 'Detailed'];
const VALID_VOICE_IDS = new Set(VOICE_OPTIONS.map((v) => v.id));

export function createDefaultSettings(nowIso = new Date().toISOString()): ManagerSettings {
  return {
    speed: 1.0,
    tone: 'Friendly',
    voice: 'Zephyr',
    language: 'Auto-detect',
    reply_length: 'Short',
    custom_instructions: '',
    updated_at: nowIso,
  };
}

// Clamps and validates incoming settings so neither API callers nor malformed
// Firestore documents can bypass allowed ranges or enums.
export function sanitizeSettings(raw: Partial<ManagerSettings>): ManagerSettings {
  const defaults = createDefaultSettings();
  const speedNum = typeof raw.speed === 'number' && Number.isFinite(raw.speed) ? raw.speed : defaults.speed;
  const speed = Math.round(Math.max(0.7, Math.min(1.3, speedNum)) * 100) / 100;
  const tone = VALID_TONES.includes(raw.tone as ToneOption) ? (raw.tone as ToneOption) : defaults.tone;
  const voice =
    typeof raw.voice === 'string' && VALID_VOICE_IDS.has(raw.voice)
      ? raw.voice
      : defaults.voice;
  const language = VALID_LANGUAGES.includes(raw.language as LanguageOption)
    ? (raw.language as LanguageOption)
    : defaults.language;
  const reply_length = VALID_LENGTHS.includes(raw.reply_length as ReplyLengthOption)
    ? (raw.reply_length as ReplyLengthOption)
    : defaults.reply_length;
  const custom_instructions =
    typeof raw.custom_instructions === 'string'
      ? raw.custom_instructions.trim().slice(0, 1000)
      : '';

  return {
    speed,
    tone,
    voice,
    language,
    reply_length,
    custom_instructions,
    updated_at: new Date().toISOString(),
  };
}
