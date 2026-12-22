// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { QueueItem, ReviewResponse } from '@plp/shared';
import { App } from './App.js';
import { ChooseExercise } from './ChooseExercise.js';
import { DictationExercise } from './DictationExercise.js';
import type { ApiClient } from './api.js';
import type { AudioPlayer } from './audio.js';

afterEach(cleanup);

function chooseItem(): QueueItem {
  return {
    cardId: 1,
    kind: 'listen_choose',
    phrase: {
      id: 11,
      ru: 'dobranoc',
      pl: 'dobranoc',
      audioPath: null,
      audioSlowPath: null,
      tag: 'test',
    },
    options: ['dzień dobry', 'dobranoc', 'dziękuję'],
  };
}

function dictationItem(): QueueItem {
  return {
    cardId: 2,
    kind: 'listen_type',
    phrase: {
      id: 12,
      ru: 'dzień dobry',
      pl: 'dziękuję',
      audioPath: null,
      audioSlowPath: null,
      tag: 'test',
    },
    options: null,
  };
}

const player: AudioPlayer = {
  play: () => Promise.resolve(),
  stop: () => undefined,
};

function noopAnswer(): void {
  // намеренно пусто: колбэк не используется в этих тестах
}

function reviewResponse(): ReviewResponse {
  return {
    reviewId: 1,
    cardId: 1,
    rating: 3,
    due: '2024-01-01T00:00:00.000Z',
    state: 0,
    reps: 0,
    lapses: 0,
  };
}

describe('разметка упражнений', () => {
  it('ChooseExercise помечает кнопки состояниями после неверного ответа', () => {
    const { container } = render(
      <ChooseExercise
        item={chooseItem()}
        player={player}
        onAnswer={noopAnswer}
        onNext={noopAnswer}
      />,
    );

    const optionButtons = Array.from(container.querySelectorAll('.options button'));
    expect(optionButtons).toHaveLength(3);

    fireEvent.click(optionButtons[0] as HTMLButtonElement);

    expect(optionButtons[0]?.getAttribute('data-state')).toBe('wrong');
    expect(optionButtons[1]?.getAttribute('data-state')).toBe('correct');
    expect(optionButtons[2]?.hasAttribute('data-state')).toBe(false);

    const feedback = container.querySelector('.feedback');
    expect(feedback?.getAttribute('data-result')).toBe('wrong');
  });

  it('ChooseExercise: до ответа у кнопок нет data-state', () => {
    const { container } = render(
      <ChooseExercise
        item={chooseItem()}
        player={player}
        onAnswer={noopAnswer}
        onNext={noopAnswer}
      />,
    );

    const optionButtons = Array.from(container.querySelectorAll('.options button'));
    expect(optionButtons).toHaveLength(3);
    for (const button of optionButtons) {
      expect(button.hasAttribute('data-state')).toBe(false);
    }
    expect(container.querySelector('.feedback')).toBeNull();
  });

  it('DictationExercise: ввод без диакритики даёт almost', () => {
    const { container } = render(
      <DictationExercise
        item={dictationItem()}
        player={player}
        onAnswer={noopAnswer}
        onNext={noopAnswer}
      />,
    );

    const input = screen.getByLabelText('Что вы услышали?');
    fireEvent.change(input, { target: { value: 'dziekuje' } });
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));

    const feedback = container.querySelector('.feedback');
    expect(feedback?.getAttribute('data-result')).toBe('almost');
  });

  it('App показывает заголовок и прогресс', async () => {
    const items: QueueItem[] = [chooseItem(), dictationItem()];
    const api: ApiClient = {
      getQueue: () => Promise.resolve(items),
      postReview: () => Promise.resolve(reviewResponse()),
    };

    render(<App api={api} player={player} />);

    expect(await screen.findByRole('heading', { name: 'Польский на слух' })).toBeTruthy();

    const progress = document.querySelector('progress');
    expect(progress).not.toBeNull();
    expect(progress?.getAttribute('max')).toBe('2');
    expect(progress?.getAttribute('value')).toBe('0');
  });
});
