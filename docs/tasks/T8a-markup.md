# T8a. Клиент: разметка под стили

Предусловие: T6 выполнена. Приложены `App.tsx`, `AudioControls.tsx`, `ChooseExercise.tsx`, `DictationExercise.tsx`.

Цель: добавить в разметку классы и атрибуты, по которым следующая задача (T8b) напишет CSS. CSS в этой задаче НЕ пиши и не импортируй. Поведение, тексты, роли и доступные имена не меняй: все существующие тесты должны проходить как есть, их менять нельзя.

Файлы: четыре приложенных `.tsx` и новый `web/src/styling.test.tsx`.

## Классы и атрибуты (имена точные)

`App.tsx`:

- Всё содержимое, во всех состояниях (загрузка, ошибка, пусто, конец, упражнение), обёрнуто в `<main className="app">`, первым элементом внутри — `<h1 className="app-title">Польский на слух</h1>`, затем `<div className="card">` с содержимым состояния. Чтобы не повторять обёртку, сделай небольшую локальную функцию/компонент в том же файле.
- «Карточка n из N»: `<p className="progress-text">` (один элемент, текст как раньше), сразу после него `<progress className="progress-bar" max={items.length} value={index} aria-label="Прогресс сессии" />`.
- Сообщения «Загрузка…», «На сегодня всё…», «Сессия завершена», ошибка загрузки: `<p className="message">`. «Не удалось сохранить оценку»: `<p className="warning">`.
- Кнопки «Повторить», «Загрузить ещё»: `className="btn btn-primary"`.

`AudioControls.tsx`:

- Контейнер двух кнопок `className="audio-controls"`; «Слушать» — `btn btn-audio`, «Медленнее» — `btn btn-audio btn-slow`.
- «Аудио пока недоступно» и «Не удалось воспроизвести звук» — `className="warning"`.

`ChooseExercise.tsx`:

- `<section className="exercise">`; контейнер вариантов `className="options"`; каждая кнопка варианта `className="btn option"`.
- После ответа у кнопки правильного варианта (`option === item.phrase.ru`) атрибут `data-state="correct"`; у выбранной неправильной — `data-state="wrong"`. У остальных кнопок и до ответа атрибута нет.
- Блок результата: `<div className="feedback" data-result={'correct' | 'wrong'}>`; строка «Верно!»/«Неверно» — `<p className="feedback-title">`; польская фраза — `<p className="polish" lang="pl">`.
- «Дальше» — `btn btn-primary`.

`DictationExercise.tsx`:

- `<section className="exercise">`; форма `className="dictation"`; поле `className="dictation-input"`; «Проверить» — `btn btn-primary`.
- Блок результата: `<div className="feedback" data-result={answer.result}>` (значения `correct`, `almost`, `wrong`); заголовок результата — `feedback-title`; у `<span lang="pl">` добавь `className="polish"`; «Дальше» — `btn btn-primary`.

## Тесты `styling.test.tsx`

Окружение как в T5b: первая строка `// @vitest-environment jsdom`, `userEvent` именованным импортом, `afterEach(cleanup)`, без jest-dom. Запрещено: `any`, `as unknown`, `@ts-ignore`.

1. `ChooseExercise`: после неверного ответа у выбранной кнопки `data-state="wrong"`, у правильной `data-state="correct"`, у третьей атрибута нет; `.feedback` имеет `data-result="wrong"`.
2. `ChooseExercise`: до ответа ни у одной кнопки нет `data-state`.
3. `DictationExercise`: после ввода без диакритики `.feedback` имеет `data-result="almost"`.
4. `App` с двумя карточками: есть заголовок «Польский на слух», `<progress>` с `max` 2 и `value` 0.
