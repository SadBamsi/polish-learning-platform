import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('./styles.css', import.meta.url)), 'utf8');

function rule(selector: string): string | undefined {
  const needle = `${selector} {`;
  const start = css.indexOf(needle);
  if (start === -1) return undefined;
  return css.slice(start + needle.length, css.indexOf('}', start));
}

describe('option highlight', () => {
  it('does not contain the .btn[data-state]:disabled override', () => {
    expect(css).not.toContain('.btn[data-state]:disabled');
  });

  it('highlights correct options with success variables', () => {
    const body = rule(".btn.option[data-state='correct']");
    expect(body).toBeDefined();
    expect(body).toContain('color: var(--success-fg);');
    expect(body).toContain('background: var(--success-bg);');
    expect(body).toContain('border-color: var(--success-fg);');
  });

  it('highlights wrong options with error variables', () => {
    const body = rule(".btn.option[data-state='wrong']");
    expect(body).toBeDefined();
    expect(body).toContain('color: var(--error-fg);');
    expect(body).toContain('background: var(--error-bg);');
    expect(body).toContain('border-color: var(--error-fg);');
  });

  it('places highlight rules after .btn:disabled', () => {
    const disabled = css.indexOf('.btn:disabled {');
    const correct = css.indexOf(".btn.option[data-state='correct'] {");
    const wrong = css.indexOf(".btn.option[data-state='wrong'] {");
    expect(disabled).toBeGreaterThan(-1);
    expect(correct).toBeGreaterThan(disabled);
    expect(wrong).toBeGreaterThan(disabled);
  });

  it('keeps the generic disabled rule muted', () => {
    const body = rule('.btn:disabled');
    expect(body).toContain('color: var(--muted);');
    expect(body).toContain('background: var(--bg);');
  });
});
