// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueueItem } from '@plp/shared';
import { DictationExercise } from './DictationExercise.js';
import type { AudioPlayer } from './audio.js';

afterEach(cleanup);

function makeItem(overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    cardId: 1,
    kind: 'listen_type',
    phrase: {
      id: 7,
      pl: 'Dobry dzień',
      ru: 'Добрый день',
      audioPath: '/audio/a/dobry.mp3',
      audioSlowPath: '/audio/a/dobry-slow.mp3',
      tag: 'greetings',
    },
    options: null,
    ...overrides,
  };
}

function makePlayer(): AudioPlayer {
  return { play: vi.fn(async () => {}), stop: vi.fn() };
}

function input(): HTMLInputElement {
  return screen.getByLabelText('Что вы услышали?') as HTMLInputElement;
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

describe('DictationExercise', () => {
  it('до ответа: поле, «Проверить» disabled, кнопки аудио, польской фразы нет', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    expect(input()).toBeDefined();
    expect(button('Проверить').disabled).toBe(true);
    expect(button('Слушать')).toBeDefined();
    expect(button('Медленнее')).toBeDefined();
    expect(screen.queryByText('Dobry dzień')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Дальше' })).toBeNull();
    expect(onAnswer).not.toHaveBeenCalled();
    void user;
  });

  it('точная фраза: onAnswer один раз с correct, виден итог и перевод', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.type(input(), 'Dobry dzień');
    expect(button('Проверить').disabled).toBe(false);
    await user.click(button('Проверить'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ input: 'Dobry dzień', result: 'correct' });
    expect(screen.getByText('Верно!')).toBeDefined();
    expect(screen.getByText('Перевод: Добрый день')).toBeDefined();
    expect(button('Дальше')).toBeDefined();
  });

  it('ввод без диакритики даёт almost', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.type(input(), 'Dobry dzien');
    await user.click(button('Проверить'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ input: 'Dobry dzien', result: 'almost' });
    expect(screen.getByText('Почти верно: проверьте польские буквы')).toBeDefined();
  });

  it('неверный ввод: wrong, показана правильная польская фраза', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.type(input(), 'Dobranoc');
    await user.click(button('Проверить'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ input: 'Dobranoc', result: 'wrong' });
    expect(screen.getByText('Неверно')).toBeDefined();
    const pl = screen.getByText('Dobry dzień');
    expect(pl.getAttribute('lang')).toBe('pl');
  });

  it('Enter в поле отправляет форму', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.type(input(), 'Dobry dzień{Enter}');

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ input: 'Dobry dzień', result: 'correct' });
    expect(screen.getByText('Верно!')).toBeDefined();
  });

  it('после ответа поле и «Проверить» disabled, повторного onAnswer нет', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.type(input(), 'Dobry dzień');
    await user.click(button('Проверить'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(input().disabled).toBe(true);
    expect(button('Проверить').disabled).toBe(true);

    await user.click(button('Проверить'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('пробельный ввод оставляет «Проверить» disabled', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.type(input(), '   ');
    expect(button('Проверить').disabled).toBe(true);

    await user.type(input(), ' Dobry dzień ');
    expect(button('Проверить').disabled).toBe(false);
    await user.click(button('Проверить'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ input: '    Dobry dzień ', result: 'correct' });
  });

  it('«Дальше» вызывает onNext', async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    render(
      <DictationExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={vi.fn()}
        onNext={onNext}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Дальше' })).toBeNull();
    await user.type(input(), 'Dobry dzień');
    await user.click(button('Проверить'));
    await user.click(button('Дальше'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
