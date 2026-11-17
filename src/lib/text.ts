import type { Token } from '../types';

const WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

/** 把句子切成「单词 / 非单词」片段，并记录字符偏移（朗读高亮靠它定位）。 */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;

  for (const match of text.matchAll(WORD_RE)) {
    const start = match.index ?? 0;
    if (start > last) {
      tokens.push({ text: text.slice(last, start), start: last, end: start, isWord: false });
    }
    const word = match[0];
    tokens.push({ text: word, start, end: start + word.length, isWord: true });
    last = start + word.length;
  }

  if (last < text.length) {
    tokens.push({ text: text.slice(last), start: last, end: text.length, isWord: false });
  }
  return tokens;
}

export function countWords(texts: string[]): number {
  return texts.reduce((sum, text) => sum + (text.match(WORD_RE)?.length ?? 0), 0);
}
