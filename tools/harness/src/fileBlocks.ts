export interface FileBlock {
  path: string;
  content: string;
}

const BLOCK_RE = /<file path="([^"]+)">\r?\n?([\s\S]*?)\r?\n?<\/file>/g;

/** Разбирает ответ модели вида <file path="...">...</file>. */
export function parseFileBlocks(text: string): FileBlock[] {
  const blocks: FileBlock[] = [];
  for (const m of text.matchAll(BLOCK_RE)) {
    blocks.push({ path: (m[1] as string).trim(), content: `${m[2] as string}\n` });
  }
  return blocks;
}
