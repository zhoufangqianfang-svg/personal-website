import { useEffect, useState } from 'react';
import { lookupWord } from '../lib/lookupWord';
import type { Accent, WordEntry, WordSelection } from '../types';
import { IconPointer, IconVolume } from './icons';

interface WordCardProps {
  selection: WordSelection;
  accent: Accent;
  onChangeAccent: (accent: Accent) => void;
  onSpeak: () => void;
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightWords(text: string, word: string, forms: string[] = []) {
  const parts = [word, ...forms].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const pattern = new RegExp(`\\b(${parts.join('|')})\\b`, 'gi');
  return text.split(pattern).map((chunk, index) =>
    index % 2 === 1 ? <b key={index}>{chunk}</b> : <span key={index}>{chunk}</span>,
  );
}

export function WordCard({ selection, accent, onChangeAccent, onSpeak }: WordCardProps) {
  const [entry, setEntry] = useState<WordEntry | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setEntry(null);
    lookupWord(selection.word).then((found) => {
      if (cancelled) return;
      setEntry(found);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [selection.word]);

  const surfaceDiffers =
    !!entry && selection.word.toLowerCase() !== entry.word.toLowerCase();
  const hasBothAccents = !!entry && entry.us !== entry.uk;

  return (
    <div className="word-card">
      <div className="wc-head">
        <div className="wc-main">
          <h2 className="wc-word">{entry?.word ?? selection.word}</h2>
          {entry ? (
            <div className="wc-phon">
              {entry.us && (
                <span className="wc-ipa">/{accent === 'us' ? entry.us : entry.uk}/</span>
              )}
              {hasBothAccents && (
                <div className="wc-accent" role="group" aria-label="口音">
                  <button
                    type="button"
                    className={accent === 'us' ? 'on' : ''}
                    onClick={() => onChangeAccent('us')}
                    aria-pressed={accent === 'us'}
                  >
                    美
                  </button>
                  <button
                    type="button"
                    className={accent === 'uk' ? 'on' : ''}
                    onClick={() => onChangeAccent('uk')}
                    aria-pressed={accent === 'uk'}
                  >
                    英
                  </button>
                </div>
              )}
              {surfaceDiffers && <span className="wc-surface">原文作 {selection.word}</span>}
            </div>
          ) : (
            <div className="wc-phon">
              <span className="wc-surface">
                {loading ? '正在加载词典…' : '词典未收录'}
              </span>
            </div>
          )}
        </div>

        <button type="button" className="speak-btn" onClick={onSpeak} aria-label="朗读单词">
          <IconVolume size={17} />
        </button>
      </div>

      {entry ? (
        <>
          <ul className="wc-senses">
            {entry.senses.map((sense) => (
              <li key={`${sense.pos}-${sense.zh}`}>
                {sense.pos && <span className="pos">{sense.pos}</span>}
                <span>{sense.zh}</span>
              </li>
            ))}
          </ul>

          {entry.example && (
            <div className="wc-section">
              <div className="wc-label">例句</div>
              <div className="wc-example">
                <p className="en">{highlightWords(entry.example, entry.word, entry.forms)}</p>
                {entry.exampleZh && <p className="zh">{entry.exampleZh}</p>}
              </div>
            </div>
          )}

          {entry.collocations && entry.collocations.length > 0 && (
            <div className="wc-section">
              <div className="wc-label">常用搭配</div>
              <div className="chips">
                {entry.collocations.map((collocation) => (
                  <span className="chip" key={collocation.en}>
                    <b>{collocation.en}</b>
                    <span className="zh">{collocation.zh}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {entry.derivatives && entry.derivatives.length > 0 && (
            <div className="wc-section">
              <div className="wc-label">词性变化</div>
              <div className="chips">
                {entry.derivatives.map((item) => (
                  <span className="chip" key={`${item.pos}-${item.word}`}>
                    <i className="pos-mini">{item.pos}</i>
                    <b>{item.word}</b>
                    {item.zh && <span className="zh">{item.zh}</span>}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="wc-missing">
          {loading
            ? '词典第一次加载需要下载几 MB，稍等一下。'
            : '词典里没有收录这个词。可以先听发音，或者点别的词试试。'}
        </p>
      )}
    </div>
  );
}

export function WordPanelEmpty() {
  return (
    <div className="side-empty">
      <div className="ic">
        <IconPointer size={19} />
      </div>
      <h3>点一个单词看看</h3>
      <p>
        音标、释义、例句和常用搭配
        <br />
        会出现在这里。
      </p>
      <p className="side-empty-tip">顶部可以切换美音 / 英音</p>
    </div>
  );
}
