import type { Accent, Token } from '../types';

/** 80 帧的静音 WAV，用于首次点击时解锁音频播放。 */
const SILENT_WAV =
  'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

let audio: HTMLAudioElement | null = null;
let unlocked = false;
const timers = new Set<number>();
let playbackGeneration = 0;

/**
 * 同一段文字 + 同一种口音只请求一次，之后直接复用这段音频。
 * 生成式 TTS 每次合成的细节会有差别，缓存后重复点击听到的完全一致。
 */
const audioCache = new Map<string, string>();
const CACHE_LIMIT = 200;

function cacheKey(text: string, accent: Accent) {
  return `${accent}\u0000${text}`;
}

function rememberAudio(key: string, url: string) {
  audioCache.set(key, url);
  while (audioCache.size > CACHE_LIMIT) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = audioCache.get(oldestKey);
    audioCache.delete(oldestKey);
    if (oldest && oldest !== audio?.src) URL.revokeObjectURL(oldest);
  }
}

function element(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.preload = 'auto';
  }
  return audio;
}

function clearTimers() {
  for (const id of timers) window.clearTimeout(id);
  timers.clear();
}

/** 在第一次用户手势里调用，绕过移动端的自动播放限制。 */
export async function unlockAudio(): Promise<void> {
  if (unlocked) return;
  const player = element();
  try {
    player.volume = 0;
    player.src = SILENT_WAV;
    await player.play();
    player.pause();
    player.currentTime = 0;
    player.volume = 1;
    unlocked = true;
  } catch {
    /* 解锁失败就等真正播放时再说 */
  }
}

export function stopCloudSpeech() {
  playbackGeneration += 1;
  clearTimers();
  if (!audio) return;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
}

interface CloudOptions {
  accent: Accent;
  tokens?: Token[];
  onWord?: (index: number | null) => void;
  onEnd?: () => void;
  onError?: (message?: string) => void;
}

const pendingAudio = new Map<string, Promise<string>>();

async function resolveAudioUrl(text: string, accent: Accent): Promise<string> {
  const key = cacheKey(text, accent);
  const cached = audioCache.get(key);
  if (cached) return cached;

  const inFlight = pendingAudio.get(key);
  if (inFlight) return inFlight;

  const task = (async () => {
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, accent }),
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(data?.error ?? `朗读失败（HTTP ${response.status}）`);
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    rememberAudio(key, url);
    return url;
  })();

  pendingAudio.set(key, task);
  try {
    return await task;
  } finally {
    pendingAudio.delete(key);
  }
}

/**
 * 用服务端阿里云语音合成朗读，返回音频文件直接播放。
 * 同一段文字会复用第一次合成的音频，保证每次点击听起来一致。
 * @returns 是否成功开始播放
 */
export async function speakCloud(text: string, options: CloudOptions): Promise<boolean> {
  stopCloudSpeech();
  const generation = playbackGeneration;

  try {
    const url = await resolveAudioUrl(text, options.accent);
    if (generation !== playbackGeneration) return false;
    const player = element();

    player.src = url;
    player.volume = 1;

    const scheduleWords = () => {
      const tokens = options.tokens ?? [];
      const words = tokens.filter((token) => token.isWord);
      const duration = player.duration;
      if (!words.length || !Number.isFinite(duration) || duration <= 0) return;

      const totalChars = words.reduce((sum, token) => sum + token.text.length, 0) || 1;
      let elapsed = 0;
      tokens.forEach((token, index) => {
        if (!token.isWord) return;
        const at = (elapsed / totalChars) * duration * 1000;
        elapsed += token.text.length;
        const id = window.setTimeout(() => options.onWord?.(index), at);
        timers.add(id);
      });
    };

    player.onloadedmetadata = scheduleWords;
    player.onended = () => {
      clearTimers();
      options.onWord?.(null);
      options.onEnd?.();
    };
    player.onerror = () => {
      clearTimers();
      options.onError?.('音频播放失败');
      options.onEnd?.();
    };

    await player.play();
    return true;
  } catch (error) {
    options.onError?.((error as Error).message);
    options.onEnd?.();
    return false;
  }
}
