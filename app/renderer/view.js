// Display helpers. Text only ever goes in via textContent: transcript and model output are untrusted.
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

// Consecutive lines from one speaker become one bubble.
function renderTranscript(box, segments) {
  const turns = [];
  for (const s of segments) {
    const last = turns.at(-1);
    if (last?.speaker === s.speaker) last.text += ' ' + s.text;
    else turns.push({ speaker: s.speaker, text: s.text });
  }
  box.replaceChildren(...turns.map((t) => {
    const d = el('div', '', 'turn' + (t.speaker === 'Me' ? ' me' : ''));
    d.append(el('b', t.speaker), el('span', t.text));
    return d;
  }));
  box.parentElement.scrollTop = box.parentElement.scrollHeight;
}

// shortcut: headings, bullets and paragraphs only (bold markers dropped); revisit if notes need tables or links.
function renderNotes(box, markdown) {
  const nodes = [];
  let list = null;
  for (const raw of markdown.split('\n')) {
    const line = raw.replaceAll('**', '').trim();
    const bullet = line.match(/^(?:[-*]|\d+\.)\s+(.*)/);
    if (bullet) {
      if (!list) nodes.push((list = el('ul')));
      list.append(el('li', bullet[1]));
      continue;
    }
    list = null;
    const head = line.match(/^#{1,6}\s+(.*)/);
    if (line) nodes.push(head ? el('h3', head[1]) : el('p', line));
  }
  box.replaceChildren(...nodes);
}
