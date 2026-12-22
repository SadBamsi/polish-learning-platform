import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { createApiClient } from './api.js';
import { createBrowserAudioPlayer } from './audio.js';
import './styles.css';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Не найден #root');
}

createRoot(container).render(
  <StrictMode>
    <App api={createApiClient()} player={createBrowserAudioPlayer()} />
  </StrictMode>,
);
