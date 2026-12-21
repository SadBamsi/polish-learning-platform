# T4a. Контракт API в `shared/`

Предусловие: пакет `@plp/shared` уже создан нами (`shared/package.json`, `exports` → `./src/index.ts`, зависимость `zod` 4.6.7). `package.json` не трогай.

Цель: zod-схемы и выведенные типы контракта API. Пишется в `shared/src/api.ts`, всё реэкспортируется из `shared/src/index.ts` (сейчас там временная заглушка `export const PROBE = 1 as const;` — удали её). Тесты: `shared/src/api.test.ts`.

## Окружение

- `import { z } from 'zod'` (zod 4.6.7). Для ISO-даты в zod 4 используй `z.iso.datetime()`. Типы выводи через `z.infer<typeof Схема>`.
- Импорты относительные с суффиксом `.js`, типы через `import type`. Реэкспорт из `index.ts`: `export * from './api.js';`.
- Других зависимостей нет. В `shared/` нельзя импортировать из `server/`.

## Что экспортировать (имена точные)

Для каждой схемы `XSchema` экспортируй также тип `X = z.infer<typeof XSchema>`.

- `CARD_KINDS = ['listen_choose', 'listen_type'] as const`, `CardKindSchema = z.enum(CARD_KINDS)`.
- `RatingSchema` — объединение литералов `1 | 2 | 3 | 4` (`z.union([z.literal(1), ...])`). Тип `Rating`.
- `PhraseDtoSchema`: `{ id: целое > 0, pl: непустая строка, ru: непустая строка, audioPath: строка | null, audioSlowPath: строка | null, tag: строка }`.
- `QueueItemSchema`: `{ cardId: целое > 0, kind: CardKind, phrase: PhraseDto, options: массив строк | null }`. Для `listen_choose` `options` — варианты перевода (русские строки), для `listen_type` — `null`.
- `QueueQuerySchema`: `{ limit: z.coerce.number().int().min(1).max(100).default(20), kind: CardKindSchema.optional() }` (приходит из query-строки, поэтому `coerce`).
- `QueueResponseSchema`: `{ items: QueueItem[] }`.
- `ReviewRequestSchema`: `{ cardId: целое > 0, rating: Rating }`.
- `ReviewResponseSchema`: `{ reviewId: целое > 0, cardId: целое > 0, rating: Rating, due: ISO-строка даты-времени, state: целое 0..3, reps: целое >= 0, lapses: целое >= 0 }`.
- `PhrasesResponseSchema`: `{ phrases: PhraseDto[] }`.
- `ErrorResponseSchema`: `{ error: непустая строка, message: строка, issues: массив { path: строка, message: строка } (необязательное поле) }`.

## Тесты (`shared/src/api.test.ts`)

1. Корректные примеры всех схем проходят `safeParse`.
2. `RatingSchema` отвергает 0, 5, 2.5, `'3'`.
3. `ReviewRequestSchema` отвергает `cardId: 0`, `cardId: 1.5`, отсутствие `rating`.
4. `QueueQuerySchema`: пустой объект даёт `limit: 20` и `kind: undefined`; `{ limit: '5' }` даёт число 5; `{ limit: '0' }`, `{ limit: '101' }`, `{ kind: 'x' }` отвергаются.
5. `ReviewResponseSchema` отвергает `due: 'вчера'` и принимает `new Date().toISOString()`.
6. `CARD_KINDS` в точности равен `['listen_choose', 'listen_type']`.
7. `ErrorResponseSchema` принимает объект без `issues` и с `issues`.

## Запреты

Не менять другие файлы, кроме `shared/src/api.ts`, `shared/src/api.test.ts`, `shared/src/index.ts`.
