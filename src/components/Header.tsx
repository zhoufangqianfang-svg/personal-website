import type { Accent, Theme } from '../types';
import { VOICES } from '../lib/voice';
import { IconMoon, IconSettings, IconSun, IconUpload } from './icons';

interface HeaderProps {
  theme: Theme;
  accent: Accent;
  voice: string;
  onToggleTheme: () => void;
  onChangeAccent: (accent: Accent) => void;
  onChangeVoice: (voice: string) => void;
  onUpload: () => void;
  onHome: () => void;
  onOpenSettings?: () => void;
}

export function Header({
  theme,
  accent,
  voice,
  onToggleTheme,
  onChangeAccent,
  onChangeVoice,
  onUpload,
  onHome,
  onOpenSettings,
}: HeaderProps) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="topbar-left">
          <a
            className="back-home"
            href="https://onlyme.net.cn/"
            aria-label="返回主页"
            title="返回主页"
          >
            <span aria-hidden>←</span>
            <span className="back-home-label">主页</span>
          </a>

          <button className="brand" onClick={onHome} aria-label="回到首页">
            <span className="brand-mark" aria-hidden>
              拾
            </span>
            <span className="brand-text">
              <strong>拾词</strong>
              <em>PICKWORD</em>
            </span>
          </button>
        </div>

        <div className="topbar-actions">
          <label className="voice-pick">
            <span className="voice-pick-label">音色</span>
            <select
              value={voice}
              onChange={(event) => onChangeVoice(event.target.value)}
              aria-label="朗读音色"
              title="朗读音色（切换后会试听一句）"
            >
              {VOICES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.hint}
                </option>
              ))}
            </select>
          </label>

          <div className="accent-switch" role="group" aria-label="发音口音">
            <button
              type="button"
              className={accent === 'us' ? 'on' : ''}
              aria-pressed={accent === 'us'}
              onClick={() => onChangeAccent('us')}
            >
              美音
            </button>
            <button
              type="button"
              className={accent === 'uk' ? 'on' : ''}
              aria-pressed={accent === 'uk'}
              onClick={() => onChangeAccent('uk')}
            >
              英音
            </button>
          </div>

          {onOpenSettings && (
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSettings}
              aria-label="朗读设置"
              title="朗读设置"
            >
              <IconSettings size={17} />
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
            title={theme === 'dark' ? '浅色模式' : '深色模式'}
          >
            {theme === 'dark' ? <IconSun size={17} /> : <IconMoon size={17} />}
          </button>

          <button type="button" className="btn btn-primary" onClick={onUpload}>
            <IconUpload size={15} />
            <span className="btn-label">上传图片</span>
          </button>
        </div>
      </div>
    </header>
  );
}
