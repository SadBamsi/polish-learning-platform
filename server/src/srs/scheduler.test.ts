import { describe, expect, it } from 'vitest';
import { createSrs, type CardState, type Grade, type Srs } from './scheduler.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const MINUTE = 60_000;

function clone(state: CardState): CardState {
  return structuredClone(state);
}

async function makeSrs(): Promise<Srs> {
  return await createSrs();
}

describe('createSrs', () => {
  it('newCardState даёт состояние новой карточки', async () => {
    const srs = await makeSrs();
    const state = srs.newCardState(NOW);

    expect(state.state).toBe(0);
    expect(state.due.getTime()).toBe(NOW.getTime());
    expect(state.reps).toBe(0);
    expect(state.lapses).toBe(0);
    expect(state.lastReview).toBeNull();
  });

  it('Good на новой карточке переводит в Review и ставит due позже now', async () => {
    const srs = await makeSrs();
    const outcome = srs.review({ cardId: 42, state: srs.newCardState(NOW), grade: 3, now: NOW });

    expect(outcome.state.state).toBe(2);
    expect(outcome.state.due.getTime()).toBeGreaterThan(NOW.getTime());
    expect(outcome.state.reps).toBe(1);
    expect(outcome.state.lastReview).not.toBeNull();
    expect(outcome.state.lastReview?.getTime()).toBe(NOW.getTime());
  });

  it('Again на новой карточке ставит due ровно на минуту позже now', async () => {
    const srs = await makeSrs();
    const outcome = srs.review({ cardId: 42, state: srs.newCardState(NOW), grade: 1, now: NOW });

    expect(outcome.state.state).toBe(1);
    expect(outcome.state.due.getTime()).toBe(NOW.getTime() + MINUTE);
  });

  it('для новой карточки порядок due: Again < Hard < Good < Easy', async () => {
    const srs = await makeSrs();
    const fresh = srs.newCardState(NOW);

    const again = srs.review({ cardId: 1, state: fresh, grade: 1, now: NOW }).state.due.getTime();
    const hard = srs.review({ cardId: 1, state: fresh, grade: 2, now: NOW }).state.due.getTime();
    const good = srs.review({ cardId: 1, state: fresh, grade: 3, now: NOW }).state.due.getTime();
    const easy = srs.review({ cardId: 1, state: fresh, grade: 4, now: NOW }).state.due.getTime();

    expect(again).toBeLessThan(hard);
    expect(hard).toBeLessThan(good);
    expect(good).toBeLessThan(easy);
  });

  it('детерминирован: одинаковые аргументы дают одинаковый результат', async () => {
    const srs = await makeSrs();
    const fresh = srs.newCardState(NOW);

    const a = srs.review({ cardId: 7, state: fresh, grade: 4, now: NOW });
    const b = srs.review({ cardId: 7, state: fresh, grade: 4, now: NOW });

    expect(a).toEqual(b);
  });

  it('не изменяет переданное состояние', async () => {
    const srs = await makeSrs();
    const fresh = srs.newCardState(NOW);
    const before = clone(fresh);

    srs.review({ cardId: 7, state: fresh, grade: 1, now: NOW });

    expect(fresh).toEqual(before);
  });

  it('цепочка: Good, затем review в момент due даёт reps 2 и state 2', async () => {
    const srs = await makeSrs();
    const first = srs.review({ cardId: 7, state: srs.newCardState(NOW), grade: 3, now: NOW });
    expect(first.state.reps).toBe(1);

    const second = srs.review({
      cardId: 7,
      state: first.state,
      grade: 3,
      now: first.state.due,
    });

    expect(second.state.reps).toBe(2);
    expect(second.state.state).toBe(2);
  });

  it('Again на карточке в Review даёт state 3 и lapses 1', async () => {
    const srs = await makeSrs();
    const first = srs.review({ cardId: 7, state: srs.newCardState(NOW), grade: 3, now: NOW });
    expect(first.state.state).toBe(2);

    const again = srs.review({ cardId: 7, state: first.state, grade: 1, now: first.state.due });

    expect(again.state.state).toBe(3);
    expect(again.state.lapses).toBe(1);
  });

  it('grade вне 1..4 или нецелый бросает RangeError', async () => {
    const srs = await makeSrs();
    const fresh = srs.newCardState(NOW);

    expect(() => srs.review({ cardId: 7, state: fresh, grade: 0 as Grade, now: NOW })).toThrow(
      RangeError,
    );
    expect(() => srs.review({ cardId: 7, state: fresh, grade: 5 as Grade, now: NOW })).toThrow(
      RangeError,
    );
    expect(() => srs.review({ cardId: 7, state: fresh, grade: 2.5 as Grade, now: NOW })).toThrow(
      RangeError,
    );
  });

  it('ReviewOutcome содержит переданную оценку и reviewedAt = now', async () => {
    const srs = await makeSrs();
    const fresh = srs.newCardState(NOW);

    for (const grade of [1, 2, 3, 4] as const) {
      const outcome = srs.review({ cardId: 7, state: fresh, grade, now: NOW });
      expect(outcome.rating).toBe(grade);
      expect(outcome.reviewedAt.getTime()).toBe(NOW.getTime());
    }
  });

  it('два подряд Good: stabilityFast второго отличается от первого и от входного', async () => {
    const srs = await makeSrs();
    const fresh = srs.newCardState(NOW);
    const inputStabilityFast = fresh.stabilityFast;

    const first = srs.review({ cardId: 7, state: fresh, grade: 3, now: NOW });
    const second = srs.review({
      cardId: 7,
      state: first.state,
      grade: 3,
      now: first.state.due,
    });

    expect(second.state.stabilityFast).not.toBe(first.state.stabilityFast);
    expect(second.state.stabilityFast).not.toBe(inputStabilityFast);
  });

  it('state 7 бросает RangeError', async () => {
    const srs = await makeSrs();
    const broken: CardState = { ...srs.newCardState(NOW), state: 7 };

    expect(() => srs.review({ cardId: 7, state: broken, grade: 3, now: NOW })).toThrow(RangeError);
  });
});
