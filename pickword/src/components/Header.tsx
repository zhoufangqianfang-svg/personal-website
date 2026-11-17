import type { Accent, Theme } from '../types';
import { IconMoon, IconSettings, IconSun, IconUpload } from './icons';

interface HeaderProps {
  theme: Theme;
  accent: Accent;
  onToggleTheme: () => void;
  onChangeAccent: (accent: Accent) => void;
  onUpload: () => void;
  onHome: () => void;
  onOpenSettings?: () => void;
}

export function Header({
  theme,
  accent,
  onToggleTheme,
  onChangeAccent,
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
          <div className="accent-switch" role="group" aria-label="发音口音">
            <button
              type="button"
              className={accent === 'us' ? 'on' : ''}
              aria-pressed={accent === 'us'}
              onClick={() => onChangeAccent('us')}
              title="标准美音 · Annie"
            >
              美音
            </button>
            <button
              type="button"
              className={accent === 'uk' ? 'on' : ''}
              aria-pressed={accent === 'uk'}
              onClick={() => onChangeAccent('uk')}
              title="标准英音 · Emily"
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
