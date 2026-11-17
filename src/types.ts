export type Accent = 'us' | 'uk';

export type Theme = 'light' | 'dark';

export interface Sentence {
  id: string;
  en: string;
  zh: string;
  /** 第几段，用来把句子连成段落排版。 */
  para?: number;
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
