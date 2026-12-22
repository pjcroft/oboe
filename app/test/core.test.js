import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseWhisperJson, mergeTracks, toTurns, formatTranscript } from '../src/merge.js';
import { openSession, saveChunk, processChunk, reload, recover } from '../src/session.js';
import { buildPrompt } from '../src/notes.js';

const wj = (items) => ({ transcription: items.map(([f, t, text]) => ({ offsets: { from: f, to: t }, text })) });

test('parse applies chunk offset, speaker, drops blanks', () => {
  const s = parseWhisperJson(wj([[0, 1000, ' hi '], [1000, 1500, '  ']]), { offsetMs: 30000, speaker: 'Me' });
  assert.deepEqual(s, [{ start: 30000, end: 31000, speaker: 'Me', text: 'hi' }]);
});

test('merge interleaves the two tracks by time and builds turns', () => {
  const me = parseWhisperJson(wj([[0, 1000, 'hello'], [4000, 5000, 'yes']]), { speaker: 'Me' });
  const them = parseWhisperJson(wj([[1500, 3500, 'hi there'], [3500, 3900, 'ok']]), { speaker: 'Them' });
  const m = mergeTracks(me, them);
  assert.deepEqual(m.map((s) => s.text), ['hello', 'hi there', 'ok', 'yes']);
  assert.equal(formatTranscript(m), 'Me: hello\nThem: hi there ok\nMe: yes');
  assert.equal(toTurns(m).length, 3);
});

test('session persists chunks and reload survives a restart', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  const s = await openSession(dir, '2026-01-01T00-00-00-000Z');
  const fake = async ({ startMs, speaker }) => parseWhisperJson(wj([[0, 500, 'x']]), { offsetMs: startMs, speaker });
  const f1 = await saveChunk(s, { track: 'system', index: 0, startMs: 30000, bytes: [1] });
  const f2 = await saveChunk(s, { track: 'mic', index: 0, startMs: 0, bytes: [1] });
  await processChunk(s, { file: f1 }, fake);
  await processChunk(s, { file: f2 }, fake);
  const back = await reload(await openSession(dir, '2026-01-01T00-00-00-000Z'));
  assert.deepEqual(back.map((x) => x.speaker), ['Me', 'Them']);
  assert.deepEqual(await reload(await openSession(dir, 'empty')), []);
});

test('recover transcribes only unfinished chunks and tolerates a torn log line', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  const s = await openSession(dir, '2026-01-02T00-00-00-000Z');
  await saveChunk(s, { track: 'mic', index: 0, startMs: 5000, bytes: [1] });
  let calls = 0;
  const fake = async ({ startMs, speaker }) => { calls++; return [{ start: startMs, end: startMs + 1, speaker, text: 'x' }]; };
  await recover(dir, {}, fake);
  await recover(dir, {}, fake);
  assert.equal(calls, 1);
  await fs.appendFile(s.log, '{"start":');
  assert.equal((await reload(s)).length, 1);
  assert.equal(await fs.readFile(path.join(s.dir, 'transcript.md'), 'utf8'), 'Me: x\n');
});

test('audio is deleted once transcribed and kept when transcription fails', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  const s = await openSession(dir, '2026-01-03T00-00-00-000Z');
  const file = await saveChunk(s, { track: 'mic', index: 0, startMs: 0, bytes: [1] });
  await assert.rejects(processChunk(s, { file }, async () => { throw new Error('whisper down'); }));
  await fs.access(file);
  await processChunk(s, { file }, async () => [{ start: 0, end: 1, speaker: 'Me', text: 'x' }]);
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
  assert.equal((await reload(s))[0].text, 'x');
});

test('prompt includes typed notes and labelled transcript', () => {
  const p = buildPrompt({ typedNotes: 'budget', segments: [{ start: 0, end: 1, speaker: 'Me', text: 'hello' }] });
  assert.match(p[1].content, /budget/);
  assert.match(p[1].content, /Me: hello/);
});
