# T5b. Клиент: компонент упражнения «услышал — выбрал перевод»

Предусловие: T5a выполнена (`web/src/api.ts`, `web/src/audio.ts`). Приложены как контекст.

Цель: презентационный компонент одного упражнения. Файлы: `web/src/ChooseExercise.tsx`, `web/src/ChooseExercise.test.tsx`. Остальное не менять.

## Окружение (проверено)

- React 19, автоматический JSX-рантайм: в файлах НЕ нужно `import React`. Хуки: `import { useState } from 'react'`. Компонент — обычная функция с явно описанным интерфейсом пропсов.
- Тесты `.tsx`:
  - ПЕРВАЯ строка файла: `// @vitest-environment jsdom`.
  - `import { cleanup, render, screen } from '@testing-library/react';`
  - `import { userEvent } from '@testing-library/user-event';` (именно именованный импорт; `import userEvent from ...` не компилируется). Сценарий: `const user = userEvent.setup(); await user.click(screen.getByRole('button', { name: 'Слушать' }));`.
  - Автоочистка DOM не включена: добавь `afterEach(cleanup)` (`afterEach` из `vitest`).
  - `@testing-library/jest-dom` НЕТ. Проверяй через `textContent`, `screen.queryByText(...)` (`toBeNull()`), `(button as HTMLButtonElement).disabled`.
- Типы: `QueueItem` из `@plp/shared`; `AudioPlayer`, `audioUrl` из `./audio.js`. В тестах плеер — заглушка: `{ play: vi.fn(async () => {}), stop: vi.fn() }`.
- Весь видимый текст — по-русски, как в этой спеке. Запрещено: `any`, `as unknown`, `@ts-ignore`.

## Компонент

```ts
export interface ChooseExerciseProps {
  item: QueueItem; // kind 'listen_choose', options — варианты перевода
  player: AudioPlayer;
  onAnswer: (answer: { selected: string; correct: boolean }) => void;
  onNext: () => void;
}
export function ChooseExercise(props: ChooseExerciseProps): JSX.Element;
```

Если `JSX.Element` не находится, используй `import type { ReactElement } from 'react'` и тип `ReactElement`.

Поведение:

1. Кнопки «Слушать» и «Медленнее» (доступное имя ровно такое). «Слушать» вызывает `player.play(audioUrl(item.phrase.audioPath))`; «Медленнее» — то же с `audioSlowPath`, а если он `null` — с `audioPath`. Можно нажимать сколько угодно раз (каждое нажатие — новый вызов `play`). Ошибку `play` перехвати и покажи текст «Не удалось воспроизвести звук» (компонент не должен падать).
2. Если соответствующего пути аудио нет (`null`), кнопка `disabled`; если нет обоих путей, ещё показывается текст «Аудио пока недоступно».
3. Варианты ответа — кнопки с именем, равным тексту варианта, в порядке `item.options`. Если `options` равен `null` или пуст — текст «Нет вариантов ответа».
4. До ответа польский текст `item.phrase.pl` НЕ показывается (это упражнение на слух).
5. Клик по варианту (только первый): вызывает `onAnswer({ selected, correct: selected === item.phrase.ru })` ровно один раз; все варианты становятся `disabled`; показывается итог — текст «Верно!» или «Неверно», затем строка «Правильный ответ: {ru}» и польская фраза в элементе с `lang="pl"`; кнопка «Дальше».
6. «Дальше» вызывает `onNext`. До ответа кнопки «Дальше» нет.

## Тесты

1. До ответа: есть кнопки «Слушать», «Медленнее» и все варианты; польского текста нет; «Дальше» нет.
2. Верный вариант: `onAnswer` вызван один раз с `correct: true`, виден «Верно!», правильный ответ и польский текст, варианты `disabled`.
3. Неверный вариант: `correct: false`, «Неверно», показан правильный перевод.
4. Повторный клик по другому варианту после ответа ничего не вызывает (`onAnswer` один раз).
5. «Слушать» дважды → `play` вызван дважды с `audioUrl(audioPath)`; «Медленнее» → с `audioSlowPath`; при `audioSlowPath: null` → с `audioPath`.
6. Без аудио (оба `null`): кнопки disabled, виден текст «Аудио пока недоступно», `play` не вызывался.
7. `play` отклоняется → виден «Не удалось воспроизвести звук».
8. «Дальше» после ответа вызывает `onNext`.
9. `options: null` → «Нет вариантов ответа».
