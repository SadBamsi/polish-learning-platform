// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PhraseDto } from '@plp/shared';
import { AudioControls } from './AudioControls.js';
import { audioUrl } from './audio.js';
import type { AudioPlayer } from './audio.js';

afterEach(cleanup);

function makePhrase(overrides: Partial<PhraseDto> = {}): PhraseDto {
  return {
    id: 7,
    pl: 'Dobry dzień',
    ru: 'Добрый день',
    audioPath: '/audio/a/dobry.mp3',
    audioSlowPath: '/audio/a/dobry-slow.mp3',
    tag: 'greetings',
    ...overrides,
  };
}

function makePlayer(): AudioPlayer {
  return { play: vi.fn(async () => {}), stop: vi.fn() };
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

describe('AudioControls', () => {
  it('«Слушать» и «Медленнее» вызывают play с нужными путями', async () => {
    const user = userEvent.setup();
    const player = makePlayer();
    const phrase = makePhrase();
    const mainPath: string = phrase.audioPath ?? '';
    const slowPath: string = phrase.audioSlowPath ?? '';
    render(<AudioControls phrase={phrase} player={player} />);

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
    const phrase = makePhrase({ audioSlowPath: null });
    render(<AudioControls phrase={phrase} player={player} />);

    expect(button('Медленнее').disabled).toBe(false);
    await user.click(button('Медленнее'));
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledWith(audioUrl(phrase.audioPath ?? ''));
  });

  it('без аудио кнопки disabled, виден текст, play не вызывался', async () => {
    const user = userEvent.setup();
    const player = makePlayer();
    const phrase = makePhrase({ audioPath: null, audioSlowPath: null });
    render(<AudioControls phrase={phrase} player={player} />);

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
    render(<AudioControls phrase={makePhrase()} player={player} />);

    await user.click(button('Слушать'));
    expect(screen.getByText('Не удалось воспроизвести звук')).toBeDefined();
    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it('успешное воспроизведение после ошибки скрывает сообщение', async () => {
    const user = userEvent.setup();
    let fail = true;
    const player: AudioPlayer = {
      play: vi.fn(async () => {
        if (fail) {
          throw new Error('boom');
        }
      }),
      stop: vi.fn(),
    };
    render(<AudioControls phrase={makePhrase()} player={player} />);

    await user.click(button('Слушать'));
    expect(screen.getByText('Не удалось воспроизвести звук')).toBeDefined();

    fail = false;
    await user.click(button('Слушать'));
    expect(screen.queryByText('Не удалось воспроизвести звук')).toBeNull();
    expect(player.play).toHaveBeenCalledTimes(2);
  });
});
