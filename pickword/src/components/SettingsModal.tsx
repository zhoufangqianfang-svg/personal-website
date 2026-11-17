import { useEffect, useState } from 'react';
import { clearServerConfig, saveServerConfig, type ServerConfig } from '../lib/configApi';
import { Modal } from './Modal';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  current: ServerConfig | null;
  onSaved: (config: ServerConfig) => void;
  onTest: () => void;
}

type Status = { kind: 'ok' | 'error'; text: string } | null;

export function SettingsModal({ open, onClose, current, onSaved, onTest }: SettingsModalProps) {
  const [appkey, setAppkey] = useState('');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [accessKeySecret, setAccessKeySecret] = useState('');
  const [workspaceId, setWorkspaceId] = useState('');
  const [region, setRegion] = useState(current?.region ?? 'cn-shanghai');
  const [status, setStatus] = useState<Status>(null);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAppkey('');
    setAccessKeyId('');
    setAccessKeySecret('');
    setWorkspaceId('');
    setRegion(current?.region ?? 'cn-shanghai');
    setStatus(null);
  }, [open, current?.region]);

  const canSave =
    appkey.trim().length > 0 &&
    ((appkey.trim().startsWith('sk-') && workspaceId.trim().length > 0) ||
      (accessKeyId.trim().length > 0 && accessKeySecret.trim().length > 0));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setStatus(null);
    const result = await saveServerConfig({
      appkey: appkey.trim(),
      accessKeyId: accessKeyId.trim(),
      accessKeySecret: accessKeySecret.trim(),
      workspaceId: workspaceId.trim(),
      region,
    });
    setSaving(false);
    if (result.ok && result.config) {
      onSaved(result.config);
      setStatus({ kind: 'ok', text: '已保存，输入框已清空。点「试听一句」，或者关掉窗口去点任意单词。' });
      setAppkey('');
      setAccessKeyId('');
      setAccessKeySecret('');
      setWorkspaceId('');
    } else {
      setStatus({ kind: 'error', text: result.error ?? '保存失败，检查一下三个值是否复制完整' });
    }
  };

  const clear = async () => {
    setClearing(true);
    setStatus(null);
    const result = await clearServerConfig();
    setClearing(false);
    if (result.ok && result.config) {
      onSaved(result.config);
      setAppkey('');
      setAccessKeyId('');
      setAccessKeySecret('');
      setWorkspaceId('');
      setStatus({ kind: 'ok', text: '已清除保存在这台电脑上的 Key。' });
    } else {
      setStatus({ kind: 'error', text: result.error ?? '清除失败' });
    }
  };

  return (
    <Modal open={open} onClose={onClose}>
      <form className="settings" onSubmit={submit}>
        <h2>朗读设置</h2>
        <p className="settings-intro">
          填入阿里云语音服务配置，朗读就会使用标准美音或英音，手机自带浏览器也能出声。Key
          只保存在这台电脑上，<strong>网页任何地方都不会显示 Key 的内容</strong>。
        </p>

        {current?.configured && (
          <p className="settings-current">
            已配置（{current.provider === 'dashscope' ? '百炼 API Key' : '智能语音交互'}）。
            {current.ttsConfigured
              ? '要更换就重新填写并保存，要移除就点下方「清除」。'
              : '翻译可以使用，但标准口音朗读还缺少百炼业务空间 ID，请重新填写并保存。'}
          </p>
        )}

        <label className="settings-field">
          <span>AppKey 或百炼 API Key</span>
          <input
            value={appkey}
            onChange={(event) => setAppkey(event.target.value)}
            placeholder="智能语音交互的 AppKey，或 sk- 开头的百炼 API Key"
            autoComplete="off"
            spellCheck={false}
          />
        </label>

        <label className="settings-field">
          <span>百炼业务空间 ID</span>
          <input
            value={workspaceId}
            onChange={(event) => setWorkspaceId(event.target.value)}
            placeholder="使用 sk- API Key 时必填"
            autoComplete="off"
            spellCheck={false}
          />
        </label>

        <label className="settings-field">
          <span>AccessKey ID</span>
          <input
            value={accessKeyId}
            onChange={(event) => setAccessKeyId(event.target.value)}
            placeholder="通常是 LTAI 开头"
            autoComplete="off"
            spellCheck={false}
          />
        </label>

        <label className="settings-field">
          <span>AccessKey Secret</span>
          <input
            type="password"
            value={accessKeySecret}
            onChange={(event) => setAccessKeySecret(event.target.value)}
            placeholder="创建 AccessKey 时显示的那一串"
            autoComplete="new-password"
          />
        </label>

        <label className="settings-field">
          <span>区域</span>
          <select value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="cn-shanghai">华东 2（上海）</option>
            <option value="cn-beijing">华北 2（北京）</option>
          </select>
        </label>

        {status && (
          <p className={`settings-status ${status.kind}`} role="status">
            {status.text}
          </p>
        )}

        <div className="settings-actions">
          {current?.configured && (
            <button
              type="button"
              className="btn btn-ghost settings-clear"
              onClick={clear}
              disabled={clearing}
            >
              {clearing ? '清除中…' : '清除'}
            </button>
          )}
          <span className="settings-spacer" />
          <button
            type="button"
            className="btn"
            onClick={onTest}
            disabled={!current?.ttsConfigured}
            title={current?.ttsConfigured ? '试听一句' : '先保存完整语音配置才能试听'}
          >
            试听一句
          </button>
          <button type="submit" className="btn btn-primary" disabled={!canSave || saving}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>

        <p className="settings-hint">
          使用百炼时填写 <code>sk-</code> API Key 和同地域的业务空间 ID；走智能语音交互则填写
          AppKey、AccessKey ID 和 Secret，权限选 AliyunNLSFullAccess。
        </p>
      </form>
    </Modal>
  );
}
