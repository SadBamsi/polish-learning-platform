/**
 * Запускает сервер и клиент одной командой: `npm run dev` (или `npm run dev:phone`
 * с доступом по сети для телефона). Вывод подписан, `Ctrl+C` останавливает оба процесса,
 * если один из них упал, второй тоже останавливается.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const webExtraArgs = process.argv.slice(2);
const exposeToNetwork = webExtraArgs.includes('--host');

interface Job {
  name: string;
  args: string[];
}

const jobs: Job[] = [
  { name: 'server', args: ['run', 'dev', '-w', '@plp/server'] },
  {
    name: 'web',
    args: [
      'run',
      'dev',
      '-w',
      '@plp/web',
      ...(webExtraArgs.length > 0 ? ['--', ...webExtraArgs] : []),
    ],
  },
];

const children: ChildProcess[] = [];
let stopping = false;
let exitCode = 0;

function prefixLines(name: string, chunk: Buffer, write: (text: string) => void): void {
  for (const line of chunk.toString('utf8').split('\n')) {
    if (line.length > 0) write(`[${name}] ${line}\n`);
  }
}

function stopAll(): void {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill('SIGTERM');
  }
}

function lanAddress(): string | undefined {
  for (const list of Object.values(networkInterfaces())) {
    for (const item of list ?? []) {
      if (item.family === 'IPv4' && !item.internal) return item.address;
    }
  }
  return undefined;
}

for (const job of jobs) {
  const child = spawn('npm', job.args, { stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  child.stdout.on('data', (chunk: Buffer) => {
    prefixLines(job.name, chunk, (text) => process.stdout.write(text));
  });
  child.stderr.on('data', (chunk: Buffer) => {
    prefixLines(job.name, chunk, (text) => process.stderr.write(text));
  });
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`[${job.name}] завершился (код ${String(code)}, сигнал ${String(signal)})`);
      exitCode = code ?? 1;
    }
    stopAll();
    if (children.every((c) => c.exitCode !== null || c.signalCode !== null)) {
      process.exit(exitCode);
    }
  });
}

process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);

console.log('Сервер: http://localhost:3000, клиент: http://localhost:5173');
if (exposeToNetwork) {
  const address = lanAddress();
  console.log(
    address === undefined
      ? 'С телефона: адрес в сети определить не удалось'
      : `С телефона (та же Wi-Fi): http://${address}:5173`,
  );
}
