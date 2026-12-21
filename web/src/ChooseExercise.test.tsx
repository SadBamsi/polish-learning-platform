// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueueItem } from '@plp/shared';
import { ChooseExercise } from './ChooseExercise.js';
import { audioUrl } from './audio.js';
import type { AudioPlayer } from './audio.js';

afterEach(cleanup);

function makeItem(overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    cardId: 1,
    kind: 'listen_choose',
    phrase: {
      id: 7,
      pl: 'Dobry dzień',
      ru: 'Добрый день',
      audioPath: '/audio/a/dobry.mp3',
      audioSlowPath: '/audio/a/dobry-slow.mp3',
      tag: 'greetings',
    },
    options: ['Добрый день', 'Спокойной ночи', 'До свидания'],
    ...overrides,
  };
}

function makePlayer(): AudioPlayer {
  return { play: vi.fn(async () => {}), stop: vi.fn() };
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

describe('ChooseExercise', () => {
  it('до ответа показывает кнопки и варианты, но не польский текст', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    const onNext = vi.fn();
    render(
      <ChooseExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={onNext}
      />,
    );

    expect(button('Слушать')).toBeDefined();
    expect(button('Медленнее')).toBeDefined();
    expect(button('Добрый день')).toBeDefined();
    expect(button('Спокойной ночи')).toBeDefined();
    expect(button('До свидания')).toBeDefined();
    expect(screen.queryByText('Dobry dzień')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Дальше' })).toBeNull();
    expect(onAnswer).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
    void user;
  });

  it('верный вариант: onAnswer один раз, итог виден, варианты disabled', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    const player = makePlayer();
    render(
      <ChooseExercise item={makeItem()} player={player} onAnswer={onAnswer} onNext={vi.fn()} />,
    );

    await user.click(button('Добрый день'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ selected: 'Добрый день', correct: true });
    expect(screen.getByText('Верно!')).toBeDefined();
    expect(screen.getByText('Правильный ответ: Добрый день')).toBeDefined();
    const pl = screen.getByText('Dobry dzień');
    expect(pl.getAttribute('lang')).toBe('pl');
    expect(button('Добрый день').disabled).toBe(true);
    expect(button('Спокойной ночи').disabled).toBe(true);
    expect(button('До свидания').disabled).toBe(true);
    expect(button('Дальше')).toBeDefined();
  });

  it('неверный вариант: correct false и показан правильный перевод', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <ChooseExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.click(button('До свидания'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ selected: 'До свидания', correct: false });
    expect(screen.getByText('Неверно')).toBeDefined();
    expect(screen.getByText('Правильный ответ: Добрый день')).toBeDefined();
    expect(screen.getByText('Dobry dzień')).toBeDefined();
  });

  it('повторный клик по варианту после ответа ничего не вызывает', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    render(
      <ChooseExercise
        item={makeItem()}
        player={makePlayer()}
        onAnswer={onAnswer}
        onNext={vi.fn()}
      />,
    );

    await user.click(button('Добрый день'));
    expect(button('Спокойной ночи').disabled).toBe(true);
    expect(onAnswer).toHaveBeenCalledTimes(1);

    await user.click(button('Добрый день'));
    await user.click(button('Спокойной ночи'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('«Слушать» и «Медленнее» вызывают play с нужными путями', async () => {
    const user = userEvent.setup();
    const player = makePlayer();
    const item = makeItem();
    const mainPath: string = item.phrase.audioPath ?? '';
    const slowPath: string = item.phrase.audioSlowPath ?? '';
    render(<ChooseExercise item={item} player={player} onAnswer={vi.fn()} onNext={vi.fn()} />);

    await user.click(button('Слушать'));
    await user.click(button('Слушать'));
    expect(player.play).toHaveBeenCalledTimes(2);
    expect(player.play).toHaveBeenNthCalledWith(1, audioUrl(mainPath));
    expect(player.play).toHaveBeenNthCalledWith(2, audioUrl(mainPath));

    await user.click(button('Медленнее'));
    expect(player.play).toHaveBeenCalledTimes(3);
    expect(player.play).toHaveBeenNthCalledWith(3, audioUrl(slowPath));
  });

  it('при audioSlowPath null «Медленнее» играет audioPath', async () => {
    const user = userEvent.setup();
    const player = makePlayer();
    const item = makeItem({
      phrase: { ...makeItem().phrase, audioSlowPath: null },
    });
    render(<ChooseExercise item={item} player={player} onAnswer={vi.fn()} onNext={vi.fn()} />);

    expect(button('Медленнее').disabled).toBe(false);
    await user.click(button('Медленнее'));
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledWith(audioUrl(item.phrase.audioPath ?? ''));
  });

  it('без аудио кнопки disabled, виден текст, play не вызывался', async () => {
    const user = userEvent.setup();
    const player = makePlayer();
    const item = makeItem({
      phrase: { ...makeItem().phrase, audioPath: null, audioSlowPath: null },
    });
    render(<ChooseExercise item={item} player={player} onAnswer={vi.fn()} onNext={vi.fn()} />);

    expect(button('Слушать').disabled).toBe(true);
    expect(button('Медленнее').disabled).toBe(true);
    expect(screen.getByText('Аудио пока недоступно')).toBeDefined();
    expect(player.play).not.toHaveBeenCalled();
    void user;
  });

  it('ошибка play показывает сообщение', async () => {
    const user = userEvent.setup();
    const player: AudioPlayer = {
      play: vi.fn(async () => {
        throw new Error('boom');
      }),
      stop: vi.fn(),
    };
    render(
      <ChooseExercise item={makeItem()} player={player} onAnswer={vi.fn()} onNext={vi.fn()} />,
    );

    await user.click(button('Слушать'));
    expect(screen.getByText('Не удалось воспроизвести звук')).toBeDefined();
    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it('«Дальше» после ответа вызывает onNext', async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    render(
      <ChooseExercise item={makeItem()} player={makePlayer()} onAnswer={vi.fn()} onNext={onNext} />,
    );

    expect(screen.queryByRole('button', { name: 'Дальше' })).toBeNull();
    await user.click(button('Добрый день'));
    await user.click(button('Дальше'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('options null показывает «Нет вариантов ответа»', async () => {
    render(
      <ChooseExercise
        item={makeItem({ options: null })}
        player={makePlayer()}
        onAnswer={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(screen.getByText('Нет вариантов ответа')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Добрый день' })).toBeNull();
  });
});
