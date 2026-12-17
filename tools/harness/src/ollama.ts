export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OllamaOptions {
  baseUrl: string;
  model: string;
  numCtx?: number;
  temperature?: number;
  timeoutMs?: number;
}

export type Chat = (messages: ChatMessage[]) => Promise<string>;

export function createOllamaChat(opts: OllamaOptions): Chat {
  const base = opts.baseUrl.replace(/\/+$/, '');
  return async (messages) => {
    let res: Response;
    try {
      res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: opts.model,
          messages,
          stream: false,
          options: { num_ctx: opts.numCtx ?? 32768, temperature: opts.temperature ?? 0.3 },
        }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 15 * 60_000),
      });
    } catch (e) {
      throw new Error(`Ollama недоступна по ${base}: ${(e as Error).message}`, { cause: e });
    }
    if (!res.ok) throw new Error(`Ollama ответила ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { message?: { content?: string } };
    const content = data.message?.content;
    if (typeof content !== 'string') throw new Error('Ollama вернула ответ без message.content');
    return content;
  };
}
