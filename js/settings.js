// School settings: the controls a school admin has over their own school.
import { logoEditor } from './logo.js';
import * as api from './api.js';
import { addRoute, sel, setSel, rerender, refreshSel } from './core.js';
import { esc, ic, acts, forms, toast, confirmBox, copyText, $, badgeHue } from './ui.js';
import { TERMS, sessionSelect, readSession, planBanner } from './school.js';

export const DEFAULTS = { listed: true, show_code: true, show_id: true, join_mode: 'open', show_contact: true, showcase_on: true, showcase_comments: true, showcase_audience: 'public', showcase_lock: false, push_on_upload: true, motto: '', session: '', term: '', reading_locked: false };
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
  // Read through a public function: visitors who are not signed in (and private schools) must still get the hide rules.
  try { let rows; try { rows = await api.rpc('public_school_rules'); } catch (_) { rows = await api.from('school_settings').select('school_id,listed,show_code,show_id').limit(2000); } const m = {}; (rows || []).forEach((r) => { m[r.school_id] = r; }); return m; } catch (_) { return {}; }
}

const sw = (name, label, hint, on) => `<label class="li swrow"><span class="grow"><b>${label}</b><small class="muted">${hint}</small></span><input type="checkbox" class="tgl" name="${name}" ${on ? 'checked' : ''}></label>`;
const phoneOk = (p) => String(p || '').replace(/\D/g, '').length >= 10;

// School ID: made by DIVIRO, shown only to the school administrator.
export async function schoolIdCard(schoolId) {
  const id = await api.rpc('school_join_id', { p_school: schoolId }).catch(() => null);
  if (!id) return '';
  return `<div class="card"><h3>School ID</h3><p class="muted small">DIVIRO made this ID for your school. It is not a secret: it shows on your school page and people can search for your school with it. Students and teachers type it to create an account. Only the passwords are secret.</p>
    <div class="row" style="gap:8px;align-items:center"><input class="in grow" readonly value="${esc(id)}" style="font-size:22px;font-weight:800;letter-spacing:2px;text-align:center"><button type="button" class="btn s" data-act="copytxt" data-t="${esc(id)}">Copy</button></div>
    <p class="small muted" style="margin-top:8px"><a href="#" data-act="regenid">Make a new School ID</a> only if you really must. People already in your school are not affected.</p></div>`;
}
acts.setjump = (el) => { const e = document.getElementById(el.dataset.t); if (e) e.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
acts.regenid = async (el, e) => { if (e && e.preventDefault) e.preventDefault(); if (!(await confirmBox({ title: 'Make a new School ID?', msg: 'The old ID stops working right away. Anyone who still needs to join must get the new one.', ok: 'Make new ID' }))) return; await api.rpc('regen_join_id', { p_school: sel.id }); toast('New School ID made'); rerender(); };

addRoute('/admin/settings', async () => {
  const [ss, school] = [await schoolSettings(sel.id, true), await api.from('schools').select('*').eq('id', sel.id).first().catch(() => sel)];
  const s = school || sel;
  const idCard = await schoolIdCard(sel.id);
  const pw = (await api.rpc('school_password_status', { p_school: sel.id }).catch(() => null)) || { student: false, teacher: false };
  const link = location.origin + location.pathname + '#/s/' + s.code;
  return {
    title: 'School settings', wide: true,
    html: `<div class="setpage">${planBanner(sel)}<div class="hero"><small>School admin</small><h2>School settings</h2><p>You decide what your students see and who can join. Every change asks you to confirm first.</p></div>
    <nav class="setnav" aria-label="Jump to a section"><button type="button" data-act="setjump" data-t="set-profile">Profile</button><button type="button" data-act="setjump" data-t="set-access">Privacy</button><button type="button" data-act="setjump" data-t="set-pw">Passwords</button><button type="button" data-act="setjump" data-t="set-see">Students</button><button type="button" data-act="setjump" data-t="set-show">Showcase</button></nav>
    <div class="sec setsec">School</div>
    <form class="card" id="set-profile" data-form="setprofile"><h3>School profile</h3>
      <div class="row" style="gap:14px;align-items:center;margin-bottom:10px"><span id="logobox" class="school-badge" style="width:72px;height:72px;font-size:1.1rem;--h:${badgeHue(s.name)}">${s.logo_path ? '' : esc(s.name.slice(0, 2).toUpperCase())}</span><label class="btn s ghost" style="cursor:pointer">${s.logo_path ? 'Change logo' : 'Add logo'}<input type="file" accept="image/*" id="logofile" hidden></label></div>
      <label class="fld">School name<input class="in" value="${esc(s.name)}" disabled><span class="hint">The name cannot be changed here. <a href="#" data-act="reqopen" data-k="report" data-t="Ask to change the school name" data-h="Tell us the correct name. We will confirm it with your school.">Ask DIVIRO to change it</a>.</span></label>
      <div class="row2" style="margin:0"><label class="fld">Town<input class="in" name="town" maxlength="60" value="${esc(s.town || '')}"></label><label class="fld">State<input class="in" name="state" maxlength="40" value="${esc(s.state || '')}"></label></div>
      <label class="fld">School phone or WhatsApp<span class="hint">Required. Parents and students may call this number.</span><input class="in" name="phone" type="tel" required value="${esc(s.phone || '')}"></label>
      <label class="fld">School email (optional)<input class="in" name="email" type="email" maxlength="120" value="${esc(s.email || '')}"></label>
      <label class="fld">Motto or short welcome (optional)<span class="hint">Shown under your school name. Up to 120 letters.</span><input class="in" name="motto" maxlength="120" value="${esc(ss.motto || '')}"></label>
      <button class="btn" type="submit">Save profile</button></form>

    <div id="set-id">${idCard}</div>
    <div class="sec setsec">Privacy and access</div>
    <form class="card" id="set-access" data-form="setaccess"><h3>Who can find your school</h3>
      ${sw('listed', 'Show my school in the school list', 'Turn off if you do not want strangers to find the school. Students can still open your school with the link below.', ss.listed)}
      <div class="fld"><b>Link for students</b><div class="row"><input class="in grow" readonly value="${esc(link)}"><button type="button" class="btn s" data-act="copytxt" data-t="${esc(link)}">Copy</button></div><span class="hint">Post it on your school WhatsApp group.</span></div>
      <button class="btn" type="submit">Save</button></form>

    <div class="card" id="set-pw"><h3>Passwords</h3><p class="muted small">Two separate passwords. Share each one only with the right people.</p>
      <form data-form="setstudentpw" style="margin-top:10px"><b>Student password</b> <span class="pill ${pw.student ? 'ok' : ''}">${pw.student ? 'Locked: password needed' : 'Not set: anyone can read'}</span>
        <p class="muted small" style="margin:6px 0">Set one to make your school private. Only people who know it can open your Library or create a student account. Give it to your students. Changing it signs everyone out of reading until they type the new one.</p>
        <label class="fld"><input class="in" name="pw" type="text" minlength="6" maxlength="40" autocomplete="off" placeholder="${pw.student ? 'New student password' : 'Choose a student password'}" required></label>
        <div class="row"><button class="btn s" type="submit">${pw.student ? 'Change student password' : 'Lock my school'}</button>${pw.student ? '<button type="button" class="btn s ghost" data-act="rmpw" data-k="student">Make school open again</button>' : ''}</div></form>
      <hr style="border:0;border-top:1px solid var(--line,#e5e7eb);margin:16px 0">
      <form data-form="setteacherpw"><b>Teacher password</b> <span class="pill ${pw.teacher ? 'ok' : ''}">${pw.teacher ? 'Set' : 'Not set'}</span>
        <p class="muted small" style="margin:6px 0">Teachers type your school short name and this password to join and upload to the Library. A teacher can join many schools. When you change it, the old password stops working at once. Teachers already inside lose access at once and must type the new password.</p>
        <label class="fld"><input class="in" name="pw" type="text" minlength="6" maxlength="40" autocomplete="off" placeholder="${pw.teacher ? 'New teacher password' : 'Choose a teacher password'}" required></label>
        <div class="row"><button class="btn s" type="submit">${pw.teacher ? 'Change teacher password' : 'Set teacher password'}</button>${pw.teacher ? '<button type="button" class="btn s ghost" data-act="rmpw" data-k="teacher">Remove it</button>' : ''}</div></form></div>

    <div class="sec setsec">Student experience</div>
    <form class="card" id="set-see" data-form="setsee"><h3>What students see</h3>
      ${sw('show_code', 'Show the school short name', 'The short letters like ' + esc(s.code) + ' appear on the school page and in the school list. Result checking still works either way.', ss.show_code)}
      ${sw('show_id', 'Show the School ID', 'Everyone can see your School ID on the school page and in the school list. Turn off to hide it. You will still see it here, and people can still join with it.', ss.show_id !== false)}
      ${sw('show_contact', 'Show the school phone number', 'Students and visitors see your phone or WhatsApp on the school page.', ss.show_contact)}
      <div class="row2" style="margin:12px 0 0"><label class="fld">Current session${sessionSelect('session', ss.session || '', { blank: 'Not set' })}</label><label class="fld">Current term<select class="in" name="term"><option value="">Not set</option>${TERMS.map((x) => `<option ${ss.term === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <p class="muted small">Your session and term appear on the school page and are chosen by default when a teacher uploads to the Library. It has nothing to do with your payment dates, so change it whenever a new term starts.</p>
      ${sw('push_on_upload', 'Tell students about new uploads', 'The box "Tell students on their phones" starts ticked when a teacher uploads to the Library.', ss.push_on_upload)}
      <button class="btn" type="submit">Save</button></form>

    <form class="card" id="set-show" data-form="setshow"><h3>Showcase</h3>
      ${sw('showcase_on', 'Students can share in Showcase', 'Turn off to stop new posts. Posts already there stay visible.', ss.showcase_on)}
      ${sw('showcase_comments', 'Students can comment', 'Turn off to stop new comments.', ss.showcase_comments)}
      <label class="fld">Who sees new posts, by default<select class="in" name="showcase_audience"><option value="public" ${ss.showcase_audience !== 'school' ? 'selected' : ''}>Everyone on DIVIRO (public)</option><option value="school" ${ss.showcase_audience === 'school' ? 'selected' : ''}>Only people of my school</option></select></label>
      <p class="muted small">Students can change this on each post, unless you lock it below.</p>
      ${sw('showcase_lock', 'Keep every post inside my school', 'Students cannot post publicly. Turning this on also makes your existing posts school-only.', ss.showcase_lock)}
      <p class="muted small">You can always remove any post from <a href="#/admin/showcase">Showcase review</a>.</p>
      <button class="btn" type="submit">Save</button></form>

    <div class="card"><h3>More</h3><div class="row" style="flex-wrap:wrap;gap:8px"><a class="btn s ghost" href="#/admin/gallery">School pictures</a><a class="btn s ghost" href="#/admin/team">Teachers and students</a><a class="btn s ghost" href="#/admin/plan">Plan, storage and export</a><a class="btn s ghost" href="#/admin/notices">Notices</a></div></div></div>`,
    after() { const f = $('#logofile'); if (f) f.addEventListener('change', onLogo); showLogo(s.logo_path); },
  };
}, { need: 'admin' });

function showLogo(path) {
  const b = $('#logobox'); if (!b || !path) return;
  b.dataset.logoPath = path;
  const put = (url) => {
    if (!b.isConnected || b.dataset.logoPath !== path) return;
    let img = b.querySelector('img');
    if (!img) { img = document.createElement('img'); img.alt = ''; b.replaceChildren(img); }
    img.src = url;
  };
  api.schoolLogoUrl(path, put).then(put).catch(() => {});
}
async function onLogo(e) {
  const inp = e.target; let file = inp.files[0]; if (!file) return;
  try {
    if (!/^image\//.test(file.type)) throw new Error('Please choose a picture.');
    file = await logoEditor(file); if (!file) { inp.value = ''; return; }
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
forms.setaccess = async (f) => {
  if (!(await sure('Save who can find your school?', f.elements.listed.checked ? 'Your school shows in the school list.' : 'Your school will be hidden from the school list.'))) return;
  await saveSettings({ listed: f.elements.listed.checked }); toast('Saved'); rerender();
};
forms.setsee = async (f, d) => {
  if (!(await sure('Save what students see?', 'This changes the school page for everyone.'))) return;
  await saveSettings({ show_code: f.elements.show_code.checked, show_id: f.elements.show_id.checked, show_contact: f.elements.show_contact.checked, session: readSession(d, 'session') || null, term: d.term || null, push_on_upload: f.elements.push_on_upload.checked }); toast('Saved'); rerender();
};
forms.setshow = async (f) => {
  if (!(await sure('Save Showcase rules?', 'The new rules apply straight away.'))) return;
  await saveSettings({ showcase_on: f.elements.showcase_on.checked, showcase_comments: f.elements.showcase_comments.checked, showcase_audience: f.elements.showcase_audience.value === 'school' ? 'school' : 'public', showcase_lock: f.elements.showcase_lock.checked }); toast('Saved'); rerender();
};
const setPw = async (kind, pw, msg) => { await api.rpc('set_school_password', { p_school: sel.id, p_kind: kind, p_password: pw }); toast(msg); rerender(); };
forms.setstudentpw = async (f, d) => {
  if (!(await confirmBox({ title: 'Save the student password?', msg: 'Only people with this password can open your Library. Everyone who already unlocked the school must type the new password.', ok: 'Save password' }))) return;
  await setPw('student', d.pw.trim(), 'Your school is locked');
};
forms.setteacherpw = async (f, d) => {
  if (!(await confirmBox({ title: 'Save the teacher password?', msg: 'Every teacher of your school loses access at once. They must type the new password to teach here again. Tell them the new one.', ok: 'Save password' }))) return;
  await setPw('teacher', d.pw.trim(), 'Teacher password saved');
};
acts.rmpw = async (el) => {
  const st = el.dataset.k === 'student';
  if (!(await confirmBox({ title: st ? 'Open the school again?' : 'Remove the teacher password?', msg: st ? 'Anyone will be able to open your Library without a password.' : 'No new teacher can join with a password until you set one (invite links still work).', ok: 'Yes, remove', danger: true }))) return;
  await setPw(el.dataset.k, '', st ? 'School is open again' : 'Teacher password removed');
};
void setSel; void copyText;
