import * as Tesseract from 'tesseract.js';
import type { Sentence } from '../types';

export interface OcrProgress {
  progress: number;
  label: string;
  stage: 'load' | 'recognize' | 'rebuild';
}

export interface OcrOutcome {
  sentences: Sentence[];
  confidence: number;
  rawText: string;
}

let workerPromise: Promise<Tesseract.Worker> | null = null;
let progressSink: ((message: Tesseract.LoggerMessage) => void) | null = null;

const STAGE_LABELS: Record<string, { stage: OcrProgress['stage']; label: string }> = {
  'loading tesseract core': { stage: 'load', label: '加载识别引擎' },
  'initializing tesseract': { stage: 'load', label: '初始化识别引擎' },
  'loading language traineddata': { stage: 'load', label: '加载英文模型' },
  'initializing api': { stage: 'load', label: '准备识别' },
  'recognizing text': { stage: 'recognize', label: '识别文字' },
};

function getWorker(): Promise<Tesseract.Worker> {
  if (!workerPromise) {
    workerPromise = Tesseract.createWorker('eng', 1, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr/core',
      langPath: '/ocr/lang',
      gzip: true,
      logger: (message) => progressSink?.(message),
      errorHandler: (error) => {
        console.error('[ocr]', error);
      },
    }).catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

/** 把图片缩到合适尺寸，并做灰度 + 轻度对比度拉伸，提升识别率。 */
async function prepareImage(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const maxWidth = 1700;
  const maxHeight = 2300;
  const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('浏览器不支持图片处理');

  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  let min = 255;
  let max = 0;

  for (let i = 0; i < data.length; i += 4) {
    const value = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    if (value < min) min = value;
    if (value > max) max = value;
  }

  const range = Math.max(1, max - min);
  for (let i = 0; i < data.length; i += 4) {
    const stretched = ((data[i] - min) / range) * 255;
    const contrasted = Math.max(0, Math.min(255, (stretched - 128) * 1.08 + 128));
    data[i] = contrasted;
    data[i + 1] = contrasted;
    data[i + 2] = contrasted;
  }
  context.putImageData(image, 0, 0);

  return canvas;
}

function joinLines(lines: string[]): string {
  let result = '';
  for (const line of lines) {
    if (!line) continue;
    if (!result) {
      result = line;
    } else if (/-$/.test(result) && /^[a-z]/.test(line)) {
      result = result.slice(0, -1) + line;
    } else {
      result += ` ${line}`;
    }
  }
  return result.trim();
}

const POS_TOKENS = new Set([
  'n',
  'v',
  'adj',
  'adv',
  'prep',
  'pron',
  'conj',
  'num',
  'art',
  'int',
  'vt',
  'vi',
  'aux',
  'det',
  'pl',
  'abbr',
  'phr',
]);

const HEADER_RE =
  /^(unit|lesson|module|chapter|part|section|vocabulary|word list|new words|key words|word bank|useful expressions|language points|words and expressions|notes?|exercises?|grammar|reading|self[- ]?check|appendix|contents?)\b/i;

/** 丢掉音标、中文、词性标记；保留英文单词、数字和标点。 */
export function cleanLine(raw: string): string {
  const line = raw
    .replace(/\/[^/\n]{1,48}\//g, ' ')
    .replace(/\[[^\]\n]{1,48}\]/g, ' ')
    .replace(/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+/g, ' ');

  const hasLetter = /[A-Za-z]/.test(line);
  const tokens = line
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => {
      const core = token.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
      if (!core) return false;
      if (!/^[A-Za-z0-9][A-Za-z0-9'’\-.,%]*$/.test(core)) return false;
      // 纯数字行多半是页码，丢掉；和英文同行的数字（年份、数量、价格）保留。
      if (!/[A-Za-z]/.test(core) && !hasLetter) return false;
      if (POS_TOKENS.has(core.toLowerCase())) return false;
      return true;
    });

  return tokens
    .join(' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim();
}

function isUsefulLine(cleaned: string): boolean {
  if (!cleaned) return false;
  const words = cleaned.split(/\s+/).filter((word) => /[A-Za-z]{2}/.test(word));
  if (!words.length) return false;
  if (HEADER_RE.test(cleaned) && words.length <= 4) return false;
  return true;
}

/**
 * OCR 会把音标和中文误认成 "ERER"、"BH"、"Vv." 这类字母垃圾。
 * 短句里出现这种词，基本可以判定是词汇表条目而不是正文。
 */
export function looksLikeNoise(line: string): boolean {
  const tokens = line.split(/\s+/).filter(Boolean);
  const words = tokens.filter((token) => /[A-Za-z]/.test(token));
  const suspicious = words.filter((token) => {
    const core = token.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
    if (!core) return false;
    if (/^[A-Z]{2,}$/.test(core)) return true;
    if (/^[A-Z][a-z]$/.test(core)) return true;
    if (/[a-z][A-Z]/.test(core)) return true;
    return false;
  });

  if (suspicious.length >= 2) return true;
  if (words.length <= 4 && suspicious.length > 0) return true;
  return false;
}

/** 把 OCR 的整页文字切成干净段落。 */
function paragraphsFromText(text: string): string[] {
  const chunks = text.split(/\n\s*\n/);
  const paragraphs: string[] = [];
  let last = '';

  for (const chunk of chunks) {
    const lines: string[] = [];
    let previous = '';
    for (const raw of chunk.split('\n')) {
      const cleaned = cleanLine(raw);
      if (!isUsefulLine(cleaned)) continue;
      if (cleaned === previous) continue;
      lines.push(cleaned);
      previous = cleaned;
    }
    const joined = joinLines(lines);
    if (!joined || joined === last) continue;
    paragraphs.push(joined);
    last = joined;
  }

  return paragraphs;
}

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'st',
  'jr',
  'sr',
  'vs',
  'etc',
  'eg',
  'ie',
  'no',
  'fig',
  'p',
  'pp',
  'al',
]);

/** 按句末标点切句，避开 Mr. / e.g. / 数字小数点这类情况。 */
export function splitSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const result: string[] = [];
  let start = 0;
  const pattern = /([.!?]+)(["'”’)\]]*)\s+(?=[A-Z0-9"“'(\[])/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(normalized))) {
    const end = match.index + match[1].length + (match[2]?.length ?? 0);
    const before = normalized.slice(start, match.index);
    const lastWord = before.split(/\s+/).pop()?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
    if (ABBREVIATIONS.has(lastWord) || /\b[A-Z]\.$/.test(before.trim())) {
      continue;
    }
    const sentence = normalized.slice(start, end).trim();
    if (sentence) result.push(sentence);
    start = match.index + match[0].length;
  }

  const tail = normalized.slice(start).trim();
  if (tail) result.push(tail);

  return result.filter((sentence) => /[A-Za-z]{2}/.test(sentence));
}

function renumber(sentences: Sentence[]): Sentence[] {
  return sentences.map((sentence, index) => ({ ...sentence, id: `s${index + 1}` }));
}

function buildFromPage(page: Tesseract.Page): { sentences: Sentence[]; rawText: string } {
  const lines: { text: string; y0: number; y1: number }[] = [];

  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const cleaned = cleanLine(line.text);
        if (!isUsefulLine(cleaned)) continue;

        if (looksLikeNoise(cleaned)) {
          // 单词表条目常被认成 "adventure Big; ERER"，保留开头那个正常单词。
          const first = cleaned.split(/\s+/)[0] ?? '';
          if (/^[A-Za-z][a-z'’-]{2,}$/.test(first)) {
            lines.push({ text: first, y0: line.bbox.y0, y1: line.bbox.y1 });
          }
          continue;
        }

        lines.push({ text: cleaned, y0: line.bbox.y0, y1: line.bbox.y1 });
      }
    }
  }

  lines.sort((a, b) => a.y0 - b.y0);

  let paragraphs: string[];

  if (lines.length > 0) {
    const heights = lines
      .map((line) => line.y1 - line.y0)
      .filter((height) => height > 4)
      .sort((a, b) => a - b);
    const medianHeight = heights[Math.floor(heights.length / 2)] ?? 20;

    const gaps: number[] = [];
    for (let i = 1; i < lines.length; i += 1) {
      const gap = lines[i].y0 - lines[i - 1].y1;
      if (gap >= 0) gaps.push(gap);
    }
    gaps.sort((a, b) => a - b);
    const medianGap =
      gaps.length > 0 ? gaps[Math.floor((gaps.length - 1) / 2)] : medianHeight * 0.6;
    // 段落间距通常比行距大一点，用中位行距的 1.3 倍做分界。
    const threshold = gaps.length ? Math.max(10, medianGap * 1.3) : medianHeight * 1.5;

    paragraphs = [];
    let current: string[] = [];
    let previousBottom: number | null = null;

    for (const line of lines) {
      const wordCount = line.text.split(/\s+/).filter((word) => /[A-Za-z]/.test(word)).length;

      // 只有一个单词的行（单词表、标题词）单独占一行，不并进段落。
      if (wordCount === 1) {
        if (current.length) {
          paragraphs.push(joinLines(current));
          current = [];
        }
        paragraphs.push(line.text);
        previousBottom = line.y1;
        continue;
      }

      if (previousBottom !== null && line.y0 - previousBottom > threshold && current.length) {
        paragraphs.push(joinLines(current));
        current = [];
      }
      current.push(line.text);
      previousBottom = line.y1;
    }
    if (current.length) paragraphs.push(joinLines(current));
  } else {
    paragraphs = paragraphsFromText(page.text);
  }

  const sentences: Sentence[] = [];
  paragraphs.forEach((text, para) => {
    for (const part of splitSentences(text)) {
      sentences.push({ id: '', en: part, zh: '', para });
    }
  });

  return {
    sentences: renumber(sentences),
    rawText: paragraphs.join('\n\n'),
  };
}

export async function recognizeImage(
  file: File,
  onProgress: (progress: OcrProgress) => void,
): Promise<OcrOutcome> {
  onProgress({ stage: 'load', progress: 0.02, label: '准备图片' });
  const canvas = await prepareImage(file);

  progressSink = (message) => {
    const info = STAGE_LABELS[message.status];
    if (!info) return;
    const progress =
      info.stage === 'recognize' ? 0.35 + message.progress * 0.55 : message.progress * 0.3;
    onProgress({ stage: info.stage, progress, label: info.label });
  };

  const worker = await getWorker();
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });

  onProgress({ stage: 'rebuild', progress: 0.94, label: '还原段落与句子' });

  const { sentences, rawText } = buildFromPage(data);

  if (sentences.length === 0) {
    throw new Error('没有识别出英文文字，换一张更清晰、更正对的图片试试');
  }

  onProgress({ stage: 'rebuild', progress: 1, label: '完成' });

  return {
    sentences,
    confidence: typeof data.confidence === 'number' ? data.confidence : 0,
    rawText,
  };
}
