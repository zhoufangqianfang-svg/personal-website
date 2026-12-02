import * as Tesseract from 'tesseract.js';
import type { LineSegment, Sentence } from '../types';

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
  const maxWidth = 2000;
  const maxHeight = 16000;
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
      if (!/^[A-Za-z0-9][A-Za-z0-9'’\-.,%:/]*$/.test(core)) return false;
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
  const words = cleaned.split(/\s+/).filter((word) => /[A-Za-z]/.test(word));
  if (!words.length) return false;
  if (HEADER_RE.test(cleaned) && words.length <= 2) return false;
  return true;
}

const SHORT_CAPS = new Set(['ok', 'tv', 'us', 'uk', 'id', 'pe', 'am', 'pm', 'no', 'mr', 'dr', 'ms']);

/**
 * OCR 会把音标和中文误认成 "ERER"、"BH" 这类字母垃圾。
 * 判定放宽，避免把 "My"、"OK"、"I" 这类正常短词当噪声丢掉。
 */
export function looksLikeNoise(line: string): boolean {
  const tokens = line.split(/\s+/).filter(Boolean);
  const words = tokens.filter((token) => /[A-Za-z]/.test(token));
  const suspicious = words.filter((token) => {
    const core = token.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
    if (!core) return false;
    if (/^[A-Z]{3,}$/.test(core)) return true;
    if (/^[A-Z]{2}$/.test(core) && !SHORT_CAPS.has(core.toLowerCase())) return true;
    if (/[a-z][A-Z]/.test(core)) return true;
    return false;
  });

  if (suspicious.length >= 2) return true;
  if (words.length <= 2 && suspicious.length > 0) return true;
  return false;
}

function prepareLine(raw: string): string | null {
  const cleaned = cleanLine(raw);
  if (!isUsefulLine(cleaned)) return null;
  if (!looksLikeNoise(cleaned)) return cleaned;

  // 单词表条目常被认成 "adventure Big; ERER"，保留开头那个正常单词。
  const first = cleaned.split(/\s+/)[0] ?? '';
  if (/^[A-Za-z][a-z'’-]{2,}$/.test(first)) return first;
  return null;
}

interface OcrLine {
  text: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const TILE_HEIGHT = 1500;
const TILE_OVERLAP = 160;

function isDuplicate(lines: OcrLine[], text: string, y0: number): boolean {
  return lines.some((line) => line.text === text && Math.abs(line.y0 - y0) < 14);
}

async function recognizeLines(
  worker: Tesseract.Worker,
  canvas: HTMLCanvasElement,
  onTile: (done: number, total: number) => void,
): Promise<{ lines: OcrLine[]; confidence: number }> {
  const { width, height } = canvas;
  const tiles: { y: number; h: number }[] = [];

  if (height <= TILE_HEIGHT + 200) {
    tiles.push({ y: 0, h: height });
  } else {
    for (let y = 0; y < height; y += TILE_HEIGHT - TILE_OVERLAP) {
      tiles.push({ y, h: Math.min(TILE_HEIGHT, height - y) });
      if (y + TILE_HEIGHT >= height) break;
    }
  }

  const lines: OcrLine[] = [];
  let confidenceSum = 0;
  let confidenceCount = 0;

  for (let index = 0; index < tiles.length; index += 1) {
    const tile = tiles[index];
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = width;
    tileCanvas.height = tile.h;
    const context = tileCanvas.getContext('2d');
    if (!context) throw new Error('浏览器不支持图片处理');
    context.drawImage(canvas, 0, tile.y, width, tile.h, 0, 0, width, tile.h);

    const { data } = await worker.recognize(tileCanvas, {}, { blocks: true, text: false });
    if (typeof data.confidence === 'number') {
      confidenceSum += data.confidence;
      confidenceCount += 1;
    }

    // 除了第一块，重叠区上沿的行交给上一块，避免重复或截断。
    const skipTop = index > 0 ? tile.y + TILE_OVERLAP * 0.55 : -Infinity;

    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          const y0 = line.bbox.y0 + tile.y;
          if (y0 < skipTop) continue;

          const text = prepareLine(line.text);
          if (!text) continue;
          if (isDuplicate(lines, text, y0)) continue;

          lines.push({
            text,
            x0: line.bbox.x0,
            x1: line.bbox.x1,
            y0,
            y1: line.bbox.y1 + tile.y,
          });
        }
      }
    }

    onTile(index + 1, tiles.length);
  }

  return {
    lines,
    confidence: confidenceCount ? confidenceSum / confidenceCount : 0,
  };
}

/**
 * 两端对齐的正文里，词距过大时 Tesseract 会把同一行拆成两块。
 * 基线几乎相同的块合并回一行，避免一个单词被拆到单独一行。
 */
function mergeSameBaseline(lines: OcrLine[]): OcrLine[] {
  const sorted = [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const merged: OcrLine[] = [];

  for (const line of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && Math.abs(line.y0 - previous.y0) < 14) {
      previous.text = `${previous.text} ${line.text}`.trim();
      previous.x1 = Math.max(previous.x1, line.x1);
      previous.y1 = Math.max(previous.y1, line.y1);
    } else {
      merged.push({ ...line });
    }
  }

  return merged;
}

function groupParagraphs(lines: OcrLine[]): OcrLine[][] {
  const sorted = [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);

  const heights = sorted
    .map((line) => line.y1 - line.y0)
    .filter((height) => height > 4)
    .sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 20;

  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = sorted[i].y0 - sorted[i - 1].y1;
    if (gap >= -2) gaps.push(Math.max(0, gap));
  }
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : medianHeight * 0.6;
  const threshold = gaps.length ? Math.max(10, medianGap * 1.3) : medianHeight * 1.5;

  const paragraphs: OcrLine[][] = [];
  let current: OcrLine[] = [];
  let previousBottom: number | null = null;

  for (const line of sorted) {
    const wordCount = line.text.split(/\s+/).filter((word) => /[A-Za-z]/.test(word)).length;

    // 只有一个单词的行（单词表、标题词）单独占一行，不并进段落。
    if (wordCount <= 1) {
      if (current.length) {
        paragraphs.push(current);
        current = [];
      }
      paragraphs.push([line]);
      previousBottom = line.y1;
      continue;
    }

    if (previousBottom !== null && line.y0 - previousBottom > threshold && current.length) {
      paragraphs.push(current);
      current = [];
    }
    current.push(line);
    previousBottom = line.y1;
  }
  if (current.length) paragraphs.push(current);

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

  return result.filter((sentence) => /[A-Za-z]/.test(sentence));
}

function renumber(sentences: Sentence[]): Sentence[] {
  return sentences.map((sentence, index) => ({ ...sentence, id: `s${index + 1}` }));
}

function sentenceText(segments: LineSegment[]): string {
  return segments
    .map((segment) => segment.text)
    .join(' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim();
}

/** 按「行」还原句子：一行没写完就接下一行，句号出现才收句，同时保留每行的位置。 */
function sentencesFromParagraphs(paragraphs: OcrLine[][]): Sentence[] {
  const sentences: Sentence[] = [];

  paragraphs.forEach((lines, para) => {
    let current: Sentence | null = null;

    const flush = () => {
      if (!current) return;
      const segments = current.segments ?? [];
      const en = sentenceText(segments);
      if (/[A-Za-z0-9]/.test(en)) {
        sentences.push({ ...current, en });
      }
      current = null;
    };

    for (const line of lines) {
      const parts = splitSentences(line.text);
      if (!parts.length) continue;

      // 一行里可能同时结束上一句、开始下一句。按字符比例估算每个片段在行内的 x，
      // 否则新句子的第一个词会被放回行首，看起来像单独一行。
      const totalChars = parts.reduce((sum, part) => sum + part.length, 0) + parts.length - 1;
      let consumed = 0;

      for (const part of parts) {
        if (!current) {
          current = { id: '', en: '', zh: '', para, segments: [] };
        }
        const ratio = totalChars > 0 ? consumed / totalChars : 0;
        const x = line.x0 + (line.x1 - line.x0) * ratio;
        const segments = current.segments ?? [];
        const previous = segments[segments.length - 1];

        if (previous && /-$/.test(previous.text) && /^[a-z]/.test(part)) {
          previous.text = previous.text.slice(0, -1) + part;
        } else {
          segments.push({ text: part, x, y: line.y0 });
        }

        consumed += part.length + 1;
        if (/[.!?…]["'”’)\]]*$/.test(part)) flush();
      }
    }

    flush();
  });

  return sentences;
}

/** 没有坐标信息时的兜底：按整页文本切段。 */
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
    const joined = lines.join(' ').trim();
    if (!joined || joined === last) continue;
    paragraphs.push(joined);
    last = joined;
  }

  return paragraphs;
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
  const { lines, confidence } = await recognizeLines(worker, canvas, (done, total) => {
    onProgress({
      stage: 'recognize',
      progress: 0.35 + (done / Math.max(1, total)) * 0.55,
      label: `识别文字 ${done}/${total}`,
    });
  });

  onProgress({ stage: 'rebuild', progress: 0.94, label: '还原段落与句子' });

  let sentences: Sentence[];
  let rawText: string;

  if (lines.length > 0) {
    const paragraphs = groupParagraphs(mergeSameBaseline(lines));
    sentences = sentencesFromParagraphs(paragraphs);
    rawText = paragraphs.map((paragraph) => paragraph.map((line) => line.text).join(' ')).join('\n\n');
  } else {
    const paragraphs = paragraphsFromText((await worker.recognize(canvas, {}, { text: true })).data.text);
    sentences = paragraphs.flatMap((text, para) =>
      splitSentences(text).map((part) => ({ id: '', en: part, zh: '', para })),
    );
    rawText = paragraphs.join('\n\n');
  }

  if (sentences.length === 0) {
    throw new Error('没有识别出英文文字，换一张更清晰、更正对的图片试试');
  }

  onProgress({ stage: 'rebuild', progress: 1, label: '完成' });

  return {
    sentences: renumber(sentences),
    confidence,
    rawText,
  };
}
