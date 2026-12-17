import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig(process.env);
const app = buildApp(config);

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (error) {
  console.error('Не удалось запустить сервер:', error);
  await app.close();
  process.exitCode = 1;
}
