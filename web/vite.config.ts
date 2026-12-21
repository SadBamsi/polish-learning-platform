import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Во время разработки API и аудио отдаёт сервер (по умолчанию порт 3000, адрес меняется через API_URL).
const apiUrl = process.env.API_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': apiUrl,
      '/audio': apiUrl,
    },
  },
});
