import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openSession } from '../src/session.js';
import { parseTasks, saveExtracted, editTask, listTasks } from '../src/tasks.js';
import { gather } from '../src/recall.js';

test('parses model output defensively', () => {
  const out = parseTasks('```json\n[{"text":" Book crew ","owner":"mine","due":"Friday"},{"text":""},{"text":"Send list","owner":"x","due":"2026-12-25"}]\n```');
  assert.deepEqual(out.map((t) => [t.text, t.owner, t.due]), [['Book crew', 'mine', ''], ['Send list', 'theirs', '2026-12-25']]);
  assert.throws(() => parseTasks('sorry, none'));
});

test('redoing notes keeps ticked, edited and removed items as the user left them', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  const s = await openSession(dir, '2026-01-01T00-00-00-000Z');
  await fs.writeFile(path.join(s.dir, 'typed.md'), 'x');
  const fresh = () => parseTasks(JSON.stringify(['Done one', 'Edit me', 'Remove me', 'Untouched'].map((text) => ({ text, owner: 'mine' }))));
  await saveExtracted(dir, s.id, fresh());
  const [a, b, c] = await listTasks(dir);
  await Promise.all([editTask(dir, s.id, a.id, { done: true }), editTask(dir, s.id, b.id, { text: 'Edited' }), editTask(dir, s.id, c.id, { removed: true })]);
  await saveExtracted(dir, s.id, fresh());
  const after = await listTasks(dir);
  assert.deepEqual(after.map((t) => [t.text, t.done]), [['Done one', true], ['Edited', false], ['Untouched', false]]);
  await assert.rejects(editTask(dir, '../..', 'x', {}), /bad meeting id/);
});

test('gather filters by customer and reports what did not fit', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mg-'));
  for (const [id, customer] of [['2026-01-01', 'Acme'], ['2026-01-02', 'Acme'], ['2026-01-03', 'Other']]) {
    const s = await openSession(dir, id + 'T00-00-00-000Z');
    await fs.writeFile(path.join(s.dir, 'customer.txt'), customer);
    await fs.writeFile(path.join(s.dir, 'notes.md'), 'n'.repeat(100));
  }
  assert.equal((await gather(dir, 'Acme')).meetings.length, 2);
  assert.equal((await gather(dir, '')).meetings.length, 3);
  const small = await gather(dir, 'Acme', 200);
  assert.deepEqual([small.meetings.length, small.omitted], [1, 1]);
});
