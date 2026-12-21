# T3b-fix. Правки после ревью

Верни `server/src/srs/scheduler.ts` и `server/src/srs/scheduler.test.ts` целиком.

1. В `scheduler.ts` замени `await DefaultScheduler()` на `await DefaultScheduler({ version: 'FSRS-7' })`. С явной версией типы ts-fsrs точные: у `scheduler.newCard(...)` и `scheduler.review(...).card` есть `stabilityFast: number`, поле `state` имеет тип `0 | 1 | 2 | 3`.
2. Убери приведение `as unknown as Parameters<typeof scheduler.review>[0] & FsrsReviewInput` и сопутствующий интерфейс `FsrsReviewInput`. Вызов `scheduler.review({ card, grade, now })` должен проходить `tsc` без приведений. `card` собирай в `toFsrsCard`; для поля `state` допустимо единственное приведение `card.state as State` после проверки значения в `scheduleStatusOf` (она уже бросает `RangeError` для значений вне 0..3 — вызывай её раньше присваивания). Приведения «через unknown» не используй.
3. В `scheduler.test.ts` добавь два теста, существующие не удаляй и не меняй:
   - после двух подряд Good (второй в момент `due` первого результата) `stabilityFast` второго результата не равен `stabilityFast` первого и не равен входному значению (`not.toBe`);
   - `review` с состоянием карточки `state: 7` бросает `RangeError`.
