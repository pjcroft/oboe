// Single place for settings. Model is a config value, per Paul: change here or via env.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The app is launched with `open`, which drops shell env vars, so secrets and overrides come from .env.
const codeDir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.MG_DATA_DIR ?? path.join(os.homedir(), 'Library/Application Support/my-granola');
const envPath = codeDir.includes('.app/Contents/Resources') ? path.join(dataDir, '.env') : path.join(codeDir, '.env');
try { process.loadEnvFile(envPath); } catch (e) { if (e.code !== 'ENOENT') throw e; }
export const config = {
  dataDir,
  envPath,
  // Meetings (audio, transcript, notes), one folder each. Changeable in Settings; models stay in dataDir.
  recordingsDir: process.env.MG_RECORDINGS_DIR || path.join(dataDir, 'sessions'),
  whisperBin: process.env.MG_WHISPER_BIN ?? '/opt/homebrew/bin/whisper-cli', // shortcut: bundle whisper.cpp when we ship
  ffmpegBin: process.env.MG_FFMPEG_BIN ?? '/opt/homebrew/bin/ffmpeg', // `open` also drops Homebrew from PATH
  vadName: 'ggml-silero-v5.1.2.bin', // whisper-cli --vad does nothing without this model
  vadUrl: 'https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin',
  modelName: 'ggml-large-v3-turbo-q5_0.bin',
  // One-time copy source; never read the model from Zendo's bundle at runtime (its installer overwrites it).
  modelSeed: '/Applications/Zendo.app/Contents/Resources/app.asar.unpacked/node_modules/room-runtime/server/dist/assets/whisper/ggml-large-v3-turbo-q5_0.bin',
  chunkSeconds: 30,
  language: 'en',
  speaches: { url: 'http://100.126.148.13:8000/v1', model: 'deepdml/faster-whisper-large-v3-turbo-ct2' },
  openrouter: { model: process.env.MG_NOTES_MODEL ?? 'REPLACE_ME', keyEnv: 'OPENROUTER_API_KEY' },
};
