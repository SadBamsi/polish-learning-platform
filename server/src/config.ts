import { z } from 'zod';

export const DEFAULT_PORT = 3000;
export const DEFAULT_DATABASE_URL = './data/app.sqlite';
export const DEFAULT_AUDIO_DIR = './data/audio';

/**
 * Схема сырых переменных окружения. Имена ключей совпадают с env,
 * значения приводятся и валидируются, для отсутствующих подставляются дефолты.
 */
const envSchema = z.object({
  PORT: z.coerce
    .number()
    .int('PORT должен быть целым числом')
    .min(1, 'PORT должен быть больше 0')
    .max(65535, 'PORT должен быть не больше 65535')
    .default(DEFAULT_PORT),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL не может быть пустой строкой')
    .default(DEFAULT_DATABASE_URL),
});

/** Валидированная конфигурация приложения (camelCase, удобно для кода). */
export type Config = {
  port: number;
  databaseUrl: string;
};

/** Сырые переменные окружения (process.env или объект из теста). */
export type Env = Record<string, string | undefined>;

function formatIssues(error: z.ZodError): string {
  const lines = error.issues.map((issue) => {
    const path = issue.path.map((part) => String(part)).join('.');
    return `  - ${path === '' ? '(корень)' : path}: ${issue.message}`;
  });
  return ['Некорректная конфигурация окружения:', ...lines].join('\n');
}

/**
 * Валидирует сырое окружение и возвращает типизированный конфиг.
 * Бросает `Error` с перечислением всех проблем, если значение невалидно.
 */
export function loadConfig(env: Env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(formatIssues(result.error));
  }

  const raw = result.data;
  return {
    port: raw.PORT,
    databaseUrl: raw.DATABASE_URL,
  };
}

/**
 * Каталог, из которого сервер раздаёт аудио по `/audio/...`.
 * Пустая строка (или строка из одних пробелов) считается ошибкой конфигурации.
 */
export function loadAudioDir(env: Env): string {
  const raw = env.AUDIO_DIR;
  if (raw === undefined) {
    return DEFAULT_AUDIO_DIR;
  }

  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new Error('AUDIO_DIR не может быть пустой строкой');
  }

  return trimmed;
}
