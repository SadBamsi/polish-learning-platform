import path from 'node:path';

/** Файлы, которые модель менять не может. Пути указаны относительно корня репозитория. */
export const PROTECTED_PATTERNS: readonly string[] = [
  '**/eslint.config.*',
  '**/tsconfig*.json',
  '**/.prettierrc*',
  '**/vitest.config.*',
  '**/package.json',
  '**/drizzle.config.*',
  'server/drizzle/**',
  'package-lock.json',
  '.gitignore',
  '.env',
  '.env.*',
  '.git/**',
  '.harness/**',
  'tools/harness/**',
  'docs/architecture.md',
  'web/index.html',
  '**/vite.config.*',
];

export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i] as string;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`);
}

const compiled = PROTECTED_PATTERNS.map(globToRegExp);

export function normalizeRelative(p: string): string {
  return path.posix.normalize(p.replace(/\\/g, '/'));
}

export function isProtected(relPath: string): boolean {
  const p = normalizeRelative(relPath);
  return compiled.some((re) => re.test(p));
}

/** Возвращает причину отказа или null, если путь допустим для записи модели. */
export function checkWritablePath(relPath: string): string | null {
  const p = normalizeRelative(relPath);
  if (p === '' || p === '.') return 'пустой путь';
  if (path.posix.isAbsolute(p) || /^[a-zA-Z]:/.test(p))
    return `абсолютный путь запрещён: ${relPath}`;
  if (p === '..' || p.startsWith('../')) return `путь выходит за пределы репозитория: ${relPath}`;
  if (isProtected(p)) return `защищённый файл: ${relPath}`;
  return null;
}
