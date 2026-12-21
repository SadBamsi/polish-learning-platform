import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUDIO_DIR,
  DEFAULT_DATABASE_URL,
  DEFAULT_PORT,
  loadAudioDir,
  loadConfig,
} from './config.js';

describe('loadConfig', () => {
  it('подставляет значения по умолчанию для пустого окружения', () => {
    expect(loadConfig({})).toEqual({
      port: DEFAULT_PORT,
      databaseUrl: DEFAULT_DATABASE_URL,
    });
    expect(loadConfig({})).toEqual({ port: 3000, databaseUrl: './data/app.sqlite' });
  });

  it('читает PORT и DATABASE_URL из окружения', () => {
    const config = loadConfig({
      PORT: '4123',
      DATABASE_URL: 'postgres://user:pass@localhost:5432/app',
    });

    expect(config).toEqual({
      port: 4123,
      databaseUrl: 'postgres://user:pass@localhost:5432/app',
    });
    expect(config.port).toBe(4123);
    expect(config.databaseUrl).toBe('postgres://user:pass@localhost:5432/app');
  });

  it('игнорирует неизвестные переменные', () => {
    expect(loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'debug' })).toEqual({
      port: 3000,
      databaseUrl: './data/app.sqlite',
    });
  });

  it('бросает понятную ошибку при невалидном PORT', () => {
    expect(() => loadConfig({ PORT: 'not-a-number' })).toThrow(Error);
    expect(() => loadConfig({ PORT: 'not-a-number' })).toThrowError(/PORT/);
  });

  it('бросает понятную ошибку при недопустимом диапазоне PORT', () => {
    expect(() => loadConfig({ PORT: '0' })).toThrowError(/PORT/);
    expect(() => loadConfig({ PORT: '70000' })).toThrowError(/PORT/);
    expect(() => loadConfig({ PORT: '3000.5' })).toThrowError(/PORT/);
  });

  it('бросает понятную ошибку при пустом DATABASE_URL', () => {
    expect(() => loadConfig({ DATABASE_URL: '' })).toThrowError(/DATABASE_URL/);
  });

  it('перечисляет все проблемы в одном сообщении', () => {
    let message = '';
    let threw = false;

    try {
      loadConfig({ PORT: 'abc', DATABASE_URL: '' });
    } catch (error) {
      threw = true;
      expect(error).toBeInstanceOf(Error);
      message = error instanceof Error ? error.message : String(error);
    }

    expect(threw).toBe(true);
    expect(message).toContain('PORT');
    expect(message).toContain('DATABASE_URL');
  });
});

describe('loadAudioDir', () => {
  it('использует значение по умолчанию, если AUDIO_DIR не задана', () => {
    expect(DEFAULT_AUDIO_DIR).toBe('./data/audio');
    expect(loadAudioDir({})).toBe(DEFAULT_AUDIO_DIR);
  });

  it('читает AUDIO_DIR из окружения', () => {
    expect(loadAudioDir({ AUDIO_DIR: '/tmp/a' })).toBe('/tmp/a');
  });

  it('бросает ошибку с AUDIO_DIR для пустой или пробельной строки', () => {
    expect(() => loadAudioDir({ AUDIO_DIR: '' })).toThrowError(/AUDIO_DIR/);
    expect(() => loadAudioDir({ AUDIO_DIR: '   ' })).toThrowError(/AUDIO_DIR/);
  });
});
