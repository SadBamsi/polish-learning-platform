export interface GenerateStats {
  eval_count?: number;
  eval_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  load_duration?: number;
}

export interface PsModel {
  name?: string;
  model?: string;
  size?: number;
  size_vram?: number;
}

const NS = 1e9;

/** Токены в секунду; null, если данных нет. */
export function tokensPerSecond(count?: number, durationNs?: number): number | null {
  if (!count || !durationNs) return null;
  return count / (durationNs / NS);
}

/** Доля модели в VRAM от 0 до 1; null, если размеры неизвестны. */
export function vramShare(m: PsModel): number | null {
  if (!m.size || m.size_vram === undefined) return null;
  return m.size_vram / m.size;
}

export function findLoadedModel(models: PsModel[], wanted: string): PsModel | undefined {
  return models.find((m) => m.name === wanted || m.model === wanted);
}

const fmt = (n: number | null, digits = 1, unit = ''): string =>
  n === null ? 'нет данных' : `${n.toFixed(digits)}${unit}`;

export function formatReport(args: {
  model: string;
  stats: GenerateStats;
  loaded: PsModel | undefined;
}): string {
  const { model, stats, loaded } = args;
  const gen = tokensPerSecond(stats.eval_count, stats.eval_duration);
  const prompt = tokensPerSecond(stats.prompt_eval_count, stats.prompt_eval_duration);
  const share = loaded ? vramShare(loaded) : null;
  const gb = (b?: number): number | null => (b === undefined ? null : b / 1024 ** 3);
  const lines = [
    `Модель: ${model}`,
    `Генерация: ${fmt(gen, 1, ' ток/с')} (токенов: ${stats.eval_count ?? 'нет данных'})`,
    `Разбор промпта: ${fmt(prompt, 1, ' ток/с')}`,
    `Загрузка модели: ${fmt(stats.load_duration ? stats.load_duration / NS : null, 1, ' с')}`,
  ];
  if (loaded) {
    lines.push(
      `Размер в памяти: ${fmt(gb(loaded.size), 1, ' ГБ')}, из них в VRAM: ${fmt(gb(loaded.size_vram), 1, ' ГБ')}`,
      `Доля GPU: ${fmt(share === null ? null : share * 100, 0, '%')}, остальное на CPU/RAM`,
    );
  } else {
    lines.push('Модель не найдена в /api/ps (выгружена слишком рано?)');
  }
  return lines.join('\n');
}

/** Уникальный длинный промпт: случайный префикс исключает кэш префикса в Ollama. */
export function makeLongPrompt(lines: number, nonce = Math.random().toString(36).slice(2)): string {
  const body = Array.from(
    { length: lines },
    (_, i) =>
      `// ${nonce}-${i}: function item${i}(a: number, b: number): number { return a * ${i} + b; }`,
  ).join('\n');
  return `${body}\n\nReply with the single word OK.`;
}

export function formatPromptReport(stats: GenerateStats): string {
  const speed = tokensPerSecond(stats.prompt_eval_count, stats.prompt_eval_duration);
  const seconds = stats.prompt_eval_duration ? stats.prompt_eval_duration / NS : null;
  return [
    `Длинный промпт: ${stats.prompt_eval_count ?? 'нет данных'} токенов`,
    `Разбор: ${fmt(speed, 1, ' ток/с')}, время ${fmt(seconds, 1, ' с')}`,
  ].join('\n');
}
