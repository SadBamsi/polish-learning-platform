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
  /** Сколько держать модель в памяти после запроса: "30s", число секунд, 0 = выгрузить сразу. */
  keepAlive?: string | number;
  /** Паузы перед повторами при сетевой ошибке (мс). По умолчанию 5, 15, 30 с. */
  retryDelaysMs?: number[];
  /** Уровень рассуждений: true/false или имя уровня из /api/show (у qwen4: false, off, low, high, xhigh). */
  think?: boolean | string;
  /** Потолок токенов ответа вместе с рассуждениями. */
  numPredict?: number;
}

/** Разбирает OLLAMA_THINK: "true"/"false" в boolean, остальное — имя уровня. Пусто — не задавать. */
export function parseThink(raw: string | undefined): boolean | string | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}

/**
 * Разбирает значение OLLAMA_KEEP_ALIVE. Голые числа превращаются в секунды,
 * потому что строка без единицы ("30") API Ollama отвергает.
 */
export function parseKeepAlive(raw: string | undefined): string | number | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^-?(?:\d+(?:\.\d+)?(?:ns|us|µs|ms|s|m|h))+$/.test(v)) return v;
  throw new Error(`Некорректный OLLAMA_KEEP_ALIVE: "${raw}". Примеры: 30s, 5m, 0, -1`);
}

export type Chat = (messages: ChatMessage[]) => Promise<string>;

/** Текст причины сетевой ошибки fetch: код (ECONNREFUSED и т. п.) или сообщение. */
export function describeFetchError(e: unknown): string {
  const err = e as Error & { cause?: { code?: string; message?: string } };
  const code = err.cause?.code ?? err.cause?.message;
  return code ? `${err.message} (${code})` : err.message;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function createOllamaChat(opts: OllamaOptions): Chat {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const delays = opts.retryDelaysMs ?? [5_000, 15_000, 30_000];
  const body = (messages: ChatMessage[]): string =>
    JSON.stringify({
      model: opts.model,
      messages,
      stream: false,
      ...(opts.think === undefined ? {} : { think: opts.think }),
      ...(opts.keepAlive === undefined ? {} : { keep_alive: opts.keepAlive }),
      options: {
        num_ctx: opts.numCtx ?? 32768,
        temperature: opts.temperature ?? 0.3,
        ...(opts.numPredict === undefined ? {} : { num_predict: opts.numPredict }),
      },
    });

  return async (messages) => {
    let res: Response | undefined;
    let lastError: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        res = await fetch(`${base}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: body(messages),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 15 * 60_000),
        });
        break;
      } catch (e) {
        lastError = e;
        // Таймаут запроса не повторяем: это не сетевой сбой, а слишком долгий ответ.
        if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) break;
        const delay = delays[attempt];
        if (delay === undefined) break;
        await sleep(delay);
      }
    }
    if (!res) {
      throw new Error(`Ollama недоступна по ${base}: ${describeFetchError(lastError)}`, {
        cause: lastError,
      });
    }
    if (!res.ok) throw new Error(`Ollama ответила ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { message?: { content?: string } };
    const content = data.message?.content;
    if (typeof content !== 'string') throw new Error('Ollama вернула ответ без message.content');
    return content;
  };
}
