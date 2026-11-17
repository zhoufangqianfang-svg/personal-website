import { useState } from 'react';
import { IconArrowRight, IconImage, IconPointer, IconSpark, IconUpload, IconVolume } from './icons';

interface LandingProps {
  onPick: () => void;
  onSample: () => void;
  onDropFile: (file: File) => void;
  lanUrl?: string;
}

export function Landing({ onPick, onSample, onDropFile, lanUrl }: LandingProps) {
  const [dragging, setDragging] = useState(false);

  return (
    <main className="landing">
      <div className="hero">
        <span className="eyebrow">
          <IconSpark size={13} />
          图片点读工具
        </span>
        <h1>
          一张英文图，
          <br />
          拾起每一个词。
        </h1>
        <p className="lede">
          上传或拍一张英文照片，拾词会把它排成可以点读的句子：点句子朗读、展开译文，点单词看音标、意思和用法。
        </p>
      </div>

      <div
        className={`dropzone${dragging ? ' drag' : ''}`}
        onClick={onPick}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files?.[0];
          if (file) onDropFile(file);
        }}
      >
        <div className="dz-icon">
          <IconUpload size={22} />
        </div>
        <p className="dz-title">选择图片，或把图片拖到这里</p>
        <p className="dz-hint">支持 JPG、PNG、WebP · 一次一张 · 建议清晰的印刷体</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={(event) => {
            event.stopPropagation();
            onPick();
          }}
        >
          选择图片
        </button>
        <div>
          <button
            type="button"
            className="link"
            onClick={(event) => {
              event.stopPropagation();
              onSample();
            }}
          >
            先用示例文章看看
            <IconArrowRight size={14} />
          </button>
        </div>
      </div>

      <div className="feature-row">
        <div className="feature">
          <IconVolume size={17} />
          <h3>点句子就朗读</h3>
          <p>整句朗读，读到哪里哪个词亮，还能随时展开中文。</p>
        </div>
        <div className="feature">
          <IconPointer size={17} />
          <h3>点单词查清楚</h3>
          <p>音标、美英音、词性、释义、例句和常用搭配，一屏看完。</p>
        </div>
        <div className="feature">
          <IconImage size={17} />
          <h3>手机上也能用</h3>
          <p>拍完就传，卡片从底部滑出，单手点读不用放大。</p>
        </div>
      </div>

      {lanUrl && (
        <p className="lan-hint">
          手机与电脑连同一 Wi-Fi，打开 <code>{lanUrl}</code>
        </p>
      )}

      <p className="proto-note">文字识别在你的浏览器里本地完成，图片不会上传服务器；朗读与翻译由云端服务提供。</p>
    </main>
  );
}
