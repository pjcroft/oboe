// A meeting session on disk: chunks land as files, each is transcribed and appended to segments.jsonl.
// A crash loses at most the chunk in flight; reload() rebuilds the transcript from disk.
import fs from 'node:fs/promises';
import path from 'node:path';
import { transcribeChunk } from './transcribe.js';
import { mergeTracks, formatTranscript } from './merge.js';

// Only folders named like this are meetings: the recordings folder may hold other things.
export const MEETING_ID = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/;

export async function openSession(root, id = new Date().toISOString().replace(/[:.]/g, '-')) {
  const dir = path.join(root, id);
  await fs.mkdir(dir, { recursive: true });
  return { id, dir, log: path.join(dir, 'segments.jsonl') };
}

// The file name carries everything needed to transcribe it later: track, index, start offset.
export async function saveChunk(session, { track, index, startMs, bytes }) {
  const file = path.join(session.dir, `${track}-${String(index).padStart(5, '0')}-${startMs}.webm`);
  await fs.writeFile(file, Buffer.from(bytes));
  return file;
}

// One whisper at a time: two large-v3 processes per 30 s would fight for memory.
let queue = Promise.resolve();

export function processChunk(session, { file, modelPath, vadPath }, transcribe = transcribeChunk) {
  const job = queue.then(async () => {
    const [track, , start] = path.basename(file, '.webm').split('-');
    const speaker = track === 'mic' ? 'Me' : 'Them';
    const segs = await transcribe({ file, startMs: Number(start), speaker, modelPath, vadPath });
    if (segs.length) await fs.appendFile(session.log, segs.map((s) => JSON.stringify(s)).join('\n') + '\n');
    await fs.rm(file, { force: true }); // only after the text is on disk; a failure above keeps the audio for retry
    return segs;
  });
  queue = job.catch(() => {});
  return job;
}

// Transcribe chunks left behind by a crash, a quit, or an earlier failure.
export async function recover(root, models, transcribe) {
  const ids = await fs.readdir(root).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
  for (const id of ids) {
    if (!MEETING_ID.test(id)) continue;
    const session = await openSession(root, id);
    const names = new Set(await fs.readdir(session.dir));
    let n = 0;
    for (const name of names) {
      if (!name.endsWith('.webm') || names.has(name + '.done')) continue; // .done: audio kept by earlier versions
      const file = path.join(session.dir, name);
      try { await processChunk(session, { file, ...models }, transcribe); n++; }
      catch (e) { console.error('recovery failed, audio kept:', file, e.message); }
    }
    if (n) await writeTranscript(session);
  }
}

export async function writeTranscript(session) {
  const segments = await reload(session);
  await fs.writeFile(path.join(session.dir, 'transcript.md'), formatTranscript(segments) + '\n');
  return segments;
}

export async function reload(session) {
  try {
    const lines = (await fs.readFile(session.log, 'utf8')).split('\n').filter(Boolean);
    return mergeTracks(lines.flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } })); // skip a half-written last line
  } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
}
