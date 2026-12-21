import { useState } from 'react';
import type { ReactElement } from 'react';
import type { QueueItem } from '@plp/shared';
import { AudioControls } from './AudioControls.js';
import type { AudioPlayer } from './audio.js';

export interface ChooseExerciseProps {
  item: QueueItem;
  player: AudioPlayer;
  onAnswer: (answer: { selected: string; correct: boolean }) => void;
  onNext: () => void;
}

interface AnswerState {
  selected: string;
  correct: boolean;
}

export function ChooseExercise(props: ChooseExerciseProps): ReactElement {
  const { item, player, onAnswer, onNext } = props;
  const [answer, setAnswer] = useState<AnswerState | null>(null);

  const options: readonly string[] = item.options ?? [];

  const choose = (selected: string): void => {
    if (answer !== null) {
      return;
    }
    const next: AnswerState = { selected, correct: selected === item.phrase.ru };
    setAnswer(next);
    onAnswer({ selected: next.selected, correct: next.correct });
  };

  return (
    <section>
      <AudioControls phrase={item.phrase} player={player} />
      {options.length === 0 ? (
        <p>Нет вариантов ответа</p>
      ) : (
        <div>
          {options.map((option) => (
            <button
              key={option}
              type="button"
              disabled={answer !== null}
              onClick={() => {
                choose(option);
              }}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {answer !== null ? (
        <div>
          <p>{answer.correct ? 'Верно!' : 'Неверно'}</p>
          <p>Правильный ответ: {item.phrase.ru}</p>
          <p lang="pl">{item.phrase.pl}</p>
          <button type="button" onClick={onNext}>
            Дальше
          </button>
        </div>
      ) : null}
    </section>
  );
}
