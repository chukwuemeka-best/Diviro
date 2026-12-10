// School settings: the controls a school admin has over their own school.
import * as api from './api.js';
import { addRoute, sel, setSel, rerender, refreshSel } from './core.js';
import { esc, ic, acts, forms, toast, confirmBox, copyText, $ } from './ui.js';
import { TERMS, sessions, planBanner } from './school.js';

export const DEFAULTS = { listed: true, show_code: true, join_mode: 'open', show_contact: true, showcase_on: true, showcase_comments: true, push_on_upload: true, motto: '', session: '', term: '', join_code: '' };
const cache = new Map();
// What the school has chosen. Never throws: if it cannot be read, the safe defaults apply.
export async function schoolSettings(schoolId, fresh = false) {
  if (!schoolId) return { ...DEFAULTS };
  const c = cache.get(schoolId); if (c && !fresh && Date.now() - c.t < 20000) return c.v;
  let v = { ...DEFAULTS };
  try { const r = await api.from('school_settings').select('*').eq('school_id', schoolId).first(); if (r) v = { ...DEFAULTS, ...r }; } catch (_) { /* offline: defaults */ }
  cache.set(schoolId, { t: Date.now(), v }); return v;
}
// For the public school list: which schools are hidden, and which hide their short name.
export async function publicRules() {
  try { const rows = await api.from('school_settings').select('school_id,listed,show_code').limit(2000); const m = {}; rows.forEach((r) => { m[r.school_id] = r; }); return m; } catch (_) { return {}; }
}

const sw = (name, label, hint, on) => `<label class="li" style="cursor:pointer;align-items:flex-start"><span class="grow"><b>${label}</b><br><small class="muted">${hint}</small></span><input type="checkbox" name="${name}" ${on ? 'checked' : ''} style="width:22px;height:22px;flex:none;margin-top:2px"></label>`;
const phoneOk = (p) => String(p || '').replace(/\D/g, '').length >= 10;

addRoute('/admin/settings', async () => {
  const [ss, school] = [await schoolSettings(sel.id, true), await api.from('schools').select('*').eq('id', sel.id).first().catch(() => sel)];
  const s = school || sel;
  const link = location.origin + location.pathname + '#/s/' + s.code;
  return {
    title: 'School settings', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>School admin</small><h2>School settings</h2><p>You decide what your students see and who can join. Every change asks you to confirm first.</p></div>
    <form class="card" data-form="setprofile"><h3>School profile</h3>
      <div class="row" style="gap:14px;align-items:center;margin-bottom:10px"><span id="logobox" class="ava" style="width:64px;height:64px;font-size:1.1rem;overflow:hidden">${s.logo_path ? '' : esc(s.name.slice(0, 2).toUpperCase())}</span><label class="btn s ghost" style="cursor:pointer">${s.logo_path ? 'Change logo' : 'Add logo'}<input type="file" accept="image/*" id="logofile" hidden></label></div>
      <label class="fld">School name<input class="in" value="${esc(s.name)}" disabled><span class="hint">The name cannot be changed here. <a href="#" data-act="reqopen" data-k="report" data-t="Ask to change the school name" data-h="Tell us the correct name. We will confirm it with your school.">Ask DIVIRO to change it</a>.</span></label>
      <div class="row2" style="margin:0"><label class="fld">Town<input class="in" name="town" maxlength="60" value="${esc(s.town || '')}"></label><label class="fld">State<input class="in" name="state" maxlength="40" value="${esc(s.state || '')}"></label></div>
      <label class="fld">School phone or WhatsApp<span class="hint">Required. Parents and students may call this number.</span><input class="in" name="phone" type="tel" required value="${esc(s.phone || '')}"></label>
      <label class="fld">School email (optional)<input class="in" name="email" type="email" maxlength="120" value="${esc(s.email || '')}"></label>
      <label class="fld">Motto or short welcome (optional)<span class="hint">Shown under your school name. Up to 120 letters.</span><input class="in" name="motto" maxlength="120" value="${esc(ss.motto || '')}"></label>
      <button class="btn" type="submit">Save profile</button></form>

    <form class="card" data-form="setaccess"><h3>Who can find and join your school</h3>
      ${sw('listed', 'Show my school in the school list', 'Turn off if you do not want strangers to find the school. Students can still open your school with the link below.', ss.listed)}
      <div class="fld" style="margin-top:12px"><b>Who can create a student account</b>
        <label class="row" style="gap:10px;margin-top:8px"><input type="radio" name="join_mode" value="open" ${ss.join_mode !== 'invite' ? 'checked' : ''}><span>Any student who picks the school <small class="muted">(simple)</small></span></label>
        <label class="row" style="gap:10px;margin-top:6px"><input type="radio" name="join_mode" value="invite" ${ss.join_mode === 'invite' ? 'checked' : ''}><span>Only students with my join code <small class="muted">(safer)</small></span></label></div>
      <div class="card flat" style="margin:10px 0;background:var(--soft,#EEF2FF)"><small class="muted">Student join code</small><div class="row"><b style="font-size:1.3rem;letter-spacing:.1em" class="grow">${esc(ss.join_code || '—')}</b><button type="button" class="btn s ghost" data-act="copytxt" data-t="${esc(ss.join_code || '')}">Copy</button><button type="button" class="btn s ghost" data-act="newjoin">New code</button></div><small class="muted">Only needed when you choose the second option. Reading notes never needs a code or an account.</small></div>
      <div class="fld"><b>Link for students</b><div class="row"><input class="in grow" readonly value="${esc(link)}"><button type="button" class="btn s" data-act="copytxt" data-t="${esc(link)}">Copy</button></div><span class="hint">Post it on your school WhatsApp group.</span></div>
      <button class="btn" type="submit">Save</button></form>

    <form class="card" data-form="setsee"><h3>What students see</h3>
      ${sw('show_code', 'Show the school short name', 'The short letters like ' + esc(s.code) + ' appear on the school page and in the school list. Result checking still works either way.', ss.show_code)}
      ${sw('show_contact', 'Show the school phone number', 'Students and visitors see your phone or WhatsApp on the school page.', ss.show_contact)}
      <div class="row2" style="margin:12px 0 0"><label class="fld">Current session<select class="in" name="session"><option value="">Not set</option>${sessions().map((x) => `<option ${ss.session === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="fld">Current term<select class="in" name="term"><option value="">Not set</option>${TERMS.map((x) => `<option ${ss.term === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <p class="muted small">Your session and term appear on the school page and are chosen by default when a teacher uploads a note. It has nothing to do with your payment dates, so change it whenever a new term starts.</p>
      ${sw('push_on_upload', 'Tell students about new notes', 'The box "Tell students on their phones" starts ticked when a teacher uploads a note.', ss.push_on_upload)}
      <button class="btn" type="submit">Save</button></form>

    <form class="card" data-form="setshow"><h3>Showcase</h3>
      ${sw('showcase_on', 'Students can share in Showcase', 'Turn off to stop new posts. Posts already there stay visible.', ss.showcase_on)}
      ${sw('showcase_comments', 'Students can comment', 'Turn off to stop new comments.', ss.showcase_comments)}
      <p class="muted small">You can always remove any post from <a href="#/admin/showcase">Showcase review</a>.</p>
      <button class="btn" type="submit">Save</button></form>

    <div class="card"><h3>More</h3><div class="row" style="flex-wrap:wrap;gap:8px"><a class="btn s ghost" href="#/admin/gallery">School pictures</a><a class="btn s ghost" href="#/admin/team">Teachers and students</a><a class="btn s ghost" href="#/admin/plan">Plan, storage and export</a><a class="btn s ghost" href="#/admin/notices">Notices</a></div></div>`,
    after() { const f = $('#logofile'); if (f) f.addEventListener('change', onLogo); showLogo(s.logo_path); },
  };
}, { need: 'admin' });

function showLogo(path) { const b = $('#logobox'); if (!b || !path) return; api.fileUrl(path).then((u) => { b.innerHTML = `<img src="${u}" alt="" style="width:100%;height:100%;object-fit:cover">`; }).catch(() => {}); }
async function onLogo(e) {
  const inp = e.target; let file = inp.files[0]; if (!file) return;
  try {
    if (!/^image\//.test(file.type)) throw new Error('Please choose a picture.');
    if (!(await confirmBox({ title: 'Change the school logo?', msg: 'The new logo shows to everyone who opens your school.', ok: 'Change logo' }))) { inp.value = ''; return; }
    file = await api.compressImage(file, 512, 0.85);
    const up = await api.uploadFile(file, { school_id: sel.id, kind: 'logo' });
    await api.from('schools').update({ logo_path: up.path }).eq('id', sel.id);
    await refreshSel(); toast('Logo changed'); rerender();
  } catch (err) { toast(err.message || 'Could not change the logo', 'err'); inp.value = ''; }
}
async function saveSettings(patch) {
  const r = await api.from('school_settings').update(patch).eq('school_id', sel.id);
  void r; await schoolSettings(sel.id, true);
}
const sure = (title, msg) => confirmBox({ title, msg, ok: 'Yes, save' });
forms.setprofile = async (f, d) => {
  if (!phoneOk(d.phone)) throw new Error('Please enter the school phone or WhatsApp number (at least 10 digits).');
  if (!(await sure('Save the school profile?', 'Students and visitors will see the new details.'))) return;
  await api.from('schools').update({ town: d.town.trim() || null, state: d.state.trim() || null, phone: d.phone.trim(), email: d.email.trim() || null }).eq('id', sel.id);
  await saveSettings({ motto: d.motto.trim() || null }); await refreshSel(); toast('Profile saved'); rerender();
};
forms.setaccess = async (f, d) => {
  const msg = d.join_mode === 'invite' ? 'New students will need your join code to create an account.' : 'Any student who picks your school can create an account.';
  if (!(await sure('Save who can join?', msg + (f.elements.listed.checked ? '' : ' Your school will be hidden from the school list.')))) return;
  await saveSettings({ listed: f.elements.listed.checked, join_mode: d.join_mode === 'invite' ? 'invite' : 'open' }); toast('Saved'); rerender();
};
forms.setsee = async (f, d) => {
  if (!(await sure('Save what students see?', 'This changes the school page for everyone.'))) return;
  await saveSettings({ show_code: f.elements.show_code.checked, show_contact: f.elements.show_contact.checked, session: d.session || null, term: d.term || null, push_on_upload: f.elements.push_on_upload.checked }); toast('Saved'); rerender();
};
forms.setshow = async (f) => {
  if (!(await sure('Save Showcase rules?', 'The new rules apply straight away.'))) return;
  await saveSettings({ showcase_on: f.elements.showcase_on.checked, showcase_comments: f.elements.showcase_comments.checked }); toast('Saved'); rerender();
};
acts.newjoin = async () => {
  if (!(await confirmBox({ title: 'Make a new join code?', msg: 'The old code stops working. Students who already joined are not affected.', ok: 'New code' }))) return;
  const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join('');
  await saveSettings({ join_code: code }); toast('New code ready'); rerender();
};
void setSel; void copyText;
