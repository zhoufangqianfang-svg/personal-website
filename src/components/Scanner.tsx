import type { OcrProgress } from '../lib/ocr';
import type { UploadedImage } from '../types';
import { Paper } from './Paper';

interface ScannerProps {
  image: UploadedImage | null;
  progress: OcrProgress | null;
  error: string | null;
  onRetry: () => void;
  onPickAnother: () => void;
}

const STEPS = ['读取图片', '识别文字', '还原段落', '准备点读'];

export function Scanner({ image, progress, error, onRetry, onPickAnother }: ScannerProps) {
  const percent = progress ? Math.round(progress.progress * 100) : 0;

  return (
    <main className="scan-page">
      <div className="scan-card">
        <div className="scan-preview">
          {image ? (
            <img src={image.url} alt="正在识别的图片" />
          ) : (
            <div className="scan-paper">
              <Paper compact />
            </div>
          )}
          {!error && <div className="scan-line" />}
        </div>

        <div className="scan-status">
          {error ? (
            <>
              <p className="scan-title">这张图没识别出来</p>
              <p className="scan-error">{error}</p>
              <div className="scan-actions">
                <button type="button" className="btn" onClick={onRetry}>
                  再试一次
                </button>
                <button type="button" className="btn btn-primary" onClick={onPickAnother}>
                  换一张
                </button>
              </div>
              <p className="scan-hint">
                清晰、正对、光线均匀的印刷体识别率最高；手写体目前基本认不出来。
              </p>
            </>
          ) : (
            <>
              <p className="scan-title">
                {progress ? '正在识别图片里的英文…' : '正在准备示例…'}
              </p>

              {progress ? (
                <>
                  <div className="scan-progress-head">
                    <span>{progress.label}</span>
                    <span className="scan-percent">{percent}%</span>
                  </div>
                  <div className="scan-bar">
                    <span
                      className="is-static"
                      style={{ width: `${Math.max(4, percent)}%` }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <ul className="scan-steps">
                    {STEPS.map((step) => (
                      <li key={step}>
                        <span className="scan-check" />
                        {step}
                      </li>
                    ))}
                  </ul>
                  <div className="scan-bar">
                    <span />
                  </div>
                </>
              )}

              <p className="scan-hint">
                第一次识别会加载几 MB 的英文模型，之后浏览器会缓存；手写体和模糊照片识别率会明显偏低。
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
