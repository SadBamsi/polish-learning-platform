import { DefaultScheduler, State } from 'ts-fsrs';

/**
 * Наше состояние карточки: совпадает со столбцами таблицы `cards`.
 * Даты — настоящие `Date`, а не строки и не таймстампы.
 */
export interface CardState {
  due: Date;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: number;
  lastReview: Date | null;
  scheduledDays: number;
  learningStep: number;
}

export type Grade = 1 | 2 | 3 | 4;

export interface ReviewOutcome {
  state: CardState;
  reviewedAt: Date;
  rating: Grade;
}

export interface Srs {
  newCardState(now: Date): CardState;
  review(input: { cardId: number; state: CardState; grade: Grade; now: Date }): ReviewOutcome;
}

/**
 * Структура карточки, которую ожидает `ts-fsrs` v6. Все поля обязательны,
 * иначе `review` бросает ошибку. Держим её в одном месте вместе с
 * функциями перевода туда-обратно.
 */
interface FsrsCardShape {
  cardId: string | number;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  state: State;
  scheduleStatus: 'new' | 'learning' | 'review';
  dueAt: Date;
  lastReviewAt: Date | null;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
}

/** `scheduleStatus` выводится из `state`. */
function scheduleStatusOf(state: number): FsrsCardShape['scheduleStatus'] {
  switch (state) {
    case State.New:
      return 'new';
    case State.Learning:
    case State.Relearning:
      return 'learning';
    case State.Review:
      return 'review';
    default:
      throw new RangeError(`Неизвестное состояние карточки: ${String(state)}`);
  }
}

/** `CardState` -> карточка `ts-fsrs`. Копирует даты, чтобы не отдавать наружу наши объекты. */
function toFsrsCard(cardId: number, card: CardState): FsrsCardShape {
  // Валидация состояния: для значений вне 0..3 бросает `RangeError`.
  const scheduleStatus = scheduleStatusOf(card.state);

  return {
    cardId: String(cardId),
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    state: card.state as State,
    scheduleStatus,
    dueAt: new Date(card.due.getTime()),
    lastReviewAt: card.lastReview === null ? null : new Date(card.lastReview.getTime()),
    reps: card.reps,
    lapses: card.lapses,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningStep,
  };
}

/** Карточка `ts-fsrs` -> `CardState`. Снова копирует даты. */
function fromFsrsCard(card: FsrsCardShape): CardState {
  return {
    due: new Date(card.dueAt.getTime()),
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReview: card.lastReviewAt === null ? null : new Date(card.lastReviewAt.getTime()),
    scheduledDays: card.scheduledDays,
    learningStep: card.learningStep,
  };
}

function assertGrade(grade: number): asserts grade is Grade {
  if (!Number.isInteger(grade) || grade < 1 || grade > 4) {
    throw new RangeError(`grade должен быть целым из 1..4, получено: ${String(grade)}`);
  }
}

/**
 * Создаёт обёртку над `ts-fsrs`. Планировщик поднимается один раз,
 * дальше все функции чистые и детерминированные.
 */
export async function createSrs(): Promise<Srs> {
  const scheduler = await DefaultScheduler({ version: 'FSRS-7' });

  return {
    newCardState(now: Date): CardState {
      return fromFsrsCard(scheduler.newCard({ now, cardId: '0' }));
    },

    review({
      cardId,
      state,
      grade,
      now,
    }: {
      cardId: number;
      state: CardState;
      grade: Grade;
      now: Date;
    }): ReviewOutcome {
      assertGrade(grade);

      const result = scheduler.review({
        card: toFsrsCard(cardId, state),
        grade,
        now,
      });

      return {
        state: fromFsrsCard(result.card),
        reviewedAt: new Date(now.getTime()),
        rating: grade,
      };
    },
  };
}
