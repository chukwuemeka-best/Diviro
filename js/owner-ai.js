// Owner console: AI providers. Keys are saved on the server and never shown again.
import * as api from './api.js';
import { addRoute, rerender } from './core.js';
import { esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox } from './ui.js';

const DEF = { gemini: 'gemini-2.0-flash', groq: 'openai/gpt-oss-120b' };
let cache = [];

import { prepCard } from './ai-prep.js';
addRoute('/owner/ai', async () => {
  const prep = await prepCard(null);
  cache = (await api.rpc('ai_list_providers')) || [];
  let envKeys = []; try { envKeys = ((await api.fn('ai-note', { action: 'ping', status: true })) || {}).env || []; } catch (_e) {}
  const row = (p) => `<div class="li"><span class="ava">${p.kind === 'gemini' ? 'G' : 'Q'}</span><span class="grow" style="min-width:0"><b>${esc(p.label || p.kind)}</b><br><small class="muted">${esc(p.kind)} · ${esc(p.model)} · order ${p.priority} · ${p.has_key ? 'key saved' : 'no key'}</small></span><span class="pill ${p.enabled ? 'ok' : 'gray'}">${p.enabled ? 'on' : 'off'}</span></div><div class="row" style="padding:0 0 10px"><button class="btn s ghost" data-act="aiping" data-id="${esc(p.id)}">Test</button><button class="btn s ghost" data-act="aiedit" data-id="${esc(p.id)}">Edit</button><button class="btn s ghost" data-act="aidel" data-id="${esc(p.id)}">Delete</button></div>`;
  return {
    title: 'AI', wide: true,
    html: `<div class="hero"><small>DIVIRO owner</small><h2>AI helper</h2><p>Questions, summaries, flashcards, teacher tests and explanations use the keys you add here.</p></div>
    ${cache.some((p) => p.enabled && p.has_key) || envKeys.length ? `<div class="banner ok">${ic('check')}<div>AI is switched on.</div></div>` : `<div class="banner warn">${ic('alert')}<div>AI is off. Add a key below to switch it on.</div></div>`}
    ${envKeys.length ? `<div class="card"><h4 style="margin:0 0 6px">Found in your Supabase secrets</h4>${envKeys.map((k) => `<div class="li"><span class="ava">${k.kind === 'gemini' ? 'G' : 'Q'}</span><span class="grow"><b>${esc(k.kind)}</b><br><small class="muted">${esc(k.model)} · connected automatically</small></span><button class="btn s ghost" data-act="aiping-env" data-kind="${esc(k.kind)}">Test</button></div>`).join('')}</div>` : ''}
    <div class="card">${cache.length ? cache.map(row).join('') : '<div class="empty">No AI key yet.</div>'}<button class="btn block" data-act="aiadd">${ic('plus', 18)} Add an AI key</button></div>
    <div class="card"><h4 style="margin:0 0 6px">How to get a key</h4><p class="small"><b>Gemini (best, reads PDFs and pictures):</b> open aistudio.google.com, sign in, press "Get API key", copy it and paste it here.</p><p class="small"><b>Groq (fast backup, text only):</b> open console.groq.com, sign in, open "API Keys", create one, copy and paste it here.</p><p class="small muted">If two keys are on, the one with the smaller order number is tried first. The next one is used if it fails.</p></div>
    <p class="muted small">Every result is made once and saved, so each note costs very little.</p>${prep}`,
  };
}, { need: 'owner' });

const formHtml = (p) => `<h3>${p ? 'Edit AI key' : 'Add an AI key'}</h3><form data-form="aisave"><input type="hidden" name="id" value="${esc(p ? p.id : '')}">
<label class="fld">Provider<select class="in" name="kind" data-aikind><option value="gemini"${p && p.kind === 'groq' ? '' : ' selected'}>Gemini (Google)</option><option value="groq"${p && p.kind === 'groq' ? ' selected' : ''}>Groq</option></select></label>
<label class="fld">Name (only for you)<input class="in" name="label" maxlength="60" value="${esc(p ? p.label : '')}"></label>
<label class="fld">Model<input class="in" name="model" value="${esc(p ? p.model : DEF.gemini)}" required></label>
<label class="fld">API key${p ? ' (leave empty to keep the saved one)' : ''}<input class="in" name="key" type="password" autocomplete="off" ${p ? '' : 'required'}></label>
<label class="fld">Order (1 is tried first)<input class="in" name="priority" type="number" min="1" max="9" value="${p ? p.priority : cache.length + 1}"></label>
<label class="row" style="gap:8px"><input type="checkbox" name="enabled" ${!p || p.enabled ? 'checked' : ''}> Switched on</label>
<button class="btn block" type="submit" style="margin-top:12px">Save</button></form>`;
acts.aiadd = () => { sheet(formHtml(null)); wireKind(); };
acts.aiedit = (el) => { sheet(formHtml(cache.find((x) => x.id === el.dataset.id))); wireKind(); };
function wireKind() { const k = document.querySelector('[data-aikind]'); if (!k) return; k.addEventListener('change', () => { const m = document.querySelector('#sheet [name=model]'); if (m && (m.value === DEF.gemini || m.value === DEF.groq)) m.value = DEF[k.value]; }); }
forms.aisave = async (f, d) => {
  await api.rpc('ai_save_provider', { p_id: d.id || null, p_kind: d.kind, p_label: d.label || '', p_model: d.model, p_key: d.key || '', p_enabled: !!f.elements.enabled.checked, p_priority: Number(d.priority) || 1 });
  closeSheet(); toast('Saved'); rerender();
};
acts.aidel = async (el) => { if (!(await confirmBox({ title: 'Delete this key?', msg: 'AI will stop using it.', ok: 'Delete', danger: true }))) return; await api.rpc('ai_delete_provider', { p_id: el.dataset.id }); toast('Deleted'); rerender(); };
const pingShow = (el, msg, ok) => { let o = el.parentElement.querySelector('.pingout'); if (!o) { o = document.createElement('small'); o.className = 'pingout'; o.style.cssText = 'flex-basis:100%;font-weight:700'; el.parentElement.appendChild(o); } o.textContent = msg; o.style.color = ok ? '#15803d' : '#b91c1c'; };
acts.aiping = async (el) => { toast('Testing…'); pingShow(el, 'Testing…', true); try { const r = await api.fn('ai-note', { action: 'ping', provider_id: el.dataset.id }); toast('Works. Model: ' + r.model); pingShow(el, '✓ Works. Model: ' + r.model, true); } catch (e) { toast(e.message, 'err'); pingShow(el, '✗ ' + e.message, false); } };
acts['aiping-env'] = async (el) => { const kind = el.dataset.kind; if (!['gemini', 'groq'].includes(kind)) return toast('Unknown AI provider', 'err'); toast('Testing ' + kind + '…'); try { const r = await api.fn('ai-note', { action: 'ping', provider_id: 'env-' + kind }); toast(kind + ' works. Model: ' + r.model); } catch (e) { toast(e.message, 'err'); } };
