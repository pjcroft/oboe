import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { parseWhisperJson } from './merge.js';

const run = promisify(execFile);

export async function ensureModel(dataDir = config.dataDir) {
  const dest = path.join(dataDir, 'models', config.modelName);
  try { await fs.access(dest); return dest; } catch {}
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(config.modelSeed, dest + '.part');
  await fs.rename(dest + '.part', dest); // atomic: a crash never leaves a truncated model
  return dest;
}

export async function ensureVad(dataDir = config.dataDir) {
  const dest = path.join(dataDir, 'models', config.vadName);
  try { await fs.access(dest); return dest; } catch {}
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const res = await fetch(config.vadUrl);
  if (!res.ok) throw new Error(`VAD model download failed: ${res.status}`);
  await fs.writeFile(dest + '.part', Buffer.from(await res.arrayBuffer()));
  await fs.rename(dest + '.part', dest);
  return dest;
}

async function localWhisper(wav, outBase, modelPath, vadPath) {
  await run(config.whisperBin, ['-m', modelPath, '-f', wav, '-l', config.language, '-oj', '-of', outBase, '--vad', '-vm', vadPath]);
  return JSON.parse(await fs.readFile(outBase + '.json', 'utf8'));
}

// Fallback: Speaches verbose_json -> same shape parseWhisperJson expects.
async function speachesWhisper(wav) {
  const form = new FormData();
  form.append('file', new Blob([await fs.readFile(wav)]), 'chunk.wav');
  form.append('model', config.speaches.model);
  form.append('language', config.language);
  form.append('response_format', 'verbose_json');
  const res = await fetch(`${config.speaches.url}/audio/transcriptions`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`speaches ${res.status}`);
  const j = await res.json();
  return { transcription: (j.segments ?? []).map((s) => ({ offsets: { from: s.start * 1000, to: s.end * 1000 }, text: s.text })) };
}

// Any container ffmpeg reads -> 16 kHz mono wav (what whisper.cpp wants).
export async function toWav(input, wav) {
  await run(config.ffmpegBin, ['-y', '-i', input, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav]);
}

export async function transcribeChunk({ file, startMs, speaker, modelPath, vadPath }) {
  const wav = file.replace(/\.[^.]+$/, '') + '.wav';
  const outBase = wav.replace(/\.wav$/, '');
  await toWav(file, wav);
  let json;
  try { json = await localWhisper(wav, outBase, modelPath, vadPath); }
  catch (e) { console.warn('local whisper failed, using speaches:', e.message); json = await speachesWhisper(wav); }
  // shortcut: the .webm is kept and the wav/json dropped; revisit if audio retention needs a setting.
  await Promise.all([fs.rm(wav, { force: true }), fs.rm(outBase + '.json', { force: true })]);
  return parseWhisperJson(json, { offsetMs: startMs, speaker });
}
