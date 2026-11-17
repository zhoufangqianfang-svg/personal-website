export async function translateText(text: string): Promise<string> {
  const response = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  const data = (await response.json().catch(() => null)) as
    | { translation?: string; error?: string }
    | null;

  if (!response.ok || !data?.translation) {
    throw new Error(data?.error ?? `翻译失败（HTTP ${response.status}）`);
  }
  return data.translation;
}
