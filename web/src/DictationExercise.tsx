import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import type { QueueItem } from '@plp/shared';
import { AudioControls } from './AudioControls.js';
import type { AudioPlayer } from './audio.js';
import { matchesDictation } from './dictation.js';
import type { DictationResult } from './dictation.js';

export interface DictationExerciseProps {
  item: QueueItem;
  player: AudioPlayer;
  onAnswer: (answer: { input: string; result: DictationResult }) => void;
  onNext: () => void;
}

interface AnswerState {
  input: string;
  result: DictationResult;
}

const INPUT_ID = 'dictation-input';

function summary(result: DictationResult): string {
  switch (result) {
    case 'correct':
      return 'Верно!';
    case 'almost':
      return 'Почти верно: проверьте польские буквы';
    case 'wrong':
      return 'Неверно';
  }
}

export function DictationExercise(props: DictationExerciseProps): ReactElement {
  const { item, player, onAnswer, onNext } = props;
  const [value, setValue] = useState('');
  const [answer, setAnswer] = useState<AnswerState | null>(null);

  const canCheck: boolean = value.trim().length > 0;

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (answer !== null || !canCheck) {
      return;
    }
    const next: AnswerState = { input: value, result: matchesDictation(value, item.phrase.pl) };
    setAnswer(next);
    onAnswer({ input: next.input, result: next.result });
  };

  return (
    <section className="exercise">
      <AudioControls phrase={item.phrase} player={player} />
      <form className="dictation" onSubmit={submit}>
        <label htmlFor={INPUT_ID}>Что вы услышали?</label>
        <input
          id={INPUT_ID}
          className="dictation-input"
          type="text"
          lang="pl"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          value={value}
          disabled={answer !== null}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <button type="submit" className="btn btn-primary" disabled={answer !== null || !canCheck}>
          Проверить
        </button>
      </form>
      {answer !== null ? (
        <div className="feedback" data-result={answer.result}>
          <p className="feedback-title">{summary(answer.result)}</p>
          <p>
            Правильно:{' '}
            <span className="polish" lang="pl">
              {item.phrase.pl}
            </span>
          </p>
          <p>Перевод: {item.phrase.ru}</p>
          <button type="button" className="btn btn-primary" onClick={onNext}>
            Дальше
          </button>
        </div>
      ) : null}
    </section>
  );
}
