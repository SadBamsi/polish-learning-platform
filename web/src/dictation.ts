import type { Rating } from '@plp/shared';

export type DictationResult = 'correct' | 'almost' | 'wrong';

const PUNCTUATION_RE = /\p{P}/gu;
const WHITESPACE_RE = /\s+/g;
const COMBINING_MARKS_RE = /\p{M}/gu;

function normalize(input: string): string {
  return input
    .normalize('NFC')
    .toLocaleLowerCase('pl')
    .replace(PUNCTUATION_RE, '')
    .replace(WHITESPACE_RE, ' ')
    .trim();
}

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(COMBINING_MARKS_RE, '').replace(/ł/g, 'l');
}

export function matchesDictation(input: string, expected: string): DictationResult {
  const normalizedInput = normalize(input);
  const normalizedExpected = normalize(expected);

  if (normalizedInput.length === 0) {
    return 'wrong';
  }

  if (normalizedInput === normalizedExpected) {
    return 'correct';
  }

  if (stripDiacritics(normalizedInput) === stripDiacritics(normalizedExpected)) {
    return 'almost';
  }

  return 'wrong';
}

export function dictationRating(result: DictationResult): Rating {
  switch (result) {
    case 'correct':
      return 3;
    case 'almost':
      return 2;
    case 'wrong':
      return 1;
  }
}
