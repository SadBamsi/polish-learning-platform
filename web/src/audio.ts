export interface AudioPlayer {
  play(url: string): Promise<void>;
  stop(): void;
}

export interface AudioLike {
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
}

const AUDIO_PREFIX = '/audio/';

export function audioUrl(path: string): string {
  const trimmed = path.replace(/^\/+/, '');
  const segments = trimmed.split('/').map((segment) => encodeURIComponent(segment));
  return AUDIO_PREFIX + segments.join('/');
}

export function createBrowserAudioPlayer(
  factory: (url: string) => AudioLike = (url: string) => new Audio(url),
): AudioPlayer {
  let current: AudioLike | null = null;

  const halt = (audio: AudioLike): void => {
    audio.pause();
    audio.currentTime = 0;
  };

  return {
    async play(url: string): Promise<void> {
      const previous = current;
      current = null;
      if (previous !== null) {
        halt(previous);
      }
      const audio = factory(url);
      current = audio;
      await audio.play();
    },
    stop(): void {
      const previous = current;
      current = null;
      if (previous !== null) {
        halt(previous);
      }
    },
  };
}
