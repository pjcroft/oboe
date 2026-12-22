import { app, BrowserWindow, ipcMain, session as eSession, desktopCapturer, dialog, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { ensureModel, ensureVad } from './src/transcribe.js';
import { openSession, saveChunk, processChunk, reload, recover, writeTranscript } from './src/session.js';
import { enhanceNotes, complete } from './src/notes.js';
import { taskPrompt, parseTasks, saveExtracted, editTask, listTasks } from './src/tasks.js';
import { gather, askPrompt, briefPrompt } from './src/recall.js';
import { listMeetings, loadMeeting, saveEnv, copyMeetings, deleteMeeting } from './src/library.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let sess, modelPath, vadPath;
let recovery = Promise.resolve();
const pending = new Set(); // in-flight chunk jobs, so Stop can wait for them

// Same trick Granola uses: answer getDisplayMedia with system-audio loopback (found in its index.js).
function enableLoopback() {
  eSession.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0], audio: 'loopback' }));
  });
}

app.whenReady().then(async () => {
  enableLoopback();
  const models = { modelPath: await ensureModel(), vadPath: await ensureVad() };
  ({ modelPath, vadPath } = models);
  const win = new BrowserWindow({ width: 1100, height: 760, minWidth: 600, minHeight: 500, backgroundColor: '#ded6c0', titleBarStyle: 'hiddenInset', webPreferences: { preload: path.join(here, 'preload.cjs') } });
  win.loadFile(path.join(here, 'renderer/index.html'));
  recovery = recover(config.recordingsDir, models).catch((e) => console.error('recovery:', e.message));
}).catch((e) => { dialog.showErrorBox('Oboe could not start', e.message); app.quit(); });

const save = (name, text) => fs.writeFile(path.join(sess.dir, name), text);

ipcMain.handle('start', async () => { sess = await openSession(config.recordingsDir); return sess.id; });
ipcMain.handle('list', () => listMeetings(config.recordingsDir));
ipcMain.handle('open', async (_e, id) => { const m = await loadMeeting(config.recordingsDir, id); sess = m.session; return m.data; });
ipcMain.handle('title', (_e, text) => save('title.txt', text));
ipcMain.handle('customer', (_e, text) => save('customer.txt', text));
ipcMain.handle('tasks', () => listTasks(config.recordingsDir));
ipcMain.handle('editTask', (_e, { meeting, id, patch }) => editTask(config.recordingsDir, meeting, id, patch));

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
const numbered = (meetings) => meetings.map(({ text, ...m }, i) => ({ ...m, n: i + 1 }));
ipcMain.handle('ask', async (_e, { question, customer }) => {
  const { meetings, omitted } = await gather(config.recordingsDir, customer);
  if (!meetings.length) throw new Error('There are no meeting notes to search yet.');
  const answer = await complete(askPrompt(question, meetings, today()));
  return { answer, sources: numbered(meetings), omitted };
});
ipcMain.handle('brief', async (_e, customer) => {
  const { meetings, omitted } = await gather(config.recordingsDir, customer);
  if (!customer || !meetings.length) throw new Error('No notes for this customer yet.');
  const open = (await listTasks(config.recordingsDir)).filter((t) => !t.done && t.meeting.customer === customer);
  const brief = await complete(briefPrompt(customer, meetings, open, today()));
  return { brief, sources: numbered(meetings), omitted };
});
ipcMain.handle('delete', async (e, id) => {
  const { data } = await loadMeeting(config.recordingsDir, id);
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
    type: 'warning', buttons: ['Cancel', 'Move to Trash'], defaultId: 0, cancelId: 0,
    message: `Delete "${data.title || 'Untitled meeting'}"?`, detail: 'Its transcript, notes and any remaining audio move to the Trash.',
  });
  if (response !== 1) return false;
  await Promise.all([recovery, ...pending]); // don't pull the folder out from under a transcription
  await deleteMeeting(config.recordingsDir, id, (dir) => shell.trashItem(dir));
  if (sess?.id === id) sess = undefined;
  return true;
});
ipcMain.handle('folder', async () => { await fs.mkdir(config.recordingsDir, { recursive: true }); return shell.openPath(config.recordingsDir); });
ipcMain.handle('chooseFolder', async (e) => {
  const picked = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Where to save recordings and notes', defaultPath: config.recordingsDir, properties: ['openDirectory', 'createDirectory'] });
  if (picked.canceled) return null;
  const dir = picked.filePaths[0];
  await Promise.all([recovery, ...pending]); // let transcriptions finish writing before copying
  const copied = await copyMeetings(config.recordingsDir, dir);
  await saveEnv(path.join(here, '.env'), { MG_RECORDINGS_DIR: dir });
  config.recordingsDir = dir;
  sess = undefined;
  return { dir, copied };
});

// The key is write-only: the window learns whether one is set, never its value.
ipcMain.handle('settings', () => ({ model: config.openrouter.model === 'REPLACE_ME' ? '' : config.openrouter.model, hasKey: !!process.env[config.openrouter.keyEnv], dir: config.recordingsDir }));
ipcMain.handle('saveSettings', async (_e, { model, key }) => {
  const values = {};
  if (model.trim()) values.MG_NOTES_MODEL = model.trim();
  if (key.trim()) values[config.openrouter.keyEnv] = key.trim();
  await saveEnv(path.join(here, '.env'), values);
  Object.assign(process.env, values);
  if (values.MG_NOTES_MODEL) config.openrouter.model = values.MG_NOTES_MODEL;
});

// startMs is chunk start relative to meeting start; Me = mic, Them = system audio.
ipcMain.handle('chunk', async (_e, chunk) => {
  const file = await saveChunk(sess, chunk);
  const job = processChunk(sess, { file, modelPath, vadPath })
    .catch((err) => console.error('chunk failed (audio kept, retried next launch):', file, err.message))
    .finally(() => pending.delete(job));
  pending.add(job);
});

// Live view reads what is done so far; it must not wait on the queue.
ipcMain.handle('transcript', () => reload(sess));
ipcMain.handle('typed', (_e, text) => save('typed.md', text));
ipcMain.handle('notes', async (_e, typedNotes) => {
  await Promise.all(pending);
  const segments = await writeTranscript(sess);
  if (!segments.length && !typedNotes.trim()) throw new Error('Nothing was transcribed. Check mic and System Audio Recording permissions.');
  const { id } = sess;
  const notes = await enhanceNotes({ typedNotes, segments });
  await save('notes.md', notes);
  // Notes are already safe on disk; a failed task pull is reported, not fatal.
  let taskError = '';
  try {
    const date = new Date(id.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/, 'T$1:$2:$3.$4Z')).toLocaleDateString('en-CA');
    await saveExtracted(config.recordingsDir, id, parseTasks(await complete(taskPrompt({ notes, date }))));
  } catch (e) { taskError = e.message; }
  return { notes, taskError };
});
