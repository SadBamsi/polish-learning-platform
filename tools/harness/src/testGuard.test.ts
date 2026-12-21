import { describe, expect, it } from 'vitest';
import { checkTestChange, expectedTestPath, isTestFile } from './testGuard.js';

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

describe('expectedTestPath', () => {
  it('требует тест рядом с исходником', () => {
    expect(expectedTestPath('server/src/api/service.ts')).toBe('server/src/api/service.test.ts');
    expect(expectedTestPath('web/src/App.tsx')).toBe('web/src/App.test.tsx');
  });

  it('не требует тесты для тестов, index.ts, .d.ts и файлов вне src', () => {
    expect(expectedTestPath('server/src/a.test.ts')).toBeNull();
    expect(expectedTestPath('server/src/index.ts')).toBeNull();
    expect(expectedTestPath('shared/src/index.ts')).toBeNull();
    expect(expectedTestPath('web/src/main.tsx')).toBeNull();
    expect(expectedTestPath('server/src/content/cli.ts')).toBeNull();
    expect(expectedTestPath('server/src/types.d.ts')).toBeNull();
    expect(expectedTestPath('tools/harness/src/a.ts')).toBeNull();
    expect(expectedTestPath('src/a.ts')).toBeNull();
  });
});
