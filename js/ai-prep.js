// Study tools are prepared AHEAD of time, one note at a time and slowly, so students never wait for the AI
// and the free AI limits are not hit. Everything is saved once on the server and reused.
import * as api from './api.js';
import { esc, acts, toast, $ } from './ui.js';
import { sel } from './core.js';

const GAP = 7000; // pause between notes (keeps us under free per-minute limits)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let running = false;

// Right after a teacher uploads a note: prepare it quietly in the background.
export function prepareOne(noteId) { if (noteId) api.fn('ai-prefill', { note_id: noteId }).catch(() => { /* the backlog button picks it up later */ }); }

export async function pendingNotes(schoolId) { try { return (await api.rpc('notes_needing_ai', { p_school: schoolId || null })) || []; } catch (_) { return []; } }

async function run(list, say) {
  if (running) return; running = true; let done = 0, failed = 0;
  try {
    for (const n of list) {
      say(`Preparing ${done + failed + 1} of ${list.length}…`);
      try { await api.fn('ai-prefill', { note_id: n.id }); done++; } catch (e) { failed++; if (/not switched on/i.test(e.message || '')) { say('AI is not switched on yet.'); break; } }
      await sleep(GAP);
    }
    say(`Done. ${done} prepared${failed ? ', ' + failed + ' could not be read' : ''}.`);
  } finally { running = false; }
}

// Card for the admin dashboard and the owner console.
export async function prepCard(schoolId) {
  const list = await pendingNotes(schoolId);
  if (!list.length) return '';
  return `<div class="card" id="aiprepcard"><h4>Study tools</h4><p class="muted small" id="aiprepmsg"><b>${list.length}</b> note${list.length === 1 ? '' : 's'} in the Library do not have their quiz and summary ready yet. New uploads are prepared automatically. Prepare the older ones now so students never wait.</p><button class="btn s" data-act="aiprep" data-school="${esc(schoolId || '')}">Prepare them now</button></div>`;
}
acts.aiprep = async (el) => {
  const list = await pendingNotes(el.dataset.school || null); el.disabled = true;
  await run(list, (t) => { const m = $('#aiprepmsg'); if (m) m.textContent = t; });
  if (!running) el.disabled = false;
};
