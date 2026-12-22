import { useEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { QueueItem, Rating } from '@plp/shared';
import { ApiError } from './api.js';
import type { ApiClient } from './api.js';
import type { AudioPlayer } from './audio.js';
import { ChooseExercise } from './ChooseExercise.js';
import { DictationExercise } from './DictationExercise.js';
import { dictationRating } from './dictation.js';

export interface AppProps {
  api: ApiClient;
  player: AudioPlayer;
}

const QUEUE_LIMIT = 10;
const RATING_GOOD: Rating = 3;
const RATING_AGAIN: Rating = 1;
const UNKNOWN_ERROR_MESSAGE = 'неизвестная ошибка';

function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : UNKNOWN_ERROR_MESSAGE;
}

function Shell(props: { children: ReactNode }): ReactElement {
  const { children } = props;
  return (
    <main className="app">
      <h1 className="app-title">Польский на слух</h1>
      <div className="card">{children}</div>
    </main>
  );
}

export function App(props: AppProps): ReactElement {
  const { api, player } = props;
  const [items, setItems] = useState<readonly QueueItem[]>([]);
  const [index, setIndex] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<boolean>(false);
  const [reloadToken, setReloadToken] = useState<number>(0);
  const aliveRef = useRef<boolean>(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async (): Promise<void> => {
      setLoading(true);
      setError(null);
      try {
        const next = await api.getQueue({ limit: QUEUE_LIMIT });
        if (cancelled) {
          return;
        }
        setItems(next);
        setIndex(0);
        setSaveError(false);
      } catch (caught) {
        if (cancelled) {
          return;
        }
        setItems([]);
        setIndex(0);
        setError(describeError(caught));
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [api, reloadToken]);

  const reload = (): void => {
    setReloadToken((token) => token + 1);
  };

  const handleAnswer = (item: QueueItem, rating: Rating): void => {
    void api.postReview({ cardId: item.cardId, rating }).then(
      () => {
        if (aliveRef.current) {
          setSaveError(false);
        }
      },
      () => {
        if (aliveRef.current) {
          setSaveError(true);
        }
      },
    );
  };

  const handleNext = (): void => {
    setSaveError(false);
    setIndex((current) => current + 1);
  };

  if (loading) {
    return (
      <Shell>
        <p className="message">Загрузка…</p>
      </Shell>
    );
  }

  if (error !== null) {
    return (
      <Shell>
        <p className="message">Не удалось загрузить карточки: {error}</p>
        <button type="button" className="btn btn-primary" onClick={reload}>
          Повторить
        </button>
      </Shell>
    );
  }

  if (items.length === 0) {
    return (
      <Shell>
        <p className="message">На сегодня всё. Возвращайтесь позже.</p>
      </Shell>
    );
  }

  const item: QueueItem | undefined = items[index];

  if (item === undefined) {
    return (
      <Shell>
        <p className="message">Сессия завершена</p>
        <button type="button" className="btn btn-primary" onClick={reload}>
          Загрузить ещё
        </button>
      </Shell>
    );
  }

  let exercise: ReactElement;
  switch (item.kind) {
    case 'listen_choose':
      exercise = (
        <ChooseExercise
          key={item.cardId}
          item={item}
          player={player}
          onAnswer={(answer) => {
            handleAnswer(item, answer.correct ? RATING_GOOD : RATING_AGAIN);
          }}
          onNext={handleNext}
        />
      );
      break;
    case 'listen_type':
      exercise = (
        <DictationExercise
          key={item.cardId}
          item={item}
          player={player}
          onAnswer={(answer) => {
            handleAnswer(item, dictationRating(answer.result));
          }}
          onNext={handleNext}
        />
      );
      break;
    default: {
      const exhaustive: never = item.kind;
      throw new Error(`Неизвестный вид упражнения: ${String(exhaustive)}`);
    }
  }

  return (
    <Shell>
      <p className="progress-text">
        Карточка {index + 1} из {items.length}
      </p>
      <progress
        className="progress-bar"
        max={items.length}
        value={index}
        aria-label="Прогресс сессии"
      />
      {exercise}
      {saveError ? <p className="warning">Не удалось сохранить оценку</p> : null}
    </Shell>
  );
}
