# T6b. Диктант: компонент упражнения и общий блок аудио

Предусловие: T6a выполнена. Приложены как контекст `ChooseExercise.tsx`, его тест, `audio.ts`, `dictation.ts`.

Цель: компонент `DictationExercise` и вынос кнопок аудио в общий компонент. Файлы: `web/src/AudioControls.tsx`, `web/src/AudioControls.test.tsx`, `web/src/DictationExercise.tsx`, `web/src/DictationExercise.test.tsx`, правка `web/src/ChooseExercise.tsx`. Тесты `web/src/ChooseExercise.test.tsx` НЕ менять: после рефакторинга они обязаны проходить как есть.

## Окружение (проверено)

То же, что в T5b: React 19 с автоматическим JSX (без `import React`), в тестах первая строка `// @vitest-environment jsdom`, `import { cleanup, render, screen } from '@testing-library/react'`, `import { userEvent } from '@testing-library/user-event'` (именованно), `afterEach(cleanup)`, без jest-dom (проверки через `textContent`, `queryByText` + `toBeNull()`, `.disabled`, `.value`). Тип возвращаемого значения компонента — `ReactElement` из `react`. Весь видимый текст — по-русски, как здесь. Запрещено: `any`, `as unknown`, `@ts-ignore`.

## `AudioControls`

```ts
export interface AudioControlsProps {
  phrase: PhraseDto;
  player: AudioPlayer;
}
export function AudioControls(props: AudioControlsProps): ReactElement;
```

Вынеси из `ChooseExercise` без изменения поведения: кнопки «Слушать» и «Медленнее» (пути, `disabled`, запасной путь для «Медленнее»), текст «Аудио пока недоступно», обработку ошибки `play` («Не удалось воспроизвести звук»). `ChooseExercise` теперь рисует `<AudioControls phrase={item.phrase} player={player} />`. Тесты `AudioControls.test.tsx`: те же сценарии, что в `ChooseExercise.test.tsx` про аудио (пути, повторные нажатия, запасной путь, отсутствие аудио, ошибка `play`).

## `DictationExercise`

```ts
export interface DictationExerciseProps {
  item: QueueItem; // kind 'listen_type', options равен null
  player: AudioPlayer;
  onAnswer: (answer: { input: string; result: DictationResult }) => void;
  onNext: () => void;
}
export function DictationExercise(props: DictationExerciseProps): ReactElement;
```

Поведение:

1. Блок `AudioControls`; поле ввода с доступным именем «Что вы услышали?» (`<label>` + `<input type="text">`, атрибуты `lang="pl"`, `autoComplete="off"`, `autoCapitalize="off"`, `spellCheck={false}`); кнопка «Проверить».
2. Всё в `<form>`: Enter в поле отправляет форму. Кнопка «Проверить» `disabled`, пока в поле только пробелы или пусто.
3. Отправка (только первая): `result = matchesDictation(input, item.phrase.pl)`, вызвать `onAnswer({ input, result })` ровно один раз, поле и кнопка «Проверить» становятся `disabled`.
4. После ответа показываются: итог — «Верно!» (`correct`), «Почти верно: проверьте польские буквы» (`almost`), «Неверно» (`wrong`); строка «Правильно: {pl}» в элементе с `lang="pl"` (текст `Правильно: ` вне этого элемента, внутри только польская фраза); «Перевод: {ru}»; кнопка «Дальше», вызывающая `onNext`. До ответа польского текста фразы на экране НЕТ.

## Тесты `DictationExercise.test.tsx`

1. До ответа: поле, «Проверить» disabled, «Слушать»/«Медленнее», польской фразы нет.
2. Ввод точной фразы + клик «Проверить» → `onAnswer` с `result: 'correct'`, «Верно!», «Перевод», кнопка «Дальше».
3. Ввод без диакритики → `almost`, виден текст «Почти верно: проверьте польские буквы».
4. Неверный ввод → `wrong`, «Неверно», показана правильная польская фраза.
5. Enter в поле отправляет форму (`user.type(поле, 'текст{Enter}')`).
6. После ответа поле и «Проверить» disabled; повторного `onAnswer` нет.
7. Пробельный ввод оставляет «Проверить» disabled.
8. «Дальше» вызывает `onNext`.
