import { describe, expect, it } from 'vitest';
import { parseFileBlocks } from './fileBlocks.js';

describe('parseFileBlocks', () => {
  it('разбирает несколько блоков', () => {
    const text =
      'Вот код\n<file path="a.ts">\nconst a = 1;\n</file>\n<file path="b/c.ts">\nx\n</file>';
    expect(parseFileBlocks(text)).toEqual([
      { path: 'a.ts', content: 'const a = 1;\n' },
      { path: 'b/c.ts', content: 'x\n' },
    ]);
  });
  it('сохраняет тройные кавычки внутри содержимого', () => {
    const text = '<file path="d.md">\n```ts\ncode\n```\n</file>';
    expect(parseFileBlocks(text)[0]?.content).toBe('```ts\ncode\n```\n');
  });
  it('возвращает пустой список без блоков', () => {
    expect(parseFileBlocks('просто текст')).toEqual([]);
  });
});
