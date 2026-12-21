# T3b. Обёртка над ts-fsrs

Предусловие: T3a выполнена, миграция `0001` сгенерирована. `ts-fsrs` 6.0.1 установлен.

Цель: `server/src/srs/scheduler.ts` и `server/src/srs/scheduler.test.ts`. Чистые функции, без БД.

## Как устроен ts-fsrs v6 (проверено на установленной версии, не придумывай другого API)

```ts
import { DefaultScheduler, Rating, State } from 'ts-fsrs';

const scheduler = await DefaultScheduler(); // async, один раз
const card = scheduler.newCard({ now, cardId: '42' }); // cardId — строка
const result = scheduler.review({ card, grade: Rating.Good, now }); // -> { card, revlog }
```

- `Rating.Again=1, Hard=2, Good=3, Easy=4`. `State.New=0, Learning=1, Review=2, Relearning=3`.
- Поля карточки ts-fsrs (ВСЕ обязательны при `review`, иначе ошибка): `cardId` (string), `stability`, `stabilityFast`, `difficulty` (числа), `state` (число), `scheduleStatus` (`'new'` | `'learning'` | `'review'`), `dueAt` (Date), `lastReviewAt` (Date или `null`), `reps`, `lapses`, `scheduledDays`, `learningStep` (числа).
- Даты должны быть настоящими `Date`, не строками.
- `scheduleStatus` выводится из `state`: `State.New` → `'new'`, `State.Learning` и `State.Relearning` → `'learning'`, `State.Review` → `'review'`.
- `review` не изменяет переданную карточку и при одинаковых входных данных (включая `cardId`) даёт одинаковый результат.
- Проверенные примеры для новой карточки на `now = 2026-01-01T00:00:00.000Z`: Again → state 1, due `+1 мин`; Hard → state 1, due около `+14 ч`; Good → state 2, due около `+4.8 дня`; Easy → state 2, due около `+53 дня`. Again на карточке в состоянии Review → state 3, `lapses` +1, due `+10 мин`.

## Наш тип (совпадает со столбцами таблицы `cards`)

```ts
export interface CardState {
  due: Date;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: number;
  lastReview: Date | null;
  scheduledDays: number;
  learningStep: number;
}
export type Grade = 1 | 2 | 3 | 4;
export interface ReviewOutcome {
  state: CardState;
  reviewedAt: Date;
  rating: Grade;
}
export interface Srs {
  newCardState(now: Date): CardState;
  review(input: { cardId: number; state: CardState; grade: Grade; now: Date }): ReviewOutcome;
}
export async function createSrs(): Promise<Srs>;
```

Внутри: функции перевода `CardState` в карточку ts-fsrs (`cardId: String(cardId)`, `dueAt: due`, `lastReviewAt: lastReview`, `scheduleStatus` из `state`) и обратно (`due: card.dueAt`, `lastReview: card.lastReviewAt`). Эти функции держи в одном месте этого файла. `newCardState` создаёт карточку через `scheduler.newCard({ now, cardId: '0' })` и переводит в `CardState`.

`review` проверяет `grade`: значение вне 1..4 (или нецелое) бросает `RangeError`.

## Критерии приёмки и тесты (фиксированное `now`, без реального времени)

1. `newCardState(now)`: `state` 0, `due` равен `now`, `reps` 0, `lapses` 0, `lastReview` равен `null`.
2. Good на новой карточке: `state` 2, `due` позже `now`, `reps` 1, `lastReview` равен `now`.
3. Again на новой карточке: `state` 1, `due` ровно на 1 минуту позже `now`.
4. Порядок для новой карточки: `due` при Again < Hard < Good < Easy (строго).
5. Детерминизм: два вызова с одинаковыми аргументами дают одинаковый результат (`toEqual`).
6. Входное состояние не изменяется (сравни глубокую копию до и после).
7. Цепочка: результат Good, затем второй `review` в момент `due` этого результата: `reps` равно 2, `state` 2.
8. Again на карточке в Review (получи её цепочкой): `state` 3, `lapses` равно 1.
9. `grade` 0, 5 и 2.5 бросают `RangeError`.
10. `ReviewOutcome.rating` совпадает с переданной оценкой, `reviewedAt` равен `now`.

## Дополнение после ревью (важно)

- Создавай планировщик с явной версией: `await DefaultScheduler({ version: 'FSRS-7' })`. Тогда типы ts-fsrs точные (у карточки есть `stabilityFast`), и приведения `as unknown as ...` не нужны.
- `stabilityFast` меняется при каждой оценке (около 3.1 после первого Good, около 175 после второго). Его нужно брать из результата `review`.
- Дополнительные тесты: (11) после двух подряд Good `stabilityFast` второго результата отличается от первого и от входного (`not.toBe`); (12) `review` с состоянием вне 0..3 бросает `RangeError`.
