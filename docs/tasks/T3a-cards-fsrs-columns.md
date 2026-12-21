# T3a. Столбцы FSRS в таблице cards

Причина: ts-fsrs v6 требует для восстановления карточки поля, которых в `cards` нет. Нужно добавить три столбца. Больше ничего не меняй.

В `server/src/db/schema.ts`, таблица `cards`, добавь после `state`:

- `stabilityFast` (`stability_fast`) — real, not null, по умолчанию 0
- `scheduledDays` (`scheduled_days`) — real, not null, по умолчанию 0
- `learningStep` (`learning_step`) — integer, not null, по умолчанию 0

В `server/src/db/schema.test.ts` обнови ожидаемый список столбцов `cards` (добавь три новых имени). Остальные проверки не удаляй и не ослабляй.

Верни `schema.ts` и `schema.test.ts` целиком. Другие файлы не меняй.
