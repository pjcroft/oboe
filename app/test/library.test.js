import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openSession } from '../src/session.js';
import { listMeetings, loadMeeting, saveEnv, copyMeetings, deleteMeeting } from '../src/library.js';

test('lists meetings newest first, skips empty ones, loads one', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  const a = await openSession(dir, '2026-12-21T10-00-00-000Z');
  const b = await openSession(dir, '2026-12-22T10-00-00-000Z');
  await openSession(dir, '2026-12-23T10-00-00-000Z'); // empty
  await fs.writeFile(path.join(a.dir, 'title.txt'), 'Old');
  await fs.writeFile(path.join(b.dir, 'typed.md'), 'hi');
  const list = await listMeetings(dir);
  assert.deepEqual(list.map((m) => m.title), ['', 'Old']);
  assert.ok(!Number.isNaN(Date.parse(list[0].date)));
  assert.equal((await loadMeeting(dir, b.id)).data.typed, 'hi');
  await assert.rejects(loadMeeting(dir, '../..'), /bad meeting id/);
});

test('saveEnv replaces one key, keeps the rest, rejects injection', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'mg-')), '.env');
  await fs.writeFile(file, 'OPENROUTER_API_KEY=k\nMG_NOTES_MODEL=old\n');
  await saveEnv(file, { MG_NOTES_MODEL: 'a/b' });
  assert.equal(await fs.readFile(file, 'utf8'), 'OPENROUTER_API_KEY=k\nMG_NOTES_MODEL=a/b\n');
  await assert.rejects(saveEnv(file, { MG_NOTES_MODEL: 'x\nEVIL=1' }), /line break/);
});

test('copyMeetings keeps originals, overwrites nothing, ignores other folders', async () => {
  const from = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-')), to = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  const ids = ['2026-12-21T10-00-00-000Z', '2026-12-22T10-00-00-000Z'];
  for (const id of [...ids, 'Photos']) await fs.writeFile(path.join((await openSession(from, id)).dir, 'typed.md'), 'old ' + id);
  await fs.writeFile(path.join((await openSession(to, ids[0])).dir, 'typed.md'), 'keep');
  assert.equal(await copyMeetings(from, to), 1);
  assert.equal(await fs.readFile(path.join(to, ids[0], 'typed.md'), 'utf8'), 'keep');
  assert.equal(await fs.readFile(path.join(to, ids[1], 'typed.md'), 'utf8'), 'old ' + ids[1]);
  assert.equal((await listMeetings(from)).length, 2);
  assert.deepEqual((await fs.readdir(to)).sort(), ids);
});

test('saved folder paths survive reloading .env', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'mg-')), '.env');
  const dir = "/Volumes/Work #1/Paul's notes";
  await saveEnv(file, { MG_TEST_DIR: dir });
  process.loadEnvFile(file);
  assert.equal(process.env.MG_TEST_DIR, dir);
});

test('deleteMeeting trashes only the named meeting and refuses other paths', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  const id = '2026-12-21T10-00-00-000Z';
  await openSession(root, id);
  const trashed = [];
  const trash = async (d) => trashed.push(d);
  for (const bad of ['', '..', '../' + id, 'Photos']) await assert.rejects(deleteMeeting(root, bad, trash), /bad meeting id/);
  await assert.rejects(deleteMeeting(root, '2026-12-22T10-00-00-000Z', trash), /ENOENT/);
  await deleteMeeting(root, id, trash);
  assert.deepEqual(trashed, [path.join(root, id)]);
});
