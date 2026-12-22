// Past meetings and settings, all plain files.
import fs from 'node:fs/promises';
import path from 'node:path';
import { openSession, reload, MEETING_ID } from './session.js';

const read = (file) => fs.readFile(file, 'utf8').catch((e) => { if (e.code === 'ENOENT') return ''; throw e; });

export function assertId(id) {
  if (!MEETING_ID.test(id)) throw new Error('bad meeting id'); // ids become paths
  return id;
}

// id is the ISO start time with ':' and '.' swapped for '-'.
const dateOf = (id) => id.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/, 'T$1:$2:$3.$4Z');

export async function listMeetings(root) {
  const ids = await fs.readdir(root).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
  const found = [];
  for (const id of ids.filter((i) => MEETING_ID.test(i)).sort().reverse()) {
    const names = await fs.readdir(path.join(root, id)).catch(() => []);
    if (!names.length) continue;
    const [title, customer] = await Promise.all(['title.txt', 'customer.txt'].map((f) => read(path.join(root, id, f))));
    found.push({ id, date: dateOf(id), title: title.trim(), customer: customer.trim() });
  }
  return found;
}

export async function loadMeeting(root, id) {
  const session = await openSession(root, assertId(id));
  const [title, typed, notes, customer] = await Promise.all(['title.txt', 'typed.md', 'notes.md', 'customer.txt'].map((f) => read(path.join(session.dir, f))));
  return { session, data: { id, date: dateOf(id), title: title.trim(), customer: customer.trim(), typed, notes, segments: await reload(session) } };
}

// Trash, never erase: `trash` is Electron's shell.trashItem, so a deleted meeting can be put back.
export async function deleteMeeting(root, id, trash) {
  const dir = path.join(root, assertId(id));
  await fs.access(dir);
  await trash(dir);
}

// Copy, never move: the originals stay where they were, and nothing at the destination is overwritten.
export async function copyMeetings(from, to) {
  if (path.resolve(from) === path.resolve(to)) return 0;
  await fs.mkdir(to, { recursive: true });
  let copied = 0;
  for (const { id } of await listMeetings(from)) {
    const dest = path.join(to, id);
    if (await fs.access(dest).then(() => true, () => false)) continue;
    await fs.cp(path.join(from, id), dest + '.part', { recursive: true });
    await fs.rename(dest + '.part', dest); // a half-finished copy never looks like a meeting
    copied++;
  }
  return copied;
}

// Update KEY=value lines in .env, keeping everything else.
export async function saveEnv(file, values) {
  const lines = (await read(file)).split('\n').filter(Boolean);
  for (const [key, value] of Object.entries(values)) {
    if (/[\r\n]/.test(value)) throw new Error(`${key} cannot contain a line break`);
    const i = lines.findIndex((l) => l.startsWith(key + '='));
    // Unquoted '#' starts a comment in .env, so quote values that need it.
    const q = /[#"'`]|^\s|\s$/.test(value) ? ['"', "'", '`'].find((c) => !value.includes(c)) : '';
    if (q === undefined) throw new Error(`${key} has too many kinds of quotes`);
    lines[i < 0 ? lines.length : i] = `${key}=${q}${value}${q}`;
  }
  await fs.writeFile(file + '.part', lines.join('\n') + '\n', { mode: 0o600 });
  await fs.rename(file + '.part', file);
}
