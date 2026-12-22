// Pure logic: whisper.cpp JSON -> segments, and merge of the Me/Them tracks by time.
export function parseWhisperJson(json, { offsetMs = 0, speaker }) {
  return (json.transcription ?? [])
    .map((s) => ({
      start: s.offsets.from + offsetMs,
      end: s.offsets.to + offsetMs,
      speaker,
      text: s.text.trim(),
    }))
    .filter((s) => s.text);
}

export function mergeTracks(...tracks) {
  return tracks.flat().sort((a, b) => a.start - b.start || a.end - b.end);
}

// Collapse consecutive same-speaker segments into turns for the notes prompt / UI.
export function toTurns(segments) {
  const turns = [];
  for (const s of segments) {
    const last = turns.at(-1);
    if (last && last.speaker === s.speaker) { last.text += ' ' + s.text; last.end = s.end; }
    else turns.push({ ...s });
  }
  return turns;
}

export const formatTranscript = (segments) =>
  toTurns(segments).map((t) => `${t.speaker}: ${t.text}`).join('\n');
