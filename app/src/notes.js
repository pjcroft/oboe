import { config } from '../config.js';
import { formatTranscript } from './merge.js';

export function buildPrompt({ typedNotes, segments }) {
  return [
    { role: 'system', content: 'You turn a meeting transcript and the user\'s rough typed notes into clear meeting notes: summary, decisions, action items with owners, open questions. "Me" is the user, "Them" is everyone else. Keep what the user typed; add detail from the transcript. Do not invent facts.' },
    { role: 'user', content: `MY NOTES:\n${typedNotes || '(none)'}\n\nTRANSCRIPT:\n${formatTranscript(segments)}` },
  ];
}

export const enhanceNotes = (input) => complete(buildPrompt(input));

export async function complete(messages) {
  const { model, keyEnv } = config.openrouter;
  const key = process.env[keyEnv];
  if (!key) throw new Error(`${keyEnv} is not set`);
  if (model === 'REPLACE_ME') throw new Error('Set MG_NOTES_MODEL (or config.openrouter.model)');
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages }),
  });
  if (!res.ok) throw new Error(`openrouter ${res.status}: ${await res.text()}`);
  return (await res.json()).choices[0].message.content;
}
