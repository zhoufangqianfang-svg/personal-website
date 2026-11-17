import type { Sense, WordEntry } from '../types';

export interface RawEntry {
  w: string;
  p?: string;
  t: string;
  f?: string;
}

let loadPromise: Promise<Map<string, RawEntry>> | null = null;
let formIndex: Map<string, string> | null = null;

function buildFormIndex(entries: Map<string, RawEntry>): Map<string, string> {
  const index = new Map<string, string>();
  for (const entry of entries.values()) {
    if (!entry.f) continue;
    for (const part of entry.f.split('/')) {
      const [code, value] = part.split(':');
      if (value && FORM_CODES.has(code)) index.set(value.toLowerCase(), entry.w);
    }
  }
  return index;
}

async function fetchDictionary(): Promise<Map<string, RawEntry>> {
  const response = await fetch('/dict/ecdict.json.gz');
  if (!response.ok) throw new Error(`词典加载失败（HTTP ${response.status}）`);
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;

  let payload: RawEntry[];
  if (isGzip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('当前浏览器不支持解压词典，请换 Chrome / Edge');
    }
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    payload = (await new Response(stream).json()) as RawEntry[];
  } else {
    // 有些服务器会按 Content-Encoding: gzip 自动解压，这里直接读 JSON。
    payload = JSON.parse(new TextDecoder().decode(bytes)) as RawEntry[];
  }

  const map = new Map<string, RawEntry>();
  for (const entry of payload) map.set(entry.w, entry);
  formIndex = buildFormIndex(map);
  return map;
}

export function loadDictionary(): Promise<Map<string, RawEntry>> {
  if (!loadPromise) {
    loadPromise = fetchDictionary().catch((error) => {
      loadPromise = null;
      throw error;
    });
  }
  return loadPromise;
}

function normalizePhonetic(value?: string): string {
  if (!value) return '';
  return value
    .replace(/ә/g, 'ə')
    .replace(/:/g, 'ː')
    .replace(/'/g, 'ˈ')
    .trim();
}

function parseSenses(translation: string): Sense[] {
  const POS_MAP: Record<string, string> = { 'a.': 'adj.', 'ad.': 'adv.' };
  return translation
    .split(/\\n|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((line) => {
      const match = line.match(/^([a-z]{1,6}\.)\s*(.+)$/i);
      if (match) {
        const pos = match[1].toLowerCase();
        return { pos: POS_MAP[pos] ?? pos, zh: match[2] };
      }
      return { pos: '', zh: line.replace(/^\[[^\]]+\]\s*/, '') };
    });
}

const FORM_CODES = new Set(['p', 'd', 'i', '3', 's', 'r', 't']);

function toEntry(raw: RawEntry): WordEntry {
  const forms = raw.f
    ? raw.f
        .split('/')
        .map((part) => part.split(':'))
        .filter(([code, value]) => FORM_CODES.has(code) && Boolean(value))
        .map(([, value]) => value)
    : undefined;

  const phonetic = normalizePhonetic(raw.p);

  return {
    word: raw.w,
    us: phonetic,
    uk: phonetic,
    senses: parseSenses(raw.t),
    forms,
  };
}

const SUFFIX_RULES: [RegExp, (stem: string) => string][] = [
  [/ies$/, (s) => `${s.slice(0, -3)}y`],
  [/ied$/, (s) => `${s.slice(0, -3)}y`],
  [/ing$/, (s) => s.slice(0, -3)],
  [/ing$/, (s) => `${s.slice(0, -3)}e`],
  [/ed$/, (s) => s.slice(0, -2)],
  [/ed$/, (s) => `${s.slice(0, -2)}e`],
  [/es$/, (s) => s.slice(0, -2)],
  [/s$/, (s) => s.slice(0, -1)],
  [/ly$/, (s) => s.slice(0, -2)],
  [/er$/, (s) => s.slice(0, -2)],
  [/est$/, (s) => s.slice(0, -3)],
];

/** 在全量词典里查词，会等词典第一次加载完成。 */
export async function lookupFull(word: string): Promise<WordEntry | null> {
  const map = await loadDictionary();
  const lower = word.toLowerCase().replace(/[’']/g, "'");
  const direct = map.get(lower) ?? map.get(lower.replace(/'s$/, ''));
  if (direct) return toEntry(direct);

  if (!formIndex) formIndex = buildFormIndex(map);
  const fromForm = formIndex.get(lower);
  if (fromForm) return toEntry(map.get(fromForm) as RawEntry);

  const candidates = new Set<string>();
  for (const [pattern, reduce] of SUFFIX_RULES) {
    if (pattern.test(lower)) {
      const stem = reduce(lower);
      candidates.add(stem);
      if (/([b-df-hj-np-tv-z])\1$/.test(stem)) candidates.add(stem.slice(0, -1));
      candidates.add(`${stem}e`);
    }
  }
  for (const candidate of candidates) {
    const hit = map.get(candidate) ?? (formIndex.get(candidate) ? map.get(formIndex.get(candidate) as string) : undefined);
    if (hit) return toEntry(hit as RawEntry);
  }

  return null;
}
