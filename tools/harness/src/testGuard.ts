/** Эвристическая проверка: тесты не удаляются, не пропускаются и не ослабляются. */

export function isTestFile(relPath: string): boolean {
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(relPath);
}

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

const TEST_CALLS = /\b(?:it|test)(?:\.each\([^)]*\))?\s*\(/g;
const EXPECTS = /\bexpect(?:\.\w+)?\s*\(/g;
const DISABLERS =
  /\b(?:it|test|describe)\.(?:skip|todo|only|fails)\b|\b(?:xit|xtest|xdescribe)\s*\(/g;

export function checkTestChange(relPath: string, before: string | null, after: string): string[] {
  const problems: string[] = [];
  const disabledBefore = before === null ? 0 : count(before, DISABLERS);
  if (count(after, DISABLERS) > disabledBefore) {
    problems.push(`${relPath}: добавлены skip/todo/only`);
  }
  if (before !== null) {
    if (count(after, TEST_CALLS) < count(before, TEST_CALLS)) {
      problems.push(`${relPath}: уменьшилось число тестов (it/test)`);
    }
    if (count(after, EXPECTS) < count(before, EXPECTS)) {
      problems.push(`${relPath}: уменьшилось число проверок (expect)`);
    }
  }
  return problems;
}
