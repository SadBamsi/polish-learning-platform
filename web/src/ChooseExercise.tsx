import { useState } from 'react';
import type { ReactElement } from 'react';
import type { QueueItem } from '@plp/shared';
import { audioUrl } from './audio.js';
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
  const [audioError, setAudioError] = useState(false);

  const options: readonly string[] = item.options ?? [];
  const hasAudio: boolean = item.phrase.audioPath !== null;
  const hasSlow: boolean = item.phrase.audioSlowPath !== null;
  const noAudio: boolean = !hasAudio && !hasSlow;

  const play = async (path: string): Promise<void> => {
    try {
      await player.play(audioUrl(path));
      setAudioError(false);
    } catch {
      setAudioError(true);
    }
  };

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
      <div>
        <button
          type="button"
          disabled={!hasAudio}
          onClick={() => {
            void play(item.phrase.audioPath ?? '');
          }}
        >
          Слушать
        </button>
        <button
          type="button"
          disabled={noAudio}
          onClick={() => {
            void play(item.phrase.audioSlowPath ?? item.phrase.audioPath ?? '');
          }}
        >
          Медленнее
        </button>
      </div>
      {noAudio ? <p>Аудио пока недоступно</p> : null}
      {audioError ? <p>Не удалось воспроизвести звук</p> : null}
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
