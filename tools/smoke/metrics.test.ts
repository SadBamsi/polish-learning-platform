import { describe, expect, it } from 'vitest';
import {
  findLoadedModel,
  formatPromptReport,
  formatReport,
  makeLongPrompt,
  tokensPerSecond,
  vramShare,
} from './metrics.js';

describe('tokensPerSecond', () => {
  it('считает токены в секунду из наносекунд', () => {
    expect(tokensPerSecond(100, 2e9)).toBe(50);
  });
  it('возвращает null без данных', () => {
    expect(tokensPerSecond(undefined, 1e9)).toBeNull();
    expect(tokensPerSecond(10, 0)).toBeNull();
  });
});

describe('vramShare', () => {
  it('считает долю', () => {
    expect(vramShare({ size: 40, size_vram: 10 })).toBe(0.25);
  });
  it('учитывает полностью выгруженную на CPU модель (size_vram = 0)', () => {
    expect(vramShare({ size: 40, size_vram: 0 })).toBe(0);
  });
  it('null без размеров', () => {
    expect(vramShare({})).toBeNull();
  });
});

describe('findLoadedModel', () => {
  it('ищет по name и model', () => {
    const models = [{ name: 'a:1' }, { model: 'b:2' }];
    expect(findLoadedModel(models, 'a:1')).toBe(models[0]);
    expect(findLoadedModel(models, 'b:2')).toBe(models[1]);
    expect(findLoadedModel(models, 'c')).toBeUndefined();
  });
});

describe('formatReport', () => {
  it('содержит скорость и долю GPU', () => {
    const text = formatReport({
      model: 'm',
      stats: { eval_count: 100, eval_duration: 4e9 },
      loaded: { size: 20 * 1024 ** 3, size_vram: 10 * 1024 ** 3 },
    });
    expect(text).toContain('25.0 ток/с');
    expect(text).toContain('Доля GPU: 50%');
  });
  it('сообщает, если модель не в /api/ps', () => {
    expect(formatReport({ model: 'm', stats: {}, loaded: undefined })).toContain('/api/ps');
  });
});

describe('long prompt', () => {
  it('промпты с разным nonce различаются с самого начала', () => {
    expect(makeLongPrompt(3, 'a').slice(0, 20)).not.toBe(makeLongPrompt(3, 'b').slice(0, 20));
  });
  it('содержит нужное число строк', () => {
    expect(
      makeLongPrompt(10, 'x')
        .split('\n')
        .filter((l) => l.startsWith('// x-')),
    ).toHaveLength(10);
  });
  it('отчёт показывает скорость и время', () => {
    const text = formatPromptReport({ prompt_eval_count: 2000, prompt_eval_duration: 4e9 });
    expect(text).toContain('500.0 ток/с');
    expect(text).toContain('4.0 с');
  });
});
