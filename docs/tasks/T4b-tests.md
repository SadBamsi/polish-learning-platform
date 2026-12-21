# T4b-tests. Тесты сервисного слоя

В первом прогоне T4b был написан `server/src/api/service.ts` (код уже просмотрен и принят), а файл тестов `server/src/api/service.test.ts` пропущен. Твоя задача: написать ТОЛЬКО `server/src/api/service.test.ts` по разделу «Критерии приёмки и тесты» ниже. `service.ts` приложен как контекст, менять его можно только если тест вскрыл настоящую ошибку (тогда верни и его).

Ниже полная исходная спецификация T4b.

---

Предусловие: T2, T3, T4a выполнены. Контракт — `@plp/shared` (`import { ... } from '@plp/shared'`, пакет уже подключён к серверу).

Цель: чистые функции доступа к БД без Fastify. Файлы: `server/src/api/service.ts`, `server/src/api/service.test.ts`. Схему БД и другие файлы не менять.

## Что уже есть (проверено)

- `import { createDb, migrateDb, type AppDb } from '../db/db.js'`. `createDb(':memory:')` → `{ db, close }`, затем `migrateDb(db)`.
- Таблицы из `../db/schema.js`: `phrases`, `cards`, `reviews`, тип `CARD_KINDS`. Столбцы `cards`: `id, phraseId, kind, due (Date), stability, difficulty, reps, lapses, state, stabilityFast, scheduledDays, learningStep, lastReview (Date | null)`. У `phrases`: `id, pl, ru, audioPath, audioSlowPath, tag`. У `reviews`: `id, cardId, rating, reviewedAt (Date)`.
- `import { createSrs, type Srs, type CardState, type Grade } from '../srs/scheduler.js'`. `createSrs()` асинхронная. `CardState` имеет те же поля, что и столбцы `cards` (кроме `id, phraseId, kind`): `due, stability, stabilityFast, difficulty, reps, lapses, state, lastReview, scheduledDays, learningStep`. `srs.newCardState(now)`→`CardState`; `srs.review({ cardId, state, grade, now })`→`{ state: CardState, reviewedAt, rating }`.
- Результаты `srs` для новой карточки: оценка 1 (Again) → `state` 1, `due` = now + 1 минута; оценка 3 (Good) → `state` 2, `due` примерно через 4.8 суток; повтор оценки 1 на карточке в состоянии 2 → `state` 3, `lapses` + 1.
- Транзакции drizzle для better-sqlite3 СИНХРОННЫЕ: `db.transaction((tx) => { ...; return значение; })`. Колбэк не может быть `async` (будет ошибка), внутри используй `tx.insert(...).values(...).run()`, `.returning().all()`, `tx.select()...all()`, `tx.update(...).set(...).where(...).run()`. Бросок исключения откатывает транзакцию. Операторы `eq, and, lte, asc` — из `drizzle-orm`.
- Типы DTO (`PhraseDto`, `QueueItem`, `ReviewResponse`, `Rating`, `CardKind`) берутся из `@plp/shared`.

## Функции (экспортировать с этими именами)

```ts
export function ensureCards(db: AppDb, srs: Srs, now: Date): number;
export function getQueue(
  db: AppDb,
  opts: { now: Date; limit: number; kind?: CardKind; random: () => number },
): QueueItem[];
export function submitReview(
  db: AppDb,
  srs: Srs,
  input: { cardId: number; rating: Rating; now: Date },
): { ok: true; review: ReviewResponse } | { ok: false; error: 'card_not_found' };
export function listPhrases(db: AppDb): PhraseDto[];
```

- `ensureCards`: для каждой фразы создаёт недостающие карточки обоих видов (`CARD_KINDS`) с начальным состоянием `srs.newCardState(now)`; существующие не трогает. Всё в одной транзакции. Возвращает число созданных. Повторный вызов возвращает 0.
- `getQueue`: карточки с `due <= now`, при заданном `kind` — только этого вида; порядок `due` по возрастанию, затем `id`; не больше `limit`. К каждой карточке присоединяется фраза (`PhraseDto`). Для `listen_choose` `options` = русский перевод фразы + до 3 отвлекающих вариантов (`ru` других фраз; все значения уникальны и отличаются от правильного), перемешанные алгоритмом Фишера–Йетса на основе `random()` (`random` возвращает число в `[0, 1)`; отвлекающие выбирай тоже через него). Если других фраз меньше трёх, вариантов просто меньше. Для `listen_type` `options: null`.
- `submitReview`: в одной транзакции читает карточку (нет — `{ ok: false, error: 'card_not_found' }` и ничего не пишет), считает новое состояние через `srs.review({ cardId, state, grade: rating, now })`, обновляет все поля состояния карточки, добавляет строку в `reviews` (`rating`, `reviewedAt: now`), возвращает `ReviewResponse` (`due` — `toISOString()` нового срока, `reviewId` — id вставленной строки).
- `listPhrases`: все фразы по возрастанию `id`.

## Критерии приёмки и тесты

Тесты используют `createDb(':memory:')`, `migrateDb`, настоящий `createSrs()` (создай один раз в `beforeAll`), фиксированное `now = new Date('2026-01-01T10:00:00.000Z')`. Все результаты `getQueue`, `submitReview`, `listPhrases` дополнительно прогоняй через схемы из `@plp/shared` (`QueueItemSchema`, `ReviewResponseSchema`, `PhraseDtoSchema`).

1. `ensureCards` на 3 фразах создаёт 6 карточек, повторно — 0; новая фраза добавляет 2.
2. `getQueue` сразу после `ensureCards` возвращает все карточки, учитывает `limit` и `kind`.
3. `getQueue`: карточка с `due` в будущем не попадает; порядок по `due`, затем `id`.
4. `options` у `listen_choose`: содержит правильный перевод, без повторов, длина `min(4, число уникальных ru)`; у `listen_type` — `null`; с `random: () => 0` результат детерминирован (проверь двумя вызовами).
5. С одной фразой в базе `options` = `[ru этой фразы]`.
6. `submitReview` с оценкой 1: `state` 1, `due` = now + 1 мин; в `reviews` появилась строка; после этого при `now` карточки в очереди нет, а при `now + 2 мин` есть.
7. `submitReview` с оценкой 3 на новой карточке: `state` 2, `reps` 1; повторная оценка 1 в более поздний момент: `state` 3, `lapses` 1.
8. Несуществующая `cardId` → `{ ok: false, error: 'card_not_found' }`, таблица `reviews` пуста.
9. Откат: если вставка в `reviews` падает, состояние карточки не меняется (для этого теста подставь `srs` с методом `review`, который бросает исключение, и проверь, что карточка осталась прежней, а исключение вылетело).
10. `listPhrases` возвращает фразы по `id` и соответствует `PhraseDtoSchema`.
11. `CARD_KINDS` сервера (`../db/schema.js`) равен `CARD_KINDS` из `@plp/shared`.

## Запреты

Менять только `server/src/api/service.ts` и `server/src/api/service.test.ts`. Не использовать `as unknown`, `any`, `@ts-ignore`.
