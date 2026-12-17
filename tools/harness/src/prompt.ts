import { type ChatMessage } from './ollama.js';

export const SYSTEM_PROMPT = `Ты пишешь код TypeScript (strict, ESM) для монорепозитория. Правила:
- Отвечай ТОЛЬКО блоками вида:
<file path="относительный/путь.ts">
полное содержимое файла
</file>
- Всегда возвращай файлы целиком, не фрагменты и не диффы.
- Не меняй конфиги (eslint, tsconfig, prettier, vitest, package.json) и .env.
- Тесты нельзя удалять, пропускать (skip/todo/only) или ослаблять.
- Пиши тесты вместе с кодом (vitest), без обращений к сети.
- Не придумывай API библиотек: используй только то, что указано в задаче или контексте.`;

export function buildInitialMessages(
  task: string,
  contextFiles: Array<{ path: string; content: string }>,
): ChatMessage[] {
  const ctx = contextFiles
    .map((f) => `<context path="${f.path}">\n${f.content}\n</context>`)
    .join('\n');
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `Задача:\n${task}\n\nКонтекст:\n${ctx || '(нет)'}` },
  ];
}
