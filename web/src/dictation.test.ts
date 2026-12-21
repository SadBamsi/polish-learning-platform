import { describe, expect, it } from 'vitest';
import { dictationRating, matchesDictation, type DictationResult } from './dictation.js';

const cases: Array<[string, string, DictationResult]> = [
  ['Dzień dobry', 'Dzień dobry', 'correct'],
  ['dzień dobry', 'Dzień dobry', 'correct'],
  ['  Dzień   dobry  ', 'Dzień dobry', 'correct'],
  ['Dzień dobry!', 'Dzień dobry', 'correct'],
  ['Dzień, dobry.', 'Dzień dobry', 'correct'],
  ['ŁÓŻKO', 'łóżko', 'correct'],
  ['Cześć!', 'Cześć', 'correct'],
  ['Dzien dobry', 'Dzień dobry', 'almost'],
  ['Dziekuje', 'Dziękuję', 'almost'],
  ['Dzieki', 'Dzięki', 'almost'],
  ['Prosze', 'Proszę', 'almost'],
  ['lozko', 'łóżko', 'almost'],
  ['Czesc', 'Cześć', 'almost'],
  ['Dobry wieczor', 'Dobry wieczór', 'almost'],
  ['Jak sie masz?', 'Jak się masz?', 'almost'],
  ['sa', 'są', 'almost'],
  ['Do widzenia', 'Dzień dobry', 'wrong'],
  ['Dzien dobri', 'Dzień dobry', 'wrong'],
  ['', 'Tak', 'wrong'],
  ['   ', 'Tak', 'wrong'],
  ['!!!', '...', 'wrong'],
];

describe('matchesDictation', () => {
  it.each(cases)('input=%j expected=%j -> %s', (input, expected, result) => {
    expect(matchesDictation(input, expected)).toBe(result);
  });

  it('empty input is always wrong', () => {
    expect(matchesDictation('', '')).toBe('wrong');
    expect(matchesDictation('   ', '   ')).toBe('wrong');
  });

  it('treats different unicode forms as equal', () => {
    expect(matchesDictation('e\u0301', 'é')).toBe('correct');
  });
});

describe('dictationRating', () => {
  it('maps results to ratings', () => {
    expect(dictationRating('correct')).toBe(3);
    expect(dictationRating('almost')).toBe(2);
    expect(dictationRating('wrong')).toBe(1);
  });
});
