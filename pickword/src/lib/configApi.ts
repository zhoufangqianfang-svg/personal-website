export interface ServerConfig {
  available: boolean;
  configured: boolean;
  ttsConfigured: boolean;
  provider: 'dashscope' | 'nls' | null;
  region: string;
}

export async function getServerConfig(): Promise<ServerConfig | null> {
  try {
    const response = await fetch('/api/config', { headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    return (await response.json()) as ServerConfig;
  } catch {
    return null;
  }
}

export interface SaveConfigValues {
  appkey: string;
  accessKeyId: string;
  accessKeySecret: string;
  workspaceId: string;
  region?: string;
}

export async function saveServerConfig(
  values: SaveConfigValues,
): Promise<{ ok: boolean; error?: string; config?: ServerConfig }> {
  try {
    const response = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });
    const data = (await response.json().catch(() => null)) as
      | (ServerConfig & { error?: string })
      | null;

    if (!response.ok || !data) {
      return { ok: false, error: data?.error ?? `保存失败（HTTP ${response.status}）` };
    }
    return { ok: true, config: data };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

export async function clearServerConfig(): Promise<{
  ok: boolean;
  error?: string;
  config?: ServerConfig;
}> {
  try {
    const response = await fetch('/api/config', { method: 'DELETE' });
    const data = (await response.json().catch(() => null)) as
      | (ServerConfig & { error?: string })
      | null;
    if (!response.ok || !data) {
      return { ok: false, error: data?.error ?? `清除失败（HTTP ${response.status}）` };
    }
    return { ok: true, config: data };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}
