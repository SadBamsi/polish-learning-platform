import { describe, expect, it, vi } from 'vitest';
import type { AudioLike } from './audio.js';
import { audioUrl, createBrowserAudioPlayer } from './audio.js';

interface FakeAudio extends AudioLike {
  play: ReturnType<typeof vi.fn<() => Promise<void>>>;
  pause: ReturnType<typeof vi.fn<() => void>>;
}

function createFakeAudio(): FakeAudio {
  return {
    currentTime: 12.5,
    play: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    pause: vi.fn<() => void>(() => undefined),
  };
}

describe('audioUrl', () => {
  it('кодирует сегменты пути и добавляет префикс', () => {
    expect(audioUrl('a/b c.wav')).toBe('/audio/a/b%20c.wav');
    expect(audioUrl('b c.wav')).toBe('/audio/b%20c.wav');
    expect(audioUrl('/a/b c.wav')).toBe('/audio/a/b%20c.wav');
    expect(audioUrl('фразы/привет.wav')).toBe(
      '/audio/%D1%84%D1%80%D0%B0%D0%B7%D1%8B/%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82.wav',
    );
  });
});

describe('createBrowserAudioPlayer', () => {
  it('play создаёт объект по URL и вызывает play', async () => {
    const audio = createFakeAudio();
    const factory = vi.fn<(url: string) => AudioLike>(() => audio);
    const player = createBrowserAudioPlayer(factory);

    await player.play('/audio/a/b.wav');

    expect(factory).toHaveBeenCalledTimes(1);
    expect(factory.mock.calls[0]?.[0]).toBe('/audio/a/b.wav');
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.pause).not.toHaveBeenCalled();
  });

  it('второй play останавливает первый до старта нового', async () => {
    const first = createFakeAudio();
    const second = createFakeAudio();
    const order: string[] = [];
    first.pause = vi.fn<() => void>(() => {
      order.push('pause-first');
    });
    second.play = vi.fn<() => Promise<void>>(() => {
      order.push('play-second');
      return Promise.resolve();
    });

    const created: AudioLike[] = [first, second];
    const factory = vi.fn<(url: string) => AudioLike>((url: string) => {
      order.push(`create:${url}`);
      return created.shift() ?? first;
    });
    const player = createBrowserAudioPlayer(factory);

    await player.play('/audio/one.wav');
    await player.play('/audio/two.wav');

    expect(order).toEqual([
      'create:/audio/one.wav',
      'pause-first',
      'create:/audio/two.wav',
      'play-second',
    ]);
    expect(first.pause).toHaveBeenCalledTimes(1);
    expect(first.currentTime).toBe(0);
    expect(second.play).toHaveBeenCalledTimes(1);
  });

  it('stop без воспроизведения не падает, после play ставит паузу и обнуляет время', async () => {
    const player = createBrowserAudioPlayer(() => createFakeAudio());

    expect(() => player.stop()).not.toThrow();

    const audio = createFakeAudio();
    audio.currentTime = 30;
    const inner = createBrowserAudioPlayer(() => audio);
    await inner.play('/audio/x.wav');
    inner.stop();

    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(0);
    expect(() => inner.stop()).not.toThrow();
    expect(audio.pause).toHaveBeenCalledTimes(1);
  });

  it('пробрасывает ошибку audio.play и остаётся корректным для stop', async () => {
    const audio = createFakeAudio();
    audio.play = vi.fn<() => Promise<void>>(() => Promise.reject(new Error('nope')));
    const player = createBrowserAudioPlayer(() => audio);

    await expect(player.play('/audio/bad.wav')).rejects.toThrow('nope');
    expect(() => player.stop()).not.toThrow();
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(0);
  });
});
