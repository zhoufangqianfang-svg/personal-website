export type Accent = 'us' | 'uk';

export type Theme = 'light' | 'dark';

/** 一句话在图片里的一个片段（按 OCR 的行切开），用于还原原图排版。 */
export interface LineSegment {
  text: string;
  /** 行左边缘（缩放后的像素坐标） */
  x: number;
  /** 行上边缘 */
  y: number;
}

export interface Sentence {
  id: string;
  en: string;
  zh: string;
  /** 第几段，用来把句子连成段落排版。 */
  para?: number;
  /** 按原图行切开的片段；没有时回退到流式排版。 */
  segments?: LineSegment[];
}

export interface Token {
  text: string;
  start: number;
  end: number;
  isWord: boolean;
}

export interface Sense {
  pos: string;
  zh: string;
}

export interface Derivative {
  pos: string;
  word: string;
  zh?: string;
}

export interface WordEntry {
  word: string;
  us: string;
  uk: string;
  senses: Sense[];
  example?: string;
  exampleZh?: string;
  collocations?: { en: string; zh: string }[];
  /** 词形变化，仅用于查词时把 letters 归到 letter，不展示。 */
  forms?: string[];
  /** 词性变化（派生词），有才展示。 */
  derivatives?: Derivative[];
}

export interface WordSelection {
  word: string;
  sentenceId: string;
  index: number;
}

export interface UploadedImage {
  url: string;
  name: string;
}
