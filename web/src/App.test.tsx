// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CardKind, QueueItem, Rating, ReviewRequest, ReviewResponse } from '@plp/shared';
import { ApiError } from './api.js';
import type { ApiClient } from './api.js';
import type { AudioPlayer } from './audio.js';
import { App } from './App.js';

afterEach(cleanup);

function makeItem(
  cardId: number,
  pl: string,
  ru: string,
  options: readonly string[],
  kind: CardKind = 'listen_choose',
): QueueItem {
  return {
    cardId,
    kind,
    phrase: {
      id: cardId * 10,
      pl,
      ru,
      audioPath: `/audio/a/${cardId}.mp3`,
      audioSlowPath: null,
      tag: 'greetings',
    },
    options: kind === 'listen_choose' ? [...options] : null,
  };
}

function makeQueue(): QueueItem[] {
  return [
    makeItem(1, 'Dobry dzień', 'Добрый день', ['Добрый день', 'Спокойной ночи']),
    makeItem(2, 'Do widzenia', 'До свидания', ['До свидания', 'Пока']),
  ];
}

function makeMixedQueue(): QueueItem[] {
  return [
    makeItem(1, 'Dobry dzień', 'Добрый день', ['Добрый день', 'Спокойной ночи']),
    makeItem(2, 'Do widzenia', 'До свидания', [], 'listen_type'),
  ];
}

function makeReview(cardId: number, rating: Rating): ReviewResponse {
  return {
    reviewId: cardId,
    cardId,
    rating,
    due: '2024-01-01T00:00:00.000Z',
    state: 1,
    reps: 1,
    lapses: 0,
  };
}

function makePlayer(): AudioPlayer {
  return { play: vi.fn(async () => {}), stop: vi.fn() };
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

function makeGetQueue(items: readonly QueueItem[] = makeQueue()): () => Promise<QueueItem[]> {
  return vi.fn(async (): Promise<QueueItem[]> => [...items]);
}

function makeApi(getQueue: () => Promise<QueueItem[]>): ApiClient {
  return {
    getQueue,
    postReview: vi.fn(async (request: ReviewRequest): Promise<ReviewResponse> =>
      makeReview(request.cardId, request.rating),
    ),
  };
}

describe('App', () => {
  it('показывает загрузку, затем первую карточку и прогресс; getQueue вызван один раз', async () => {
    const getQueue = makeGetQueue();
    render(<App api={makeApi(getQueue)} player={makePlayer()} />);

    expect(screen.getByText('Загрузка…')).toBeDefined();

    expect(await screen.findByText('Карточка 1 из 2')).toBeDefined();
    expect(screen.queryByText('Загрузка…')).toBeNull();
    expect(button('Добрый день')).toBeDefined();
    expect(getQueue).toHaveBeenCalledTimes(1);
    expect(getQueue).toHaveBeenCalledWith({ limit: 10 });
  });

  it('верный ответ отправляет rating 3, неверный — rating 1', async () => {
    const user = userEvent.setup();
    const api = makeApi(makeGetQueue());
    const postReview = api.postReview;
    render(<App api={api} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 2');
    await user.click(button('Добрый день'));
    expect(await screen.findByText('Верно!')).toBeDefined();
    expect(postReview).toHaveBeenCalledTimes(1);
    expect(postReview).toHaveBeenCalledWith({ cardId: 1, rating: 3 });

    await user.click(button('Дальше'));
    await screen.findByText('Карточка 2 из 2');
    await user.click(button('Пока'));
    expect(await screen.findByText('Неверно')).toBeDefined();
    expect(postReview).toHaveBeenCalledTimes(2);
    expect(postReview).toHaveBeenCalledWith({ cardId: 2, rating: 1 });
  });

  it('«Дальше» ведёт ко второй карточке, после неё — «Сессия завершена»', async () => {
    const user = userEvent.setup();
    render(<App api={makeApi(makeGetQueue())} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 2');
    await user.click(button('Добрый день'));
    await user.click(button('Дальше'));

    expect(await screen.findByText('Карточка 2 из 2')).toBeDefined();
    expect(button('До свидания')).toBeDefined();
    expect(screen.queryByText('Карточка 1 из 2')).toBeNull();

    await user.click(button('До свидания'));
    await user.click(button('Дальше'));

    expect(await screen.findByText('Сессия завершена')).toBeDefined();
    expect(screen.queryByText('Карточка 2 из 2')).toBeNull();
  });

  it('«Загрузить ещё» повторно грузит очередь и показывает новую', async () => {
    const user = userEvent.setup();
    const first = makeQueue();
    const second: QueueItem[] = [
      makeItem(3, 'Good night', 'Спокойной ночи', ['Спокойной ночи', 'Доброй ночи']),
    ];
    const getQueue = vi.fn(async (): Promise<QueueItem[]> => []);
    getQueue.mockResolvedValueOnce(first);
    getQueue.mockResolvedValueOnce(second);
    render(<App api={makeApi(getQueue)} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 2');
    await user.click(button('Добрый день'));
    await user.click(button('Дальше'));
    await user.click(button('До свидания'));
    await user.click(button('Дальше'));

    expect(await screen.findByText('Сессия завершена')).toBeDefined();
    await user.click(button('Загрузить ещё'));

    expect(await screen.findByText('Карточка 1 из 1')).toBeDefined();
    expect(button('Спокойной ночи')).toBeDefined();
    expect(getQueue).toHaveBeenCalledTimes(2);
  });

  it('пустая очередь показывает сообщение', async () => {
    render(<App api={makeApi(async () => [])} player={makePlayer()} />);

    expect(await screen.findByText('На сегодня всё. Возвращайтесь позже.')).toBeDefined();
    expect(screen.queryByText('Загрузка…')).toBeNull();
  });

  it('ошибка загрузки показывает сообщение и «Повторить», после повтора видна карточка', async () => {
    const user = userEvent.setup();
    const getQueue = vi.fn(async (): Promise<QueueItem[]> => []);
    getQueue.mockRejectedValueOnce(new ApiError(0, 'network', 'Нет связи с сервером'));
    getQueue.mockResolvedValueOnce(makeQueue());
    render(<App api={makeApi(getQueue)} player={makePlayer()} />);

    expect(
      await screen.findByText('Не удалось загрузить карточки: Нет связи с сервером'),
    ).toBeDefined();
    expect(button('Повторить')).toBeDefined();

    await user.click(button('Повторить'));

    expect(await screen.findByText('Карточка 1 из 2')).toBeDefined();
    expect(button('Добрый день')).toBeDefined();
    expect(getQueue).toHaveBeenCalledTimes(2);
  });

  it('ошибка postReview показывает сообщение, но «Дальше» работает', async () => {
    const user = userEvent.setup();
    const postReview = vi.fn(async (): Promise<ReviewResponse> => {
      throw new ApiError(500, 'boom', 'Сервер упал');
    });
    const failing: ApiClient = {
      getQueue: makeGetQueue(),
      postReview,
    };
    render(<App api={failing} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 2');
    await user.click(button('Добрый день'));

    expect(await screen.findByText('Не удалось сохранить оценку')).toBeDefined();
    expect(postReview).toHaveBeenCalledTimes(1);

    await user.click(button('Дальше'));
    expect(await screen.findByText('Карточка 2 из 2')).toBeDefined();
  });

  it('очередь из обоих видов: выбор, затем диктант', async () => {
    const user = userEvent.setup();
    render(<App api={makeApi(makeGetQueue(makeMixedQueue()))} player={makePlayer()} />);

    expect(await screen.findByText('Карточка 1 из 2')).toBeDefined();
    expect(button('Добрый день')).toBeDefined();
    expect(screen.queryByLabelText('Что вы услышали?')).toBeNull();

    await user.click(button('Добрый день'));
    await user.click(button('Дальше'));

    expect(await screen.findByText('Карточка 2 из 2')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Добрый день' })).toBeNull();
    expect(screen.getByLabelText('Что вы услышали?')).toBeDefined();
  });

  it('диктант: точный ввод отправляет rating 3', async () => {
    const user = userEvent.setup();
    const api = makeApi(
      makeGetQueue([makeItem(7, 'Dobry dzień', 'Добрый день', [], 'listen_type')]),
    );
    render(<App api={api} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 1');
    await user.type(screen.getByLabelText('Что вы услышали?'), 'Dobry dzień');
    await user.click(button('Проверить'));

    expect(await screen.findByText('Верно!')).toBeDefined();
    expect(api.postReview).toHaveBeenCalledTimes(1);
    expect(api.postReview).toHaveBeenCalledWith({ cardId: 7, rating: 3 });
  });

  it('диктант: ввод без диакритики отправляет rating 2', async () => {
    const user = userEvent.setup();
    const api = makeApi(
      makeGetQueue([makeItem(7, 'Dobry dzień', 'Добрый день', [], 'listen_type')]),
    );
    render(<App api={api} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 1');
    await user.type(screen.getByLabelText('Что вы услышали?'), 'Dobry dzien');
    await user.click(button('Проверить'));

    expect(await screen.findByText('Почти верно: проверьте польские буквы')).toBeDefined();
    expect(api.postReview).toHaveBeenCalledTimes(1);
    expect(api.postReview).toHaveBeenCalledWith({ cardId: 7, rating: 2 });
  });

  it('диктант: неверный ввод отправляет rating 1', async () => {
    const user = userEvent.setup();
    const api = makeApi(
      makeGetQueue([makeItem(7, 'Dobry dzień', 'Добрый день', [], 'listen_type')]),
    );
    render(<App api={api} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 1');
    await user.type(screen.getByLabelText('Что вы услышали?'), 'Dobranoc');
    await user.click(button('Проверить'));

    expect(await screen.findByText('Неверно')).toBeDefined();
    expect(api.postReview).toHaveBeenCalledTimes(1);
    expect(api.postReview).toHaveBeenCalledWith({ cardId: 7, rating: 1 });
  });

  it('ошибка postReview на диктанте показывает сообщение, «Дальше» работает', async () => {
    const user = userEvent.setup();
    const postReview = vi.fn(async (): Promise<ReviewResponse> => {
      throw new ApiError(500, 'boom', 'Сервер упал');
    });
    const failing: ApiClient = {
      getQueue: makeGetQueue(makeMixedQueue()),
      postReview,
    };
    render(<App api={failing} player={makePlayer()} />);

    await screen.findByText('Карточка 1 из 2');
    await user.click(button('Добрый день'));
    await user.click(button('Дальше'));

    await screen.findByText('Карточка 2 из 2');
    await user.type(screen.getByLabelText('Что вы услышали?'), 'Dobry dzień');
    await user.click(button('Проверить'));

    expect(await screen.findByText('Не удалось сохранить оценку')).toBeDefined();
    expect(postReview).toHaveBeenCalledTimes(2);

    await user.click(button('Дальше'));
    expect(await screen.findByText('Сессия завершена')).toBeDefined();
  });
});
