// Records mic and system audio as two tracks. Each track is stopped/restarted every CHUNK_MS so every
// chunk is a standalone playable file (MediaRecorder timeslices after the first are not).
const CHUNK_MS = 30000;
const $ = (id) => document.getElementById(id);
let recorders = new Set(), streams = [], running = false, poll;
let current = null; // id of the meeting on screen; null = a new one not yet recorded

function recordTrack(name, stream, t0) {
  let index = 0;
  const loop = () => {
    const startMs = Date.now() - t0, i = index++;
    const r = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    const parts = [];
    r.ondataavailable = (e) => parts.push(e.data);
    // `saved` resolves once main has the chunk on disk, so Stop never has to guess with a delay.
    r.saved = new Promise((resolve, reject) => {
      r.onstop = async () => {
        clearTimeout(timer);
        if (running) loop();
        try {
          const blob = new Blob(parts);
          if (blob.size) await window.mg.chunk({ track: name, index: i, startMs, bytes: await blob.arrayBuffer() });
          recorders.delete(r);
          resolve();
        } catch (e) { $('err').textContent = 'Could not save audio: ' + e.message; reject(e); }
      };
    });
    r.start();
    recorders.add(r);
    const timer = setTimeout(() => r.state === 'recording' && r.stop(), CHUNK_MS);
  };
  loop();
}

async function capture() {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  streams.push(mic);
  const disp = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  streams.push(disp);
  disp.getVideoTracks().forEach((t) => t.stop()); // audio only
  const audio = disp.getAudioTracks();
  // A denied System Audio Recording permission gives an already-ended track and no error.
  if (!audio.length || audio[0].readyState === 'ended') throw new Error('No system audio. Allow "System Audio Recording" in System Settings > Privacy & Security, then reopen.');
  return [mic, new MediaStream(audio)];
}

const release = () => { streams.forEach((s) => s.getTracks().forEach((t) => t.stop())); streams = []; };

$('go').onclick = async () => {
  if (current) blank(); // recording from a past meeting starts a fresh one
  lock(true); $('retry').hidden = true;
  $('err').textContent = $('tx').textContent = $('out').textContent = '';
  showTab('mine');
  try {
    const [mic, them] = await capture();
    current = await window.mg.start();
    running = true; $('stop').disabled = false;
    if ($('typed').value) await window.mg.typed($('typed').value);
    if ($('title').value) await window.mg.title($('title').value);
    refresh();
    const t0 = Date.now();
    setRecording(true, t0);
    recordTrack('mic', mic, t0); recordTrack('system', them, t0);
    poll = setInterval(async () => renderTranscript($('tx'), await window.mg.transcript()), 10000);
  } catch (e) { release(); lock(false); $('err').textContent = e.message; }
};

let clock;
function setRecording(on, t0) {
  document.body.classList.toggle('recording', on);
  $('go').hidden = on; $('stop').hidden = !on;
  $('status').textContent = on ? 'Recording' : 'Ready';
  clearInterval(clock);
  if (!on) return;
  const tick = () => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $('timer').textContent = [Math.floor(s / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };
  tick(); clock = setInterval(tick, 1000);
}

function showTab(name) {
  const ai = name === 'ai';
  $('typed').hidden = ai; $('out').hidden = !ai;
  $('tab-ai').setAttribute('aria-selected', ai); $('tab-mine').setAttribute('aria-selected', !ai);
}
$('tab-mine').onclick = () => showTab('mine');
$('tab-ai').onclick = () => showTab('ai');
const day = (d) => new Date(d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

// No switching meetings while one is recording or being written up.
function lock(on) {
  $('go').disabled = $('new').disabled = $('open-settings').disabled = on;
  $('meetings').inert = on;
}

async function refresh() {
  const meetings = await window.mg.list();
  $('meetings').replaceChildren(...meetings.map((m) => {
    const li = el('li'), b = el('button');
    const time = new Date(m.date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    b.append(el('span', m.title || 'Untitled meeting'), el('small', time));
    b.setAttribute('aria-current', m.id === current);
    b.onclick = () => openMeeting(m.id);
    const name = m.title || 'Untitled meeting';
    const edit = el('button', '✎', 'act'), del = el('button', '✕', 'act');
    edit.title = 'Rename'; edit.setAttribute('aria-label', 'Rename ' + name);
    del.title = 'Delete'; del.setAttribute('aria-label', 'Delete ' + name);
    edit.onclick = async () => { await openMeeting(m.id); $('title').select(); $('title').focus(); };
    del.onclick = () => removeMeeting(m.id);
    li.append(b, edit, del);
    return li;
  }));
}

async function removeMeeting(id) {
  try {
    if (!(await window.mg.remove(id))) return;
    if (id === current) blank();
    $('status').textContent = 'Moved to Trash';
  } catch (e) { $('err').textContent = 'Could not delete: ' + e.message; }
  refresh();
}

function blank() {
  current = null;
  $('title').value = $('typed').value = $('err').textContent = '';
  $('tx').replaceChildren(); $('out').replaceChildren();
  $('retry').hidden = true;
  $('timer').textContent = '00:00';
  $('date').textContent = day(Date.now());
  showTab('mine');
}

async function openMeeting(id) {
  const m = await window.mg.open(id);
  blank();
  current = id;
  $('date').textContent = day(m.date);
  $('title').value = m.title; $('typed').value = m.typed;
  renderTranscript($('tx'), m.segments);
  if (m.notes) { renderNotes($('out'), m.notes); showTab('ai'); }
  $('retry').textContent = m.notes ? 'Redo notes' : 'Make notes';
  $('retry').hidden = !m.segments.length && !m.typed;
  refresh();
}

$('title').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('new').onclick = () => { blank(); refresh(); };
// Before the first recording there is no meeting on disk yet; Start saves what was typed.
$('typed').oninput = () => { if (current) window.mg.typed($('typed').value); };
$('title').oninput = () => { if (current) window.mg.title($('title').value).then(refresh); };

$('open-settings').onclick = async () => {
  const s = await window.mg.settings();
  $('model').value = s.model; $('key').value = '';
  $('key').placeholder = s.hasKey ? 'Saved. Leave blank to keep it.' : 'sk-or-...';
  $('dir').textContent = s.dir; $('folder-msg').textContent = '';
  $('settings').returnValue = '';
  $('settings').showModal();
};
$('settings').onclose = async () => {
  if ($('settings').returnValue === 'save') {
    try { await window.mg.saveSettings({ model: $('model').value, key: $('key').value }); $('status').textContent = 'Settings saved'; }
    catch (e) { $('err').textContent = 'Could not save settings: ' + e.message; }
  }
  $('key').value = '';
};
$('folder').onclick = () => window.mg.folder();
$('choose').onclick = async () => {
  $('choose').disabled = true;
  try {
    const r = await window.mg.chooseFolder();
    if (r) {
      $('dir').textContent = r.dir;
      $('folder-msg').textContent = r.copied ? `Copied ${r.copied} meeting(s). The originals are still in the old folder.` : 'Folder changed.';
      blank(); await refresh();
    }
  } catch (e) { $('folder-msg').textContent = 'Could not change folder: ' + e.message; }
  $('choose').disabled = false;
};

blank();
refresh();

async function makeNotes() {
  lock(true); $('retry').hidden = true;
  showTab('ai');
  $('status').textContent = 'Writing notes…';
  $('out').textContent = 'Working…';
  try { renderNotes($('out'), await window.mg.notes($('typed').value)); $('retry').textContent = 'Redo notes'; $('retry').hidden = false; }
  catch (e) { $('out').textContent = 'Notes failed: ' + e.message; $('retry').textContent = 'Retry notes'; $('retry').hidden = false; }
  renderTranscript($('tx'), await window.mg.transcript());
  $('status').textContent = 'Saved';
  lock(false);
  refresh();
}

$('stop').onclick = async () => {
  running = false; $('stop').disabled = true; clearInterval(poll);
  $('status').textContent = 'Saving…';
  const last = [...recorders];
  last.forEach((r) => r.state === 'recording' && r.stop());
  await Promise.allSettled(last.map((r) => r.saved));
  release();
  setRecording(false);
  await window.mg.typed($('typed').value);
  await makeNotes();
};
$('retry').onclick = makeNotes;
