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
    if ($('customer').value) await window.mg.customer($('customer').value.trim());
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

// No switching meetings or views while one is recording or being written up.
// shortcut: all navigation locks; allow browsing during a call if that is wanted.
let locked = false;
function lock(on) {
  locked = on;
  for (const id of ['go', 'new', 'open-settings', 'nav-tasks', 'nav-brief', 'ask', 'prep']) $(id).disabled = on;
  $('meetings').inert = on;
  document.querySelector('nav').classList.toggle('locked', on);
}

let meetings = [], view = 'meeting';
const shut = new Set(); // customer groups the user has folded
const nameOf = (m) => m.title || 'Untitled meeting';
const customersOf = () => [...new Set(meetings.map((m) => m.customer).filter(Boolean))].sort((a, b) => a.localeCompare(b));

function meetingRow(m) {
  const li = el('li'), b = el('button', '', 'open');
  const time = new Date(m.date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  b.append(el('span', nameOf(m)), el('small', time));
  b.setAttribute('aria-current', view === 'meeting' && m.id === current);
  b.onclick = () => openMeeting(m.id);
  const edit = el('button', '✎', 'act'), del = el('button', '✕', 'act');
  edit.title = 'Rename'; edit.setAttribute('aria-label', 'Rename ' + nameOf(m));
  del.title = 'Delete'; del.setAttribute('aria-label', 'Delete ' + nameOf(m));
  edit.onclick = async () => { await openMeeting(m.id); $('title').select(); $('title').focus(); };
  del.onclick = () => removeMeeting(m.id);
  li.append(b, edit, del);
  return li;
}

async function refresh() {
  meetings = await window.mg.list();
  const names = customersOf();
  const groups = [...names, ''].map((name) => [name, meetings.filter((m) => m.customer === name)]).filter(([, list]) => list.length);
  $('meetings').replaceChildren(...groups.map(([name, list]) => {
    const d = el('details'), ul = el('ul');
    d.open = !shut.has(name);
    d.ontoggle = () => (d.open ? shut.delete(name) : shut.add(name));
    ul.append(...list.map(meetingRow));
    d.append(el('summary', name || 'No customer'), ul);
    return d;
  }));
  $('customers').replaceChildren(...names.map((n) => new Option(n)));
  updateBadge(await window.mg.tasks());
  crumb();
}

function updateBadge(tasks) {
  const n = tasks.filter((t) => !t.done).length;
  $('badge').textContent = n;
  $('badge').hidden = !n;
}

function crumb() {
  const meeting = view === 'meeting';
  const names = { tasks: 'Commitments', ask: 'Ask', brief: 'Briefs' };
  $('crumb').textContent = meeting ? [$('customer').value.trim(), $('title').value.trim() || 'New meeting'].filter(Boolean).join(' / ') : names[view];
  $('prep').hidden = !meeting || !current || !$('customer').value.trim();
  $('copy').hidden = !meeting || !$('out').querySelector('h3, p, ul');
}

function show(name) {
  view = name;
  for (const v of ['meeting', 'tasks', 'ask', 'brief']) $('view-' + v).hidden = v !== name;
  $('nav-tasks').setAttribute('aria-current', name === 'tasks');
  $('nav-brief').setAttribute('aria-current', name === 'brief');
  crumb();
}

async function removeMeeting(id) {
  try {
    if (!(await window.mg.remove(id))) return;
    if (id === current) blank();
    $('status').textContent = 'Moved to Trash';
    if (view === 'tasks') renderTasks();
  } catch (e) { $('err').textContent = 'Could not delete: ' + e.message; }
  refresh();
}

function blank() {
  current = null;
  $('title').value = $('typed').value = $('customer').value = $('err').textContent = '';
  $('tx').replaceChildren(); $('out').replaceChildren();
  $('retry').hidden = true;
  $('timer').textContent = '00:00';
  $('date').textContent = day(Date.now());
  showTab('mine');
  show('meeting');
}

async function openMeeting(id) {
  if (locked) return;
  const m = await window.mg.open(id);
  blank();
  current = id;
  $('date').textContent = day(m.date);
  $('title').value = m.title; $('typed').value = m.typed; $('customer').value = m.customer;
  renderTranscript($('tx'), m.segments);
  if (m.notes) { renderNotes($('out'), m.notes); showTab('ai'); }
  $('retry').textContent = m.notes ? 'Redo notes' : 'Make notes';
  $('retry').hidden = !m.segments.length && !m.typed;
  refresh();
}

$('title').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('new').onclick = () => { blank(); refresh(); };
$('customer').onchange = async () => { if (current) await window.mg.customer($('customer').value.trim()); refresh(); };
// Before the first recording there is no meeting on disk yet; Start saves what was typed.
$('typed').oninput = () => { if (current) window.mg.typed($('typed').value); };
$('title').oninput = () => { if (current) window.mg.title($('title').value).then(refresh); else crumb(); };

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
  try {
    const { notes, taskError } = await window.mg.notes($('typed').value);
    renderNotes($('out'), notes);
    if (taskError) $('err').textContent = 'Notes saved, but commitments could not be pulled: ' + taskError + '. Redo notes to try again.';
    $('retry').textContent = 'Redo notes'; $('retry').hidden = false;
  }
  catch (e) { $('out').textContent = 'Notes failed: ' + e.message; $('retry').textContent = 'Retry notes'; $('retry').hidden = false; }
  renderTranscript($('tx'), await window.mg.transcript());
  $('status').textContent = 'Saved';
  lock(false);
  crumb();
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

$('copy').onclick = async () => {
  await navigator.clipboard.writeText($('out').innerText);
  $('status').textContent = 'Copied';
};

// ---- Commitments ----
const today = () => new Date().toLocaleDateString('en-CA');
const shortDate = (d) => new Date(d.length === 10 ? d + 'T12:00' : d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function fillCustomers(select, first) {
  const was = select.value, names = customersOf();
  select.replaceChildren(new Option(first, ''), ...names.map((n) => new Option(n)));
  select.value = names.includes(was) ? was : '';
}

function taskRow(t, redraw) {
  const li = el('li', '', 'task' + (t.done ? ' done' : ''));
  const box = el('input'), what = el('input', '', 'what'), body = el('div'), meta = el('small');
  box.type = 'checkbox'; box.checked = t.done; box.setAttribute('aria-label', 'Done: ' + t.text);
  what.value = t.text; what.setAttribute('aria-label', 'Commitment');
  const save = async (patch) => {
    try { await window.mg.editTask({ meeting: t.meeting.id, id: t.id, patch }); }
    catch (e) { $('status').textContent = 'Could not save: ' + e.message; }
    redraw();
  };
  box.onchange = () => save({ done: box.checked });
  what.onchange = () => save({ text: what.value });
  const from = el('button', `${nameOf(t.meeting)}, ${shortDate(t.meeting.date)}`);
  from.onclick = () => openMeeting(t.meeting.id);
  meta.append([t.meeting.customer, t.owner === 'theirs' && t.who].filter(Boolean).map((s) => s + ' · ').join(''), from);
  if (t.due) {
    const late = !t.done && t.due < today();
    meta.append(' · ', el('span', late ? `Overdue, due ${shortDate(t.due)}` : `due ${shortDate(t.due)}`, late ? 'overdue' : ''));
  }
  const remove = el('button', '✕', 'act');
  remove.title = 'Remove'; remove.setAttribute('aria-label', 'Remove ' + t.text);
  remove.onclick = () => save({ removed: true });
  body.append(what, meta);
  li.append(box, body, remove);
  return li;
}

async function renderTasks() {
  const all = await window.mg.tasks();
  updateBadge(all);
  fillCustomers($('tasks-customer'), 'All customers');
  const only = $('tasks-customer').value;
  // open first, soonest due first, then newest meeting
  const tasks = all.filter((t) => !only || t.meeting.customer === only)
    .sort((a, b) => a.done - b.done || (a.due || '9999').localeCompare(b.due || '9999') || b.meeting.id.localeCompare(a.meeting.id));
  for (const owner of ['mine', 'theirs']) {
    const rows = tasks.filter((t) => t.owner === owner).map((t) => taskRow(t, renderTasks));
    $(owner).replaceChildren(...(rows.length ? rows : [el('li', 'Nothing here yet.', 'empty')]));
  }
  const open = tasks.filter((t) => !t.done);
  $('tasks-sum').textContent = `${open.length} open · ${open.filter((t) => t.due && t.due < today()).length} overdue · pulled from your meeting notes`;
}
$('nav-tasks').onclick = async () => { show('tasks'); await refresh(); renderTasks(); };
$('tasks-customer').onchange = renderTasks;

// ---- Ask and brief ----
function sources(box, list, text, omitted) {
  const cited = new Set([...text.matchAll(/\[([\d,\s]+)\]/g)].flatMap((m) => m[1].split(',').map(Number)));
  box.replaceChildren(...list.filter((s) => cited.has(s.n)).map((s) => {
    const b = el('button', `[${s.n}] ${nameOf(s)}, ${shortDate(s.date)}`, 'btn');
    b.onclick = () => openMeeting(s.id);
    return b;
  }));
  if (omitted) box.append(el('p', `${omitted} older meeting(s) did not fit and were not searched.`, 'hint'));
}

let asked = 0; // a slow old answer must never replace a newer one
async function runAsk() {
  const question = $('ask').value.trim();
  if (!question) return;
  const mine = ++asked;
  fillCustomers($('ask-customer'), 'All meetings');
  show('ask');
  $('ask-q').textContent = question;
  $('ask-sources').replaceChildren();
  $('answer').hidden = false; $('answer').textContent = 'Searching your meetings…';
  try {
    const r = await window.mg.ask({ question, customer: $('ask-customer').value });
    if (mine !== asked) return;
    renderNotes($('answer'), r.answer);
    sources($('ask-sources'), r.sources, r.answer, r.omitted);
  } catch (e) { if (mine === asked) $('answer').textContent = 'Could not answer: ' + e.message; }
}
$('ask-form').onsubmit = (e) => { e.preventDefault(); runAsk(); };
$('ask-customer').onchange = runAsk;

let briefed = 0;
async function showBrief(customer) {
  briefed++;
  $('brief').hidden = $('brief-open').hidden = true;
  $('brief-sources').replaceChildren();
  show('brief');
  await refresh();
  fillCustomers($('brief-customer'), 'Choose a customer');
  if (customer !== undefined) $('brief-customer').value = customer;
}
async function renderOpen(customer) {
  const open = (await window.mg.tasks()).filter((t) => !t.done && t.meeting.customer === customer);
  $('brief-tasks').replaceChildren(...open.map((t) => taskRow(t, () => renderOpen(customer))));
  $('brief-open').hidden = !open.length;
}
async function makeBrief() {
  const customer = $('brief-customer').value;
  if (!customer) return;
  const mine = ++briefed;
  $('brief-sources').replaceChildren();
  $('brief').hidden = false; $('brief').textContent = 'Writing your brief…';
  try {
    await renderOpen(customer);
    const r = await window.mg.brief(customer);
    if (mine !== briefed) return;
    renderNotes($('brief'), r.brief);
    sources($('brief-sources'), r.sources, r.brief, r.omitted);
  } catch (e) { if (mine === briefed) $('brief').textContent = 'Could not make the brief: ' + e.message; }
}
$('nav-brief').onclick = () => showBrief();
$('prep').onclick = async () => { await showBrief($('customer').value.trim()); makeBrief(); };
$('make-brief').onclick = makeBrief;
$('brief-customer').onchange = () => { briefed++; $('brief').hidden = $('brief-open').hidden = true; $('brief-sources').replaceChildren(); };
