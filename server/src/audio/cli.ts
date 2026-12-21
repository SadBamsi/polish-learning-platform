import { fileURLToPath } from 'node:url';
import { loadAudioDir, loadConfig } from '../config.js';
import { createDb, migrateDb } from '../db/db.js';
import { generateAudio } from './generate.js';
import { createPiperSynthesizer } from './piper.js';

const VOICE = 'gosia';
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

async function run(): Promise<void> {
  const config = loadConfig(process.env);
  const audioDir = loadAudioDir(process.env);
  const pythonBin = process.env.PIPER_PYTHON ?? `${REPO_ROOT}.venv/bin/python`;
  const modelPath = process.env.PIPER_MODEL ?? `${REPO_ROOT}data/voices/pl_PL-gosia-medium.onnx`;
  const force = process.argv.includes('--force');

  const synth = createPiperSynthesizer({ pythonBin, modelPath });
  const handle = createDb(config.databaseUrl);
  try {
    migrateDb(handle.db);
    const report = await generateAudio(handle.db, synth, {
      audioDir,
      voice: VOICE,
      force,
      onProgress: (done, total) => {
        if (done % 10 === 0 || done === total) {
          console.log(`Прогресс: ${done}/${total}`);
        }
      },
    });

    console.log(
      `Аудио: создано ${report.generated}, пропущено ${report.skipped}, ошибок ${report.failed.length}`,
    );
    for (const failure of report.failed) {
      console.error(`  id=${failure.id} «${failure.pl}»: ${failure.reason}`);
    }
    if (report.failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    handle.close();
  }
}

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
