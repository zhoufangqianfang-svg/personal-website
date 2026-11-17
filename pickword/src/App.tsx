import { useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/Header';
import { Landing } from './components/Landing';
import { Modal } from './components/Modal';
import { Paper } from './components/Paper';
import { Reader } from './components/Reader';
import { Scanner } from './components/Scanner';
import { SettingsModal } from './components/SettingsModal';
import { Sheet } from './components/Sheet';
import { WordCard, WordPanelEmpty } from './components/WordCard';
import { PASSAGE } from './data/passage';
import { getServerConfig, type ServerConfig } from './lib/configApi';
import { speakCloud, stopCloudSpeech, unlockAudio } from './lib/cloudTts';
import { recognizeImage, type OcrProgress } from './lib/ocr';
import { onVoicesChanged, primeVoices, speak, speechSupported, stopSpeech } from './lib/speech';
import { tokenize } from './lib/text';
import { translateText } from './lib/translate';
import {
  DEFAULT_VOICE,
  getStoredVoice,
  isKnownVoice,
  storeVoice,
} from './lib/voice';
import type { Accent, Sentence, Theme, Token, UploadedImage, WordSelection } from './types';

type View = 'home' | 'scan' | 'read';

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );

  useEffect(() => {
    const mql = window.matchMedia(query);
    const handler = () => setMatches(mql.matches);
    handler();
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

function initialTheme(): Theme {
  const stored = localStorage.getItem('pickword.theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const [view, setView] = useState<View>('home');
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [accent, setAccent] = useState<Accent>(() =>
    localStorage.getItem('pickword.accent') === 'uk' ? 'uk' : 'us',
  );
  const [voice, setVoice] = useState<string>(() => getStoredVoice() ?? DEFAULT_VOICE);

  const [sentences, setSentences] = useState<Sentence[]>(PASSAGE);
  const [image, setImage] = useState<UploadedImage | null>(null);
  const [activeSentence, setActiveSentence] = useState<string | null>(null);
  const [selection, setSelection] = useState<WordSelection | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [spokenWord, setSpokenWord] = useState<number | null>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [serverConfig, setServerConfig] = useState<ServerConfig | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lanUrl, setLanUrl] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [translationFailure, setTranslationFailure] = useState<string | null>(null);

  const isNarrow = useMediaQuery('(max-width: 980px)');
  const fileRef = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const warnedRef = useRef(false);
  const noVoiceWarnedRef = useRef(false);
  const speakingRef = useRef<string | null>(null);
  const lastFileRef = useRef<File | null>(null);
  const ocrRunRef = useRef(0);
  const sampleTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('pickword.theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0c0e12' : '#fbfbfa');
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('pickword.accent', accent);
  }, [accent]);

  useEffect(() => {
    if (!serverConfig) return;
    if (getStoredVoice()) return;
    if (isKnownVoice(serverConfig.voice)) setVoice(serverConfig.voice);
  }, [serverConfig]);

  useEffect(() => {
    primeVoices();
    return onVoicesChanged(() => {
      primeVoices();
    });
  }, []);

  useEffect(() => {
    getServerConfig().then((config) => setServerConfig(config));
  }, []);

  useEffect(() => {
    if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) return;
    fetch('/api/network')
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { urls?: string[] } | null) => {
        const ip = data?.urls?.[0];
        if (ip) setLanUrl(`http://${ip}:${window.location.port || '80'}`);
      })
      .catch(() => {
        /* 静态部署时没有这个接口，忽略 */
      });
  }, []);

  useEffect(() => {
    const unlock = () => {
      unlockAudio();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [view]);

  useEffect(
    () => () => {
      stopSpeech();
      stopCloudSpeech();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (sampleTimerRef.current) window.clearTimeout(sampleTimerRef.current);
      ocrRunRef.current += 1;
    },
    [],
  );

  const warnNoSpeech = useCallback(() => {
    if (warnedRef.current) return;
    warnedRef.current = true;
    notify('当前浏览器不支持语音朗读，建议用 Chrome 或 Edge 打开');
  }, [notify]);

  const warnNoVoice = useCallback(() => {
    if (noVoiceWarnedRef.current) return;
    noVoiceWarnedRef.current = true;
    notify('这台设备没有可用的朗读语音，第二版会接入云端朗读');
  }, [notify]);

  const cloudReady = serverConfig?.configured === true;
  const translationReady = serverConfig?.provider === 'dashscope';

  const ensureTranslation = async (sentence: Sentence) => {
    if (!translationReady || sentence.zh || translatingId === sentence.id) return;
    setTranslationFailure(null);
    setTranslatingId(sentence.id);
    try {
      const translation = await translateText(sentence.en);
      setSentences((previous) =>
        previous.map((item) =>
          item.id === sentence.id && item.en === sentence.en
            ? { ...item, zh: translation }
            : item,
        ),
      );
    } catch (error) {
      setTranslationFailure(sentence.id);
      notify(`翻译失败：${(error as Error).message}`);
    } finally {
      setTranslatingId((current) => (current === sentence.id ? null : current));
    }
  };

  const browserSpeakWord = useCallback(
    (word: string) => {
      if (!speechSupported()) {
        warnNoSpeech();
        return;
      }
      speak(word, { accent, rate: 0.9, onUnavailable: warnNoVoice });
    },
    [accent, warnNoSpeech, warnNoVoice],
  );

  const speakWord = useCallback(
    (word: string) => {
      setSpeakingId(null);
      setSpokenWord(null);
      speakingRef.current = null;

      if (cloudReady) {
        speakCloud(word, {
          voice,
          onError: (message) =>
            notify(message ? `朗读失败：${message}` : '朗读失败，请检查网络后再试'),
        });
        return;
      }
      browserSpeakWord(word);
    },
    [browserSpeakWord, cloudReady, notify, serverConfig?.voice],
  );

  const resetReader = () => {
    stopSpeech();
    stopCloudSpeech();
    speakingRef.current = null;
    setActiveSentence(null);
    setSelection(null);
    setSpeakingId(null);
    setSpokenWord(null);
    setTranslatingId(null);
    setTranslationFailure(null);
  };

  const openPicker = () => fileRef.current?.click();

  const runOcr = async (file: File) => {
    const runId = ocrRunRef.current + 1;
    ocrRunRef.current = runId;
    setOcrError(null);
    setOcrConfidence(null);
    setOcrProgress({ stage: 'load', progress: 0.01, label: '准备图片' });
    setView('scan');

    try {
      const outcome = await recognizeImage(file, (progress) => {
        if (ocrRunRef.current === runId) setOcrProgress(progress);
      });
      if (ocrRunRef.current !== runId) return;
      setSentences(outcome.sentences);
      setOcrConfidence(outcome.confidence);
      setOcrProgress(null);
      setView('read');
    } catch (error) {
      if (ocrRunRef.current !== runId) return;
      setOcrProgress(null);
      setOcrError((error as Error).message || '识别失败，换一张更清晰的图片试试');
    }
  };

  const startSample = () => {
    resetReader();
    ocrRunRef.current += 1;
    if (sampleTimerRef.current) window.clearTimeout(sampleTimerRef.current);
    setImage(null);
    setSentences(PASSAGE);
    setOcrProgress(null);
    setOcrError(null);
    setOcrConfidence(null);
    setView('scan');
    sampleTimerRef.current = window.setTimeout(() => setView('read'), 1700);
  };

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      notify('请选择图片文件（JPG / PNG / WebP）');
      return;
    }
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    lastFileRef.current = file;
    resetReader();
    setImage({ url, name: file.name });
    if (sampleTimerRef.current) window.clearTimeout(sampleTimerRef.current);
    void runOcr(file);
  };

  const retryOcr = () => {
    if (lastFileRef.current) void runOcr(lastFileRef.current);
  };

  const browserSpeakSentence = useCallback(
    (sentence: Sentence, tokens: Token[]) => {
      if (!speechSupported()) {
        warnNoSpeech();
        speakingRef.current = null;
        setSpeakingId(null);
        setSpokenWord(null);
        return;
      }
      speakingRef.current = sentence.id;
      setSpeakingId(sentence.id);
      setSpokenWord(null);
      speak(sentence.en, {
        accent,
        tokens,
        onWord: (index) => setSpokenWord(index),
        onEnd: () => {
          if (speakingRef.current !== sentence.id) return;
          speakingRef.current = null;
          setSpeakingId(null);
          setSpokenWord(null);
        },
        onUnsupported: () => {
          speakingRef.current = null;
          setSpeakingId(null);
          setSpokenWord(null);
          warnNoSpeech();
        },
        onUnavailable: warnNoVoice,
      });
    },
    [accent, warnNoSpeech, warnNoVoice],
  );

  const handleSentenceClick = (sentence: Sentence) => {
    setActiveSentence(sentence.id);
    if (!sentence.zh) void ensureTranslation(sentence);

    if (speakingId === sentence.id) {
      stopSpeech();
      stopCloudSpeech();
      speakingRef.current = null;
      setSpeakingId(null);
      setSpokenWord(null);
      return;
    }

    speakingRef.current = sentence.id;
    setSpeakingId(sentence.id);
    setSpokenWord(null);
    const tokens = tokenize(sentence.en);

    if (cloudReady) {
      speakCloud(sentence.en, {
        voice,
        tokens,
        onWord: (index) => {
          if (speakingRef.current !== sentence.id) return;
          setSpokenWord(index);
        },
        onEnd: () => {
          if (speakingRef.current !== sentence.id) return;
          speakingRef.current = null;
          setSpeakingId(null);
          setSpokenWord(null);
        },
        onError: (message) =>
          notify(message ? `朗读失败：${message}` : '朗读失败，请检查网络后再试'),
      });
      return;
    }

    browserSpeakSentence(sentence, tokens);
  };

  const handleWordClick = (sentence: Sentence, index: number, word: string) => {
    setActiveSentence(sentence.id);
    if (!sentence.zh) void ensureTranslation(sentence);
    setSelection({ word, sentenceId: sentence.id, index });
    speakingRef.current = null;
    setSpeakingId(null);
    setSpokenWord(null);
    speakWord(word);
  };

  const handleCommit = (next: Sentence[]) => {
    setSentences(next);
    setSelection(null);
    setActiveSentence(null);
    notify('文字已更新');
  };

  const handleTestVoice = () => {
    if (!cloudReady) {
      notify('先把 Key 保存好，再试听');
      return;
    }
    unlockAudio();
    speakCloud('Hello! Welcome to PickWord.', {
      voice,
      onError: (message) => notify(message ? `试听失败：${message}` : '试听失败'),
    });
  };

  const openSettings = () => {
    stopSpeech();
    stopCloudSpeech();
    setSettingsOpen(true);
  };

  const changeVoice = (next: string) => {
    if (!isKnownVoice(next) || next === voice) return;
    setVoice(next);
    storeVoice(next);
    if (!cloudReady) {
      notify('音色已切换，配置云端朗读后生效');
      return;
    }
    unlockAudio();
    speakCloud('Hello! This is how I will read to you.', {
      voice: next,
      onError: (message) => notify(message ? `试听失败：${message}` : '试听失败'),
    });
  };

  const canConfigure =
    Boolean(serverConfig) && ['localhost', '127.0.0.1'].includes(window.location.hostname);

  return (
    <>
      <Header
        theme={theme}
        accent={accent}
        voice={voice}
        onToggleTheme={() => setTheme((value) => (value === 'dark' ? 'light' : 'dark'))}
        onChangeAccent={setAccent}
        onChangeVoice={changeVoice}
        onUpload={openPicker}
        onHome={() => setView('home')}
        onOpenSettings={canConfigure ? openSettings : undefined}
      />

      {view === 'home' && (
        <Landing
          onPick={openPicker}
          onSample={startSample}
          onDropFile={handleFile}
          lanUrl={lanUrl ?? undefined}
        />
      )}

      {view === 'scan' && (
        <Scanner
          image={image}
          progress={ocrProgress}
          error={ocrError}
          onRetry={retryOcr}
          onPickAnother={openPicker}
        />
      )}

      {view === 'read' && (
        <div className="read-layout">
          <Reader
            sentences={sentences}
            image={image}
            activeSentence={activeSentence}
            selection={selection}
            speakingId={speakingId}
            spokenWord={spokenWord}
            metaExtra={
              image
                ? ` · 置信度 ${Math.round(ocrConfidence ?? 0)}%`
                : undefined
            }
            translationEnabled={translationReady}
            translatingId={translatingId}
            translationFailedId={translationFailure}
            notice={
              image && ocrConfidence !== null && ocrConfidence < 72
                ? `这张图的识别置信度偏低（${Math.round(ocrConfidence)}%）。有错字可以点「编辑文字」直接改，或者换一张更清晰的图。`
                : undefined
            }
            onSentenceClick={handleSentenceClick}
            onWordClick={handleWordClick}
            onOpenImage={() => setImageOpen(true)}
            onReplace={openPicker}
            onCommit={handleCommit}
          />

          <aside className="read-side">
            {selection ? (
              <WordCard
                selection={selection}
                accent={accent}
                onChangeAccent={setAccent}
                onSpeak={() => speakWord(selection.word)}
              />
            ) : (
              <WordPanelEmpty />
            )}
          </aside>
        </div>
      )}

      <footer className="site-footer">
        <span>拾词 PickWord</span>
        <span className="site-footer-dot">·</span>
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">
          湘ICP备2026054025号
        </a>
      </footer>

      <Sheet open={isNarrow && view === 'read' && !!selection} onClose={() => setSelection(null)}>
        {selection && (
          <WordCard
            selection={selection}
            accent={accent}
            onChangeAccent={setAccent}
            onSpeak={() => speakWord(selection.word)}
          />
        )}
      </Sheet>

      <Modal open={imageOpen} onClose={() => setImageOpen(false)}>
        {image ? <img className="original" src={image.url} alt="上传的原图" /> : <Paper />}
      </Modal>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        current={serverConfig}
        onSaved={(config) => {
          setServerConfig(config);
          noVoiceWarnedRef.current = false;
          notify('朗读设置已保存');
        }}
        onTest={handleTestVoice}
      />

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) handleFile(file);
          event.target.value = '';
        }}
      />
    </>
  );
}
