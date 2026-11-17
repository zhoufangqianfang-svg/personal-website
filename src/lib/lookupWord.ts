import { lookup as lookupCurated } from '../data/dictionary';
import { lookupFull } from './fullDict';
import type { WordEntry } from '../types';

/**
 * 先查带例句/搭配的精选词条，再查全量词典。
 * 词典加载失败时返回 null，由词卡显示未收录。
 */
export async function lookupWord(word: string): Promise<WordEntry | null> {
  const curated = lookupCurated(word);
  if (curated) return curated;
  try {
    return await lookupFull(word);
  } catch (error) {
    console.warn('[dict]', error);
    return null;
  }
}
