import type { Accent, Token } from '../types';

const timers = new Set<number>();

function clearTimers() {
  for (const id of timers) window.clearTimeout(id);
  timers.clear();
}

export function speechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function stopSpeech() {
  clearTimers();
  if (!speechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* noop */
  }
}

let cachedVoices: SpeechSynthesisVoice[] = [];

export function primeVoices(): SpeechSynthesisVoice[] {
  if (!speechSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) cachedVoices = voices;
  return cachedVoices;
}

export function onVoicesChanged(callback: () => void): () => void {
  if (!speechSupported()) return () => {};
  const handler = () => {
    cachedVoices = window.speechSynthesis.getVoices();
    callback();
  };
  window.speechSynthesis.addEventListener('voiceschanged', handler);
  return () => window.speechSynthesis.removeEventListener('voiceschanged', handler);
}

function scoreVoice(voice: SpeechSynthesisVoice) {
  let score = 0;
  if (voice.localService) score += 4;
  if (/google/i.test(voice.name)) score += 3;
  if (/natural|premium|enhanced/i.test(voice.name)) score += 2;
  if (/samantha|daniel|alex|karen|serena/i.test(voice.name)) score += 1;
  return score;
}

export function pickVoice(accent: Accent): SpeechSynthesisVoice | null {
  const voices = cachedVoices.length ? cachedVoices : primeVoices();
  if (!voices.length) return null;

  const target = accent === 'uk' ? 'en-gb' : 'en-us';
  const exact = voices.filter((v) => v.lang.toLowerCase().replace('_', '-') === target);
  const pool = exact.length ? exact : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (!pool.length) return null;

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] ?? null;
}

export interface SpeakOptions {
  accent: Accent;
  rate?: number;
  tokens?: Token[];
  onStart?: () => void;
  onWord?: (index: number | null) => void;
  onEnd?: () => void;
  onUnsupported?: () => void;
  onUnavailable?: () => void;
}

/**
 * 朗读一段文字。传入 tokens 时，会尝试通过 onboundary 回调把高亮定位到具体单词；
 * 某些浏览器（如 iOS Safari）不派发 boundary 事件，则退化为按词长估算的节奏高亮。
 */
export function speak(text: string, options: SpeakOptions): void {
  stopSpeech();

  if (!speechSupported()) {
    options.onUnsupported?.();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(options.accent);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = options.accent === 'uk' ? 'en-GB' : 'en-US';
  }
  utterance.rate = options.rate ?? 0.92;
  utterance.pitch = 1;

  const tokens = options.tokens ?? [];
  const rate = options.rate ?? 0.92;
  let sawBoundary = false;
  let fallbackStarted = false;
  let lastIndex = -1;
  let started = false;

  const emit = (index: number | null) => {
    if (index === lastIndex) return;
    lastIndex = index ?? -1;
    options.onWord?.(index);
  };

  const watchdogId = window.setTimeout(() => {
    if (!started) options.onUnavailable?.();
  }, 1600);
  timers.add(watchdogId);

  const startFallback = () => {
    if (fallbackStarted || tokens.length === 0) return;
    fallbackStarted = true;
    let elapsed = 0;
    tokens.forEach((token, index) => {
      if (!token.isWord) return;
      const duration = Math.max(110, token.text.length * 56) / rate;
      const delay = elapsed;
      const id = window.setTimeout(() => emit(index), delay);
      timers.add(id);
      elapsed += duration + 55 / rate;
    });
  };

  utterance.onstart = () => {
    started = true;
    window.clearTimeout(watchdogId);
    timers.delete(watchdogId);
    options.onStart?.();
    const id = window.setTimeout(() => {
      if (!sawBoundary) startFallback();
    }, 420);
    timers.add(id);
  };

  utterance.onboundary = (event) => {
    if (typeof event.charIndex !== 'number') return;
    sawBoundary = true;
    const index = tokens.findIndex((t) => event.charIndex >= t.start && event.charIndex < t.end);
    if (index >= 0 && tokens[index]?.isWord) emit(index);
  };

  utterance.onend = () => {
    clearTimers();
    emit(null);
    options.onEnd?.();
  };

  utterance.onerror = (event) => {
    clearTimers();
    emit(null);
    if (event.error !== 'interrupted' && event.error !== 'canceled') {
      options.onUnavailable?.();
    }
    options.onEnd?.();
  };

  try {
    window.speechSynthesis.speak(utterance);
  } catch {
    clearTimers();
    options.onUnsupported?.();
  }
}
