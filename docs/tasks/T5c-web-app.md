# T5c. Клиент: приложение, сессия повторений, точка входа

Предусловие: T5a, T5b выполнены. Приложены как контекст.

Цель: экран-контейнер, который тянет очередь, показывает упражнения по одному и отправляет оценки. Файлы: `web/src/App.tsx`, `web/src/App.test.tsx`, `web/src/main.tsx`. Остальное не менять (`web/index.html` и `web/vite.config.ts` уже есть и защищены).

## Окружение (проверено)

То же, что в T5b: React 19 с автоматическим JSX, первая строка теста `// @vitest-environment jsdom`, `import { userEvent } from '@testing-library/user-event'`, `afterEach(cleanup)`, без jest-dom. Для ожидания асинхронных обновлений используй `await screen.findByText(...)` / `findByRole(...)` и `waitFor` из `@testing-library/react`. Запрещено: `any`, `as unknown`, `@ts-ignore`.

Из T5a: `ApiClient`, `ApiError` (`web/src/api.ts`), `AudioPlayer` (`web/src/audio.ts`). Из T5b: `ChooseExercise` (`web/src/ChooseExercise.tsx`). Оценки FSRS: верно — `3` (Good), неверно — `1` (Again); тип `Rating` из `@plp/shared`.

## `App.tsx`

```ts
export interface AppProps {
  api: ApiClient;
  player: AudioPlayer;
}
export function App(props: AppProps): ReactElement;
```

Состояния и поведение:

1. При монтировании один раз грузит очередь: `api.getQueue({ limit: 10, kind: 'listen_choose' })`. Пока идёт загрузка — текст «Загрузка…». Эффект должен быть безопасен к двойному запуску (StrictMode) и к размонтированию: используй флаг отмены в cleanup, чтобы устаревший ответ не менял состояние.
2. Ошибка загрузки: текст «Не удалось загрузить карточки: {message}» (для `ApiError` — его `message`, иначе «неизвестная ошибка») и кнопка «Повторить», которая грузит заново.
3. Пустая очередь: текст «На сегодня всё. Возвращайтесь позже.».
4. Иначе по одному показывает `<ChooseExercise key={item.cardId} .../>` и строку прогресса «Карточка {n} из {всего}».
5. `onAnswer`: вызывает `api.postReview({ cardId, rating })` (верно → 3, неверно → 1). Если вызов упал — под упражнением текст «Не удалось сохранить оценку» (дальше идти можно).
6. `onNext`: следующая карточка. После последней — текст «Сессия завершена» и кнопка «Загрузить ещё», которая снова грузит очередь с начала (шаг 1).

## `main.tsx`

Находит `document.getElementById('root')`; если нет — бросает `Error('Не найден #root')`. Рендерит `<StrictMode><App api={createApiClient()} player={createBrowserAudioPlayer()} /></StrictMode>` через `createRoot` из `react-dom/client`. Тестов для этого файла не нужно.

## Тесты (`App.test.tsx`)

`api` — заглушка `{ getQueue: vi.fn(...), postReview: vi.fn(...) }`, `player` — заглушка. Данные: 2 элемента `QueueItem` вида `listen_choose` с разными фразами и вариантами.

1. Видна «Загрузка…», затем первая карточка и «Карточка 1 из 2»; `getQueue` вызван с `{ limit: 10, kind: 'listen_choose' }` один раз.
2. Верный ответ → `postReview({ cardId, rating: 3 })`; неверный → `rating: 1`.
3. После «Дальше» — вторая карточка («Карточка 2 из 2»); после второй «Дальше» — «Сессия завершена».
4. «Загрузить ещё» повторно вызывает `getQueue` и показывает новую очередь.
5. Пустая очередь → «На сегодня всё. Возвращайтесь позже.».
6. `getQueue` отклоняется `ApiError(0, 'network', 'Нет связи с сервером')` → видны сообщение и «Повторить»; после нажатия и успешного ответа показывается карточка.
7. `postReview` отклоняется → «Не удалось сохранить оценку», а «Дальше» работает.
