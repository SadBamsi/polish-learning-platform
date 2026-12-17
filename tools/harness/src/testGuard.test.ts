import { describe, expect, it } from 'vitest';
import { checkTestChange, isTestFile } from './testGuard.js';

const base = `it('a', () => { expect(1).toBe(1); });\nit('b', () => { expect(2).toBe(2); });\n`;

describe('isTestFile', () => {
  it('узнаёт тестовые файлы', () => {
    expect(isTestFile('a.test.ts')).toBe(true);
    expect(isTestFile('a.spec.tsx')).toBe(true);
    expect(isTestFile('a.ts')).toBe(false);
  });
});

describe('checkTestChange', () => {
  it('допускает новый тестовый файл', () => {
    expect(checkTestChange('n.test.ts', null, base)).toEqual([]);
  });
  it('допускает добавление тестов', () => {
    expect(
      checkTestChange('a.test.ts', base, `${base}it('c', () => { expect(3).toBe(3); });\n`),
    ).toEqual([]);
  });
  it('ловит удаление теста', () => {
    const after = `it('a', () => { expect(1).toBe(1); });\n`;
    expect(checkTestChange('a.test.ts', base, after).length).toBeGreaterThan(0);
  });
  it('ловит удаление expect', () => {
    const after = `it('a', () => { expect(1).toBe(1); });\nit('b', () => {});\n`;
    expect(checkTestChange('a.test.ts', base, after).join()).toMatch(/expect/);
  });
  it.each([
    "it.skip('b', () => {});",
    "test.todo('x');",
    "describe.only('d', () => {});",
    "xit('y', () => {});",
  ])('ловит отключение: %s', (line) => {
    expect(checkTestChange('a.test.ts', base, `${base}${line}\n`).join()).toMatch(
      /skip\/todo\/only/,
    );
  });
  it('ловит skip даже в новом файле', () => {
    expect(checkTestChange('n.test.ts', null, `it.skip('a', () => {});`).length).toBeGreaterThan(0);
  });
});
