import { Fragment, useMemo, useState } from 'react';
import { countWords, tokenize } from '../lib/text';
import type { Sentence, Token, UploadedImage, WordSelection } from '../types';
import {
  IconCheck,
  IconClose,
  IconImage,
  IconPencil,
  IconPointer,
  IconRefresh,
} from './icons';

interface ReaderProps {
  sentences: Sentence[];
  image: UploadedImage | null;
  activeSentence: string | null;
  selection: WordSelection | null;
  speakingId: string | null;
  spokenWord: number | null;
  metaExtra?: string;
  notice?: string;
  translationEnabled?: boolean;
  translatingId?: string | null;
  translationFailedId?: string | null;
  onSentenceClick: (sentence: Sentence) => void;
  onWordClick: (sentence: Sentence, index: number, word: string) => void;
  onOpenImage: () => void;
  onReplace: () => void;
  onCommit: (sentences: Sentence[]) => void;
}

const MAX_INDENT = 64;

function indentOf(x: number, baseX: number): number {
  return Math.min(MAX_INDENT, Math.max(0, Math.round((x - baseX) * 0.55)));
}

export function Reader({
  sentences,
  image,
  activeSentence,
  selection,
  speakingId,
  spokenWord,
  metaExtra,
  notice,
  translationEnabled,
  translatingId,
  translationFailedId,
  onSentenceClick,
  onWordClick,
  onOpenImage,
  onReplace,
  onCommit,
}: ReaderProps) {
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const tokensById = useMemo(() => {
    const map: Record<string, Token[]> = {};
    for (const sentence of sentences) {
      map[sentence.id] = tokenize(sentence.en);
    }
    return map;
  }, [sentences]);

  const groups = useMemo(() => {
    const result: { para: number; items: Sentence[] }[] = [];
    for (const sentence of sentences) {
      const para = sentence.para ?? 0;
      const last = result[result.length - 1];
      if (last && last.para === para) last.items.push(sentence);
      else result.push({ para, items: [sentence] });
    }
    return result;
  }, [sentences]);

  const wordCount = useMemo(() => countWords(sentences.map((s) => s.en)), [sentences]);

  const startEditing = () => {
    setDrafts(Object.fromEntries(sentences.map((s) => [s.id, s.en])));
    setEditing(true);
  };

  const commit = () => {
    onCommit(
      sentences.map((sentence) => ({
        ...sentence,
        en: (drafts[sentence.id] ?? sentence.en).trim() || sentence.en,
        // 文字改过之后原来的行位置就不准了，回退到流式排版。
        segments: undefined,
      })),
    );
    setEditing(false);
  };

  const translationBlock = (sentence: Sentence) => {
    if (sentence.zh) {
      return (
        <div className="trans" aria-live="polite">
          {sentence.zh}
        </div>
      );
    }
    return (
      <div className="trans trans-muted">
        {translatingId === sentence.id
          ? '正在翻译…'
          : translationFailedId === sentence.id
            ? '翻译失败，再点一次这句话重试。'
            : translationEnabled
              ? '正在翻译…'
              : '在右上角设置里填入百炼 Key 后，句子会自动翻译。'}
      </div>
    );
  };

  const renderWords = (sentence: Sentence, entries: { token: Token; index: number }[]) => (
    <>
      {entries.map(({ token, index }) => {
        if (!token.isWord) return <span key={index}>{token.text}</span>;

        const classes = ['word'];
        if (speakingId === sentence.id && spokenWord === index) {
          classes.push('is-speaking');
        }
        if (selection?.sentenceId === sentence.id && selection.index === index) {
          classes.push('is-selected');
        }

        return (
          <span
            key={index}
            className={classes.join(' ')}
            role="button"
            tabIndex={0}
            onClick={(event) => {
              event.stopPropagation();
              onWordClick(sentence, index, token.text);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                onWordClick(sentence, index, token.text);
              }
            }}
          >
            {token.text}
          </span>
        );
      })}
    </>
  );

  const renderInlineGroup = (group: { para: number; items: Sentence[] }) => {
    const active = group.items.find((sentence) => sentence.id === activeSentence);

    return (
      <div className="para" key={group.para}>
        <p className="para-text">
          {group.items.map((sentence, sentenceIndex) => {
            const tokens = tokensById[sentence.id] ?? [];
            return (
              <Fragment key={sentence.id}>
                {sentenceIndex > 0 && ' '}
                <span
                  className={`sentence${activeSentence === sentence.id ? ' is-active' : ''}`}
                  onClick={() => onSentenceClick(sentence)}
                >
                  {renderWords(
                    sentence,
                    tokens.map((token, index) => ({ token, index })),
                  )}
                </span>
              </Fragment>
            );
          })}
        </p>
        {active && translationBlock(active)}
      </div>
    );
  };

  const renderLayoutGroup = (group: { para: number; items: Sentence[] }) => {
    const xs = group.items.flatMap((sentence) => sentence.segments?.map((segment) => segment.x) ?? []);
    const baseX = xs.length ? Math.min(...xs) : 0;
    const isWordLine = group.items.length === 1 && group.items[0].en.trim().split(/\s+/).length === 1;

    // 按原图基线拼出「视觉行」：一句可能在行中间结束、下一句在同一行接着开始。
    const lines: { x: number; y: number; chunks: { sentence: Sentence; start: number; end: number }[] }[] = [];
    const sentenceEndLine = new Map<string, number>();
    const sentenceLastX = new Map<string, number>();

    for (const sentence of group.items) {
      const segments = sentence.segments ?? [];

      if (!segments.length) {
        lines.push({ x: baseX, y: Number.NaN, chunks: [{ sentence, start: 0, end: sentence.en.length }] });
        sentenceEndLine.set(sentence.id, lines.length - 1);
        sentenceLastX.set(sentence.id, baseX);
        continue;
      }

      let cursor = 0;
      for (const segment of segments) {
        const start = cursor;
        const end = start + segment.text.length;
        cursor = end + 1;

        const previous = lines[lines.length - 1];
        if (previous && Number.isFinite(previous.y) && Math.abs(segment.y - previous.y) < 14) {
          const lastChunk = previous.chunks[previous.chunks.length - 1];
          if (lastChunk.sentence.id === sentence.id) {
            lastChunk.end = end;
          } else {
            previous.chunks.push({ sentence, start, end });
          }
        } else {
          lines.push({ x: segment.x, y: segment.y, chunks: [{ sentence, start, end }] });
        }

        sentenceEndLine.set(sentence.id, lines.length - 1);
        sentenceLastX.set(sentence.id, segment.x);
      }
    }

    return (
      <div className={`para${isWordLine ? ' para-word' : ''}`} key={group.para}>
        {lines.map((line, lineIndex) => {
          const activeHere = line.chunks.find((chunk) => chunk.sentence.id === activeSentence);

          return (
            <Fragment key={`${group.para}-l${lineIndex}`}>
              <p className="line" style={{ paddingLeft: indentOf(line.x, baseX) }}>
                {line.chunks.map((chunk, chunkIndex) => {
                  const tokens = tokensById[chunk.sentence.id] ?? [];
                  const entries = tokens
                    .map((token, index) => ({ token, index }))
                    .filter(({ token }) => token.end > chunk.start && token.start < chunk.end);

                  return (
                    <Fragment key={`${chunk.sentence.id}-${chunkIndex}`}>
                      {chunkIndex > 0 && ' '}
                      <span
                        className={`sentence${activeSentence === chunk.sentence.id ? ' is-active' : ''}`}
                        onClick={() => onSentenceClick(chunk.sentence)}
                      >
                        {renderWords(chunk.sentence, entries)}
                      </span>
                    </Fragment>
                  );
                })}
              </p>

              {activeHere && sentenceEndLine.get(activeHere.sentence.id) === lineIndex && (
                <div
                  className="trans-wrap"
                  style={{ paddingLeft: indentOf(sentenceLastX.get(activeHere.sentence.id) ?? baseX, baseX) }}
                >
                  {translationBlock(activeHere.sentence)}
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
    );
  };

  return (
    <div className="read-main">
      <div className="docbar">
        <div className="doc-title">
          <div className="doc-thumb">
            {image ? (
              <img src={image.url} alt="" />
            ) : (
              <div className="doc-thumb-paper" aria-hidden>
                <span />
                <span />
                <span />
                <span />
              </div>
            )}
          </div>
          <div className="doc-copy">
            <div className="doc-name">{image?.name ?? '示例文章 · The Window'}</div>
            <div className="doc-meta">
              {sentences.length} 句 · {wordCount} 词{metaExtra ?? ''}
            </div>
          </div>
        </div>

        <div className="doc-actions">
          {editing ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>
                <IconClose size={14} />
                <span className="btn-label">取消</span>
              </button>
              <button type="button" className="btn btn-primary" onClick={commit}>
                <IconCheck size={14} />
                <span className="btn-label">完成</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onOpenImage}
                aria-label="查看原图"
                title="查看原图"
              >
                <IconImage size={14} />
                <span className="btn-label">原图</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={startEditing}
                aria-label="编辑文字"
                title="编辑文字"
              >
                <IconPencil size={14} />
                <span className="btn-label">编辑文字</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onReplace}
                aria-label="换一张图片"
                title="换一张图片"
              >
                <IconRefresh size={14} />
                <span className="btn-label">换一张</span>
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className="reader-notice" role="status">
          {notice}
        </div>
      )}

      <article className={`reader${editing ? ' is-editing' : ''}`}>
        {editing
          ? sentences.map((sentence) => (
              <div className="edit-row" key={sentence.id}>
                <textarea
                  value={drafts[sentence.id] ?? sentence.en}
                  rows={Math.max(2, Math.ceil((drafts[sentence.id] ?? sentence.en).length / 46))}
                  onChange={(event) =>
                    setDrafts((previous) => ({ ...previous, [sentence.id]: event.target.value }))
                  }
                  aria-label={`第 ${sentences.indexOf(sentence) + 1} 句英文`}
                />
                <p className="edit-zh">{sentence.zh}</p>
              </div>
            ))
          : groups.map((group) =>
              group.items.some((sentence) => sentence.segments?.length)
                ? renderLayoutGroup(group)
                : renderInlineGroup(group),
            )}

        {!editing && (
          <p className="reader-hint">
            <IconPointer size={14} />
            点句子朗读并看译文，点任意单词查释义
          </p>
        )}
        {editing && (
          <p className="reader-hint">改完点「完成」；第二版会按修改后的文字重新翻译。</p>
        )}
      </article>
    </div>
  );
}
