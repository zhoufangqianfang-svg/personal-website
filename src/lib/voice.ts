export interface VoiceOption {
  id: string;
  label: string;
  hint: string;
}

/**
 * qwen3-tts-flash 支持的英文音色。线上默认用 Serena（温柔，不刺耳）。
 * 这里只放经过确认可用的音色，避免服务端静默回退到默认值。
 */
export const VOICES: VoiceOption[] = [
  { id: 'Serena', label: 'Serena', hint: '温柔女声' },
  { id: 'Cherry', label: 'Cherry', hint: '清亮女声' },
  { id: 'Ethan', label: 'Ethan', hint: '沉稳男声' },
  { id: 'Moon', label: 'Moon', hint: '低音男声' },
  { id: 'Kai', label: 'Kai', hint: '磁性男声' },
  { id: 'Maia', label: 'Maia', hint: '知性女声' },
];

export const DEFAULT_VOICE = 'Serena';

const STORAGE_KEY = 'pickword-voice';

export function isKnownVoice(value: unknown): value is string {
  return typeof value === 'string' && VOICES.some((item) => item.id === value);
}

export function getStoredVoice(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isKnownVoice(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeVoice(value: string) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* 隐私模式下写不进去就只在本页生效 */
  }
}

export function voiceLabel(id: string): string {
  const item = VOICES.find((option) => option.id === id);
  return item ? `${item.label} · ${item.hint}` : id;
}
