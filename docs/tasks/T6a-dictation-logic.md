# T6a. Диктант: функция проверки ответа

Предусловие: T5 выполнена. Приложен контракт (`shared/src/api.ts`: тип `Rating` = 1 | 2 | 3 | 4).

Цель: чистая логика без React. Файлы: `web/src/dictation.ts`, `web/src/dictation.test.ts`. Больше ничего не трогай. Тесту jsdom не нужен. Запрещено: `any`, `as unknown`, `@ts-ignore`.

## Что экспортировать

```ts
export type DictationResult = 'correct' | 'almost' | 'wrong';
export function matchesDictation(input: string, expected: string): DictationResult;
export function dictationRating(result: DictationResult): Rating; // Rating из '@plp/shared'
```

## Правила `matchesDictation`

1. Нормализация обеих строк: `normalize('NFC')`, нижний регистр (`toLocaleLowerCase('pl')`), удалить всю пунктуацию (регулярное выражение `/\p{P}/gu`, дефис и тире тоже), схлопнуть любые пробельные символы в один пробел (`/\s+/g`), обрезать края.
2. Нормализованные строки равны → `'correct'`.
3. Иначе убери диакритику у обеих: `normalize('NFD')`, удали `/\p{M}/gu`, и ОТДЕЛЬНО замени `ł` на `l` (буква `ł` при NFD не раскладывается, без этой замены `l` вместо `ł` не засчитается). Если после этого строки равны → `'almost'`.
4. Иначе `'wrong'`. Пустой ввод (после нормализации) — всегда `'wrong'`, даже если `expected` тоже пустой после нормализации.

`dictationRating`: `'correct'` → 3 (Good), `'almost'` → 2 (Hard), `'wrong'` → 1 (Again).

## Тесты

Таблица `it.each` из пар `[input, expected, ожидаемый результат]`, ТОЧНО эти случаи (можно добавить свои, но не убирать):

| input               | expected        | результат |
| ------------------- | --------------- | --------- |
| `Dzień dobry`       | `Dzień dobry`   | correct   |
| `dzień dobry`       | `Dzień dobry`   | correct   |
| `  Dzień   dobry  ` | `Dzień dobry`   | correct   |
| `Dzień dobry!`      | `Dzień dobry`   | correct   |
| `Dzień, dobry.`     | `Dzień dobry`   | correct   |
| `ŁÓŻKO`             | `łóżko`         | correct   |
| `Cześć!`            | `Cześć`         | correct   |
| `Dzien dobry`       | `Dzień dobry`   | almost    |
| `Dziekuje`          | `Dziękuję`      | almost    |
| `Dzieki`            | `Dzięki`        | almost    |
| `Prosze`            | `Proszę`        | almost    |
| `lozko`             | `łóżko`         | almost    |
| `Czesc`             | `Cześć`         | almost    |
| `Dobry wieczor`     | `Dobry wieczór` | almost    |
| `Jak sie masz?`     | `Jak się masz?` | almost    |
| `sa`                | `są`            | almost    |
| `Do widzenia`       | `Dzień dobry`   | wrong     |
| `Dzien dobri`       | `Dzień dobry`   | wrong     |
| `` (пусто)          | `Tak`           | wrong     |
| `   ` (пробелы)     | `Tak`           | wrong     |
| `!!!`               | `...`           | wrong     |

Плюс отдельные тесты: `dictationRating` для трёх результатов; строки в разной Unicode-форме (`'e\u0301'` против `'é'`) считаются равными (`correct`).
