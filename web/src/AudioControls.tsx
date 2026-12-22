import { useState } from 'react';
import type { ReactElement } from 'react';
import type { PhraseDto } from '@plp/shared';
import { audioUrl } from './audio.js';
import type { AudioPlayer } from './audio.js';

export interface AudioControlsProps {
  phrase: PhraseDto;
  player: AudioPlayer;
}

export function AudioControls(props: AudioControlsProps): ReactElement {
  const { phrase, player } = props;
  const [audioError, setAudioError] = useState(false);

  const hasAudio: boolean = phrase.audioPath !== null;
  const hasSlow: boolean = phrase.audioSlowPath !== null;
  const noAudio: boolean = !hasAudio && !hasSlow;

  const play = async (path: string): Promise<void> => {
    try {
      await player.play(audioUrl(path));
      setAudioError(false);
    } catch {
      setAudioError(true);
    }
  };

  return (
    <div className="audio-controls">
      <button
        type="button"
        className="btn btn-audio"
        disabled={!hasAudio}
        onClick={() => {
          void play(phrase.audioPath ?? '');
        }}
      >
        Слушать
      </button>
      <button
        type="button"
        className="btn btn-audio btn-slow"
        disabled={noAudio}
        onClick={() => {
          void play(phrase.audioSlowPath ?? phrase.audioPath ?? '');
        }}
      >
        Медленнее
      </button>
      {noAudio ? <p className="warning">Аудио пока недоступно</p> : null}
      {audioError ? <p className="warning">Не удалось воспроизвести звук</p> : null}
    </div>
  );
}
