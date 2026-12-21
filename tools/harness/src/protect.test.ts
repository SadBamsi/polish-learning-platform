import { describe, expect, it } from 'vitest';
import { checkWritablePath, isProtected } from './protect.js';

describe('isProtected', () => {
  it.each([
    'eslint.config.js',
    'server/eslint.config.mjs',
    'tsconfig.json',
    'server/tsconfig.build.json',
    '.prettierrc',
    'vitest.config.ts',
    'web/vitest.config.ts',
    'web/vite.config.ts',
    'web/index.html',
    'package.json',
    'server/drizzle.config.ts',
    'server/drizzle/0000_init/migration.sql',
    'server/package.json',
    '.env',
    '.env.example',
    'tools/harness/src/loop.ts',
    '.git/config',
  ])('защищён: %s', (p) => {
    expect(isProtected(p)).toBe(true);
  });

  it.each([
    'server/src/app.ts',
    'shared/schemas.ts',
    'web/src/App.tsx',
    'docs/tasks/T1.md',
    'server/src/tsconfig.ts',
  ])('не защищён: %s', (p) => {
    expect(isProtected(p)).toBe(false);
  });

  it('не обходится через ./ и лишние сегменты', () => {
    expect(isProtected('./server/../package.json')).toBe(true);
  });
});

describe('checkWritablePath', () => {
  it('отклоняет выход из репозитория и абсолютные пути', () => {
    expect(checkWritablePath('../x.ts')).toMatch(/за пределы/);
    expect(checkWritablePath('/etc/passwd')).toMatch(/абсолютный/);
    expect(checkWritablePath('a/../../x.ts')).toMatch(/за пределы/);
  });
  it('разрешает обычный путь', () => {
    expect(checkWritablePath('server/src/app.ts')).toBeNull();
  });
});
