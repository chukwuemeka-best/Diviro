// Sign in, sign up, joining a school, school registration, account and legal pages.
import * as api from './api.js';
import { rateBox } from './extras.js';
import { fillPushBox } from './push.js';
import { addRoute, go, me, sel, setSel, clearSel, loadMe, afterLogin, homePath, rerender } from './core.js';
import { esc, ic, logoMark, acts, forms, toast, confirmBox, lsGet, lsSet, debounce, $, $$, sheet, closeSheet } from './ui.js';
import { CFG } from './config.js';

const phoneOk = (p) => /^\+?[\d\s-]{10,16}$/.test(String(p || '').trim()) && String(p).replace(/\D/g, '').length >= 10;
const fld = (label, name, o = {}) => `<label class="fld">${esc(label)}${o.hint ? `<span class="hint">${esc(o.hint)}</span>` : ''}<input class="in" name="${name}" type="${o.type || 'text'}" ${o.req === false ? '' : 'required'} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.val ? `value="${esc(o.val)}"` : ''} ${o.auto ? `autocomplete="${o.auto}"` : ''} ${o.attrs || ''}></label>`;
const authPage = (inner) => ({ full: true, html: `<div class="authwrap"><div class="authbox"><a class="brand" href="#/about" style="text-decoration:none;color:inherit">${logoMark(36)}DIVIRO</a>${inner}</div></div>` });
const GOOGLE = `<button type="button" class="btn gbtn block" data-act="google"><svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 019.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 000 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>Continue with Google</button><div class="or">or use your email</div>`;
acts.google = () => api.googleSignIn();

// ----- sign in -----
addRoute('/signin', async () => authPage(`<h2>Welcome back</h2><p class="muted">Sign in to your DIVIRO account.</p>${GOOGLE}<form data-form="signin">${fld('Email', 'email', { type: 'email', auto: 'email' })}${fld('Password', 'password', { type: 'password', auto: 'current-password' })}<button class="btn block" type="submit">Sign in</button></form><p class="center small" style="margin-top:14px"><a href="#/reset">Forgot your password?</a> · <a href="#/linkin">Email me a sign-in link</a></p><p class="center small">New here? <a href="#/signup">Create an account</a> · <a href="#/schools">Just read notes</a></p>`), { full: true });
forms.signin = async (f, d) => {
  await api.signIn(d.email.trim(), d.password);
  await loadMe();
  const next = lsGet('next'); lsSet('next', null);
  if (me.user && !me.profile && !me.owner) { go(next && /^\/onboard/.test(next) ? next : '/onboard'); return; }
  go(next && !/^\/(signin|signup)/.test(next) ? next : homePath());
};
// ----- sign up -----
addRoute('/signup', async ({ query }) => {
  const as = query.as || 'student'; lsSet('as', as);
  const t = { school: 'Register your school', teacher: 'Create your teacher account', student: 'Create your account' }[as] || 'Create your account';
  return authPage(`<h2>${t}</h2><p class="muted">${as === 'school' ? 'First create your own login. Next you add your school.' : 'Your account belongs to one school. You can delete it any time.'}</p>${GOOGLE}<form data-form="signup">${fld('Full name', 'name', { auto: 'name' })}${fld('Phone or WhatsApp number', 'phone', { type: 'tel', auto: 'tel', ph: '0803 000 0000', hint: 'Needed for every account.' })}${fld('Email', 'email', { type: 'email', auto: 'email' })}${fld('Password', 'password', { type: 'password', auto: 'new-password', attrs: 'minlength="6"', hint: 'At least 6 characters.' })}<button class="btn block" type="submit">Create account</button></form><p class="center small" style="margin-top:14px">Already have an account? <a href="#/signin">Sign in</a></p>`);
}, { full: true });
forms.signup = async (f, d) => {
  if (!phoneOk(d.phone)) throw new Error('Please enter a valid phone number (at least 10 digits).');
  const r = await api.signUp(d.email.trim(), d.password, { full_name: d.name.trim(), phone: d.phone.trim() });
  if (r.signedIn) { await afterLogin(); return; }
  $('.authbox').innerHTML = `<div class="center" style="padding:10px 0">${logoMark(48)}<h2>Check your email</h2><p class="muted">We sent a link to <b>${esc(d.email)}</b>.</p><ol class="small" style="text-align:left;margin:12px auto;max-width:300px;line-height:1.7"><li>Open your email app (Gmail, Yahoo, Outlook or any other).</li><li>Find the message from DIVIRO.</li><li>Tap the link inside. Your account starts working.</li></ol><a class="btn block" href="#/signin" style="margin-top:10px">I tapped the link, sign in</a><button class="btn ghost block" style="margin-top:8px" data-act="resendconfirm" data-e="${esc(d.email)}">Send the email again</button><p class="small muted" style="margin-top:12px">Nothing there? Check Spam or Promotions, and wait a minute or two.</p></div>`;
};
acts.resendconfirm = async (el) => { await api.resendSignup(el.dataset.e); toast('Sent again. Check your email.'); };
addRoute('/linkin', async () => authPage(`<h2>Sign in with a link</h2><p class="muted">Type your email. We send you a link. Open your email app (Gmail, Yahoo or any other), tap the link and you are signed in. No password needed.</p><form data-form="linkin">${fld('Email', 'email', { type: 'email', auto: 'email' })}<button class="btn block" type="submit">Send me the link</button></form><p class="center small" style="margin-top:14px"><a href="#/signin">Back to sign in</a></p>`), { full: true });
forms.linkin = async (f, d) => { await api.magicLink(d.email.trim()); $('.authbox').innerHTML = `<div class="center" style="padding:10px 0">${logoMark(48)}<h2>Check your email</h2><p class="muted">We sent a sign-in link to <b>${esc(d.email)}</b>. Open your email app (Gmail, Yahoo or any other) and tap the link there.</p><p class="small muted">Nothing there? Check Spam. If you have no account yet, <a href="#/signup">create one</a>.</p></div>`; };
// ----- password reset -----
addRoute('/reset', async () => authPage(`<h2>Reset password</h2><p class="muted">We will email you a link.</p><form data-form="reset">${fld('Email', 'email', { type: 'email' })}<button class="btn block" type="submit">Send link</button></form><p class="center small" style="margin-top:14px"><a href="#/signin">Back to sign in</a></p>`), { full: true });
forms.reset = async (f, d) => { await api.sendReset(d.email.trim()); toast('If this email has an account, a link is on its way.'); };
addRoute('/newpass', async () => authPage(`<h2>Choose a new password</h2><form data-form="newpass">${fld('New password', 'password', { type: 'password', auto: 'new-password', attrs: 'minlength="6"' })}<button class="btn block" type="submit">Save password</button></form>`), { full: true, need: 'auth' });
forms.newpass = async (f, d) => { await api.setPassword(d.password); toast('Password changed'); await afterLogin(); };

// ----- find a school -----
let schoolCache = null;
async function allSchools() { if (!schoolCache) schoolCache = await api.from('schools').select('id,name,code,town,state,type,logo_path').eq('status', 'active').order('name').limit(1000); return schoolCache; }
const schoolRow = (s) => `<button class="li" style="width:100%;background:none;border:0;text-align:left;cursor:pointer;font:inherit;color:inherit" data-act="pickschool" data-id="${esc(s.id)}"><span class="ava">${esc(s.name.slice(0, 2).toUpperCase())}</span><span class="grow"><b>${esc(s.name)}</b><br><small class="muted">${esc([s.town, s.state].filter(Boolean).join(', '))} · ${esc(s.code)}</small></span>${ic('check', 18)}</button>`;
addRoute('/schools', async () => {
  const list = await allSchools().catch(() => []);
  return {
    title: 'Find your school', html: `<div class="hero"><small>Welcome</small><h2>Find your school</h2><p>Pick your school to read its notes. No account needed.</p></div>
    <input class="in" id="sq" placeholder="Search by school name, town or code" autocomplete="off" style="margin-bottom:12px"><div class="card" id="slist">${list.length ? list.map(schoolRow).join('') : `<div class="empty">${ic('search', 32)}<p>No school is open yet.</p></div>`}</div>
    <div class="card"><h4>Is your school not here?</h4><p class="muted small">Ask your principal to register it. It takes two minutes.</p><a class="btn soft s" href="#/signup?as=school">Register a school</a> <button class="btn ghost s" data-act="reqopen" data-k="register" data-t="Ask us to add your school" data-h="Tell us the school name, town and a phone number. We will contact the principal.">Ask us to contact my school</button> <a class="btn ghost s" href="#/results">Check my result</a></div>`,
    after() { const q = $('#sq'); q.addEventListener('input', debounce(() => { const v = q.value.trim().toLowerCase(); const r = list.filter((s) => !v || (s.name + ' ' + (s.town || '') + ' ' + (s.state || '') + ' ' + s.code).toLowerCase().includes(v)); $('#slist').innerHTML = r.length ? r.map(schoolRow).join('') : '<div class="empty">No school found.</div>'; }, 120)); },
  };
});
acts.pickschool = async (el) => { const s = (await allSchools()).find((x) => x.id === el.dataset.id); if (!s) return; const full = await api.from('schools').select('*').eq('id', s.id).first(); setSel(full || s); go('/home'); };
addRoute('/s/:code', async ({ params }) => {
  const s = await api.from('schools').select('*').eq('code', params.code.toUpperCase()).eq('status', 'active').first();
  if (!s) return { title: 'School', html: `<div class="empty">${ic('search', 34)}<h3>We could not find this school</h3><p class="muted">Check the link with your school.</p><a class="btn" href="#/schools">Find my school</a></div>` };
  setSel(s); return { redirect: '/home' };
}, { full: false });

// ----- onboarding: after sign-in, the account must belong to a school -----
addRoute('/onboard', async ({ query }) => {
  if (me.profile) return { redirect: homePath() };
  const m = query.m || '';
  const meta = (me.user && me.user.user_metadata) || {};
  const name = meta.full_name || meta.name || ''; const phone = meta.phone || '';
  const intro = `<div class="hero"><small>One last step</small><h2>Where do you belong?</h2><p>Your account is linked to one school.</p></div>`;
  if (!m) {
    const first = lsGet('as') === 'school' ? 'school' : lsGet('as') === 'teacher' ? 'teacher' : '';
    return {
      title: 'Welcome', html: `${intro}<div class="card link" data-act="ob" data-m="student"><div class="row"><span class="ava">${ic('user', 20)}</span><div class="grow"><h4>I am a student</h4><p class="muted small">Join your school to post projects and comment.</p></div></div></div>
      <div class="card link" data-act="ob" data-m="teacher"><div class="row"><span class="ava">${ic('book', 20)}</span><div class="grow"><h4>I am a teacher</h4><p class="muted small">Your school gives you an invite code.</p></div></div></div>
      <div class="card link" data-act="ob" data-m="school"><div class="row"><span class="ava">${ic('home', 20)}</span><div class="grow"><h4>I want to register my school</h4><p class="muted small">You become the school admin.</p></div></div></div>${first ? `<script></script>` : ''}`,
    };
  }
  const needPhone = !phoneOk(phone);
  const common = `${fld('Your full name', 'name', { val: name, auto: 'name' })}${fld('Phone or WhatsApp number', 'phone', { type: 'tel', val: phone, auto: 'tel', ph: '0803 000 0000' })}`;
  if (m === 'student') {
    const list = await allSchools().catch(() => []);
    return {
      title: 'Join your school', html: `${intro}<form class="card" data-form="joinstudent"><h3>I am a student</h3>${common}<label class="fld">Your school<select class="in" name="school" required><option value="">Choose your school</option>${list.map((s) => `<option value="${esc(s.id)}"${sel && sel.id === s.id ? ' selected' : ''}>${esc(s.name)} (${esc(s.town || s.state || s.code)})</option>`).join('')}</select></label><button class="btn block" type="submit">Join school</button><p class="small muted center" style="margin-top:10px"><a href="#/onboard">Back</a></p></form>`,
    };
  }
  if (m === 'teacher') {
    return { title: 'Teacher sign-up', html: `${intro}<form class="card" data-form="jointeacher"><h3>I am a teacher</h3>${common}${fld('School code', 'code', { ph: 'e.g. BHS', val: query.code || '', attrs: 'style="text-transform:uppercase"' })}${fld('Invite code from your school admin', 'invite', { val: query.invite || '' })}<button class="btn block" type="submit">Join as teacher</button><p class="small muted center" style="margin-top:10px"><a href="#/onboard">Back</a></p></form>` };
  }
  const guess = (n) => (n.match(/[A-Za-z]+/g) || []).filter((w) => !/^(of|the|and|school|schools)$/i.test(w)).map((w) => w[0]).join('').toUpperCase().slice(0, 5);
  return {
    title: 'Register your school', html: `${intro}<form class="card" data-form="regschool"><h3>Register your school</h3>
    <div class="row2" style="margin:0"><label class="fld">School type<select class="in" name="type" required><option value="">Choose</option><option value="secondary">Secondary</option><option value="primary">Primary</option></select></label>${fld('School code', 'code', { ph: 'BHS', hint: '2-6 letters. Student numbers start with it.', attrs: 'maxlength="6" style="text-transform:uppercase"' })}</div>
    ${fld('School name', 'sname', { auto: 'organization' })}<div class="row2" style="margin:0">${fld('Town', 'town')}${fld('State', 'state')}</div>
    ${fld('School phone or WhatsApp', 'sphone', { type: 'tel', hint: 'Students and parents see this.' })}${fld('School email', 'semail', { type: 'email', val: (me.user && me.user.email) || '' })}
    <h4 style="margin:8px 0">You, the admin</h4>${common}
    <button class="btn block" type="submit">Register school</button><p class="small muted center" style="margin-top:10px">After you register, DIVIRO activates your school once your first payment is confirmed. <a href="#/onboard">Back</a></p></form>`,
    after() { const n = $('input[name=sname]'), c = $('input[name=code]'); n.addEventListener('input', () => { if (!c.dataset.touched) c.value = guess(n.value); }); c.addEventListener('input', () => { c.dataset.touched = 1; c.value = c.value.toUpperCase().replace(/[^A-Z]/g, ''); }); },
  };
}, { need: 'auth', full: false });
acts.ob = (el) => go('/onboard?m=' + el.dataset.m);
const checkId = (d) => { if (d.name.trim().length < 2) throw new Error('Please enter your full name.'); if (!phoneOk(d.phone)) throw new Error('Please enter a valid phone number (at least 10 digits).'); };
forms.joinstudent = async (f, d) => { checkId(d); if (!d.school) throw new Error('Choose your school.'); await api.rpc('join_school', { p_school: d.school, p_name: d.name.trim(), p_phone: d.phone.trim(), p_invite: null }); toast('Welcome!'); await afterLogin(); };
forms.jointeacher = async (f, d) => {
  checkId(d);
  const s = await api.from('schools').select('id,name').eq('code', d.code.trim().toUpperCase()).first();
  if (!s) throw new Error('We could not find a school with that code.');
  await api.rpc('join_school', { p_school: s.id, p_name: d.name.trim(), p_phone: d.phone.trim(), p_invite: d.invite.trim() });
  toast('Welcome, teacher!'); await afterLogin();
};
forms.regschool = async (f, d) => {
  checkId(d);
  if (!phoneOk(d.sphone)) throw new Error('Please enter the school phone number.');
  if (!/^[A-Za-z]{2,6}$/.test(d.code)) throw new Error('The school code must be 2 to 6 letters.');
  await api.rpc('register_school', { p_code: d.code.toUpperCase(), p_name: d.sname.trim(), p_type: d.type, p_town: d.town.trim(), p_state: d.state.trim(), p_phone: d.sphone.trim(), p_email: d.semail.trim() || null, p_admin_name: d.name.trim(), p_admin_phone: d.phone.trim() });
  toast('School registered'); await afterLogin();
};

// ----- account -----
const TS = [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Huge']];
export function applyPrefs() {
  document.documentElement.dataset.ts = lsGet('ts', 'm'); document.body.classList.toggle('eye', !!lsGet('eye', false));
}
addRoute('/account', async () => {
  const ts = lsGet('ts', 'm'), eye = !!lsGet('eye', false);
  const prefs = `<div class="sec">Notifications</div><div class="card" id="pushbox"></div><div class="sec">Comfort</div><div class="card"><b>Text size</b><div class="chips" style="margin-top:8px">${TS.map(([k, l]) => `<button class="chip${ts === k ? ' on' : ''}" data-act="ts" data-v="${k}">${l}</button>`).join('')}</div><label class="sw"><span><b>Eye comfort</b><br><small class="muted">A warm tint that is gentler on the eyes.</small></span><input type="checkbox" id="eye" ${eye ? 'checked' : ''}></label></div>`;
  const tail = `${rateBox()}<div class="sec">Help</div><div class="card"><button class="btn ghost s" data-act="reqopen" data-k="report" data-t="Report a problem" data-h="Tell us what went wrong. We read every message.">Report a problem or send feedback</button></div><div class="sec">App storage</div><div class="card"><p class="muted small">Clear DIVIRO's saved school selection, preferences, offline notes and app cache on this device. You will stay signed in. This does not affect other websites in Chrome or delete anything from your DIVIRO account.</p><button class="btn ghost s" data-act="clearappdata">Clear saved app data</button></div><p class="center small muted" style="margin-top:20px">${CFG.SUPPORT_EMAIL || CFG.SUPPORT_PHONE ? 'Help: ' + esc([CFG.SUPPORT_EMAIL, CFG.SUPPORT_PHONE, CFG.SUPPORT_WHATSAPP ? 'WhatsApp ' + CFG.SUPPORT_WHATSAPP : ''].filter(Boolean).join(' · ')) + '<br>' : ''}<a href="#/legal/privacy">Privacy</a> · <a href="#/legal/terms">Terms</a> · <a href="#/diagnose">Check connection</a></p>`;
  const after = () => { fillPushBox(); const e = $('#eye'); if (e) e.addEventListener('change', () => { lsSet('eye', e.checked); applyPrefs(); }); };
  if (!me.user) return { title: 'Account', html: `<div class="card"><h3>You are reading as a guest</h3><p class="muted">${sel ? 'School: <b>' + esc(sel.name) + '</b>. ' : ''}Reading needs no account. An account lets you post projects and comment.</p><div class="row"><a class="btn" href="#/signin">Sign in</a><a class="btn ghost" href="#/signup">Create account</a><a class="btn ghost" href="#/schools">Change school</a></div></div>${prefs}${tail}`, after };
  const p = me.profile;
  return {
    title: 'Account', after, html: `<div class="card"><div class="row"><span class="ava" style="width:56px;height:56px;font-size:1.1rem">${esc((p ? p.full_name : me.user.email).slice(0, 2).toUpperCase())}</span><div class="grow"><h3>${esc(p ? p.full_name : me.user.email)}</h3><small class="muted">${esc(me.user.email)}</small><br>${p ? `<span class="pill">${esc(p.role)}</span> ` : ''}${me.owner ? '<span class="pill ok">DIVIRO owner</span>' : ''}${me.school ? `<br><small class="muted">${esc(me.school.name)}</small>` : ''}</div></div></div>
    ${p ? `<div class="sec">My details</div><form class="card" data-form="profile">${fld('Full name', 'name', { val: p.full_name })}${fld('Phone or WhatsApp', 'phone', { type: 'tel', val: p.phone })}<button class="btn s" type="submit">Save</button></form>` : `<div class="banner warn">${ic('alert')}<div>Your account does not belong to a school yet. <a href="#/onboard">Choose your school</a></div></div>`}
    <div class="sec">Password</div><form class="card" data-form="pw">${fld('New password', 'password', { type: 'password', auto: 'new-password', attrs: 'minlength="6"' })}<button class="btn s ghost" type="submit">Change password</button></form>
    ${prefs}${tail}<div class="sec">Sign out or delete</div><div class="card"><div class="row"><button class="btn ghost" data-act="signout">${ic('logout', 18)} Sign out</button><button class="btn danger" data-act="delacct">${ic('trash', 18)} Delete my account</button></div><p class="muted small" style="margin-top:10px">Deleting removes your login, your details and your Showcase posts for good.</p></div>`,
  };
});
acts.ts = (el) => { lsSet('ts', el.dataset.v); applyPrefs(); rerender(); };
acts.clearappdata = async () => {
  const ok = await confirmBox({
    title: 'Clear saved DIVIRO app data?',
    msg: 'This removes the saved school selection, app preferences, offline notes and DIVIRO app cache from this device. You will stay signed in. It does not delete your DIVIRO account, school records, results or payments, and it does not affect other websites in Chrome.',
    ok: 'Clear app data',
    danger: true,
    typeWord: 'CLEAR',
  });
  if (!ok) return;
  clearSel();
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('diviro.') && key !== 'diviro.device') localStorage.removeItem(key);
    }
  } catch (_) { /* storage may be unavailable */ }
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key === 'diviro-files' || key.startsWith('diviro-shell-')).map((key) => caches.delete(key)));
  }
  toast('Saved DIVIRO app data cleared. Reloading…');
  location.hash = '#/';
  location.reload();
};
acts.signout = async () => { await api.signOut(); await loadMe(); toast('Signed out'); go(sel ? '/home' : '/'); };
forms.profile = async (f, d) => { checkId(d); await api.from('profiles').update({ full_name: d.name.trim(), phone: d.phone.trim() }).eq('id', me.user.id); await loadMe(); toast('Saved'); rerender(); };
forms.pw = async (f, d) => { await api.setPassword(d.password); f.reset(); toast('Password changed'); };
acts.delacct = async () => {
  const ok = await confirmBox({ title: 'Delete your account?', msg: 'This removes your login, your details and your Showcase posts. It cannot be undone.', ok: 'Delete my account', danger: true, typeWord: 'DELETE' });
  if (!ok) return;
  await api.rpc('delete_my_account'); await api.signOut(); await loadMe(); clearSel(); toast('Your account was deleted'); go('/');
};

// ----- legal -----
const LEGAL = {
  privacy: ['Privacy', `<p><b>What we keep.</b> For a school: its name, contact details, notes, notices, library items, results, payments. For teachers and students with an account: name, phone, email and what they post. Readers without an account are not tracked; we only count how many times a note is opened.</p><p><b>Student results.</b> A student sees only their own result, using school code, student number and a private PIN. PINs are stored scrambled, so even DIVIRO cannot read them. Schools cannot see the names of students who only read notes.</p><p><b>Children.</b> Schools are responsible for having permission to publish their students' results and posts. Parents may ask the school to remove a post at any time.</p><p><b>Deleting your data.</b> Anyone with an account can delete it from the Account page. This removes their login, details and posts. A school can export all of its data at any time.</p><p><b>Who sees it.</b> Only the school, the student themselves and DIVIRO staff who run the service. We do not sell data and we show no adverts.</p>`],
  terms: ['Terms of service', `<p><b>The service.</b> DIVIRO lets schools share notes, notices, a library, Showcase posts and exam results with their students.</p><p><b>Price.</b> Secondary schools pay ₦90,000 a year (₦30,000 a term). Primary schools pay ₦60,000 a year (₦20,000 a term). There is no registration fee and there are no hidden fees. Extra storage is ₦6,000 per 1 GB a year. The price may change at renewal, with notice.</p><p><b>When a plan ends.</b> Your school has 14 days to renew. After that, for 90 more days, everything can still be read but nothing new can be uploaded or posted. After that the school is archived. An archived school can be restored if you renew within about 12 months; after that its data may be deleted.</p><p><b>Your data belongs to you.</b> At any time, and for 90 days after your plan ends, the school admin can export all of the school's data from the Plan page. We keep one yearly cycle: results and notes from past years stay in your school and can be exported.</p><p><b>What schools post.</b> Schools and students are responsible for what they upload. Library items are posted at the poster's own risk; DIVIRO takes no responsibility for copyrighted material posted by others. Admins can remove anything from their school. DIVIRO may remove content that breaks the law or harms children.</p><p><b>Results.</b> Schools are responsible for the accuracy of the results they publish. DIVIRO lets a school hide or delete published results at any time.</p><p><b>Payments.</b> Payments are made online by Paystack. A plan starts when the payment is confirmed.</p>`],
};
addRoute('/legal/:k', async ({ params }) => { const l = LEGAL[params.k]; if (!l) return { redirect: '/' }; return { title: l[0], html: `<div class="card"><h2>${l[0]}</h2><p class="muted small">Plain-language summary. Last updated December 2026.</p>${l[1]}</div>` }; });

// ----- connection check (for the owner when setting up) -----
addRoute('/diagnose', async () => ({ title: 'Connection check', html: `<div class="card"><h3>Connection check</h3><p class="muted small">Shows whether each part of DIVIRO is working from this device.</p><div id="dg"><div class="skel"></div></div><button class="btn s" data-act="dgrun">Run again</button></div>`, after: runDiag }));
acts.dgrun = () => runDiag();
async function runDiag() {
  const out = []; const T = async (n, f) => { try { const r = await f(); out.push([n, true, r || '']); } catch (e) { out.push([n, false, e.message]); } };
  await T('Internet', async () => { if (!navigator.onLine) throw new Error('Offline'); });
  await T('Database', async () => { await api.rpc('ping'); });
  await T('Schools readable', async () => (await api.from('schools').select('id').eq('status', 'active').count()) + ' open schools');
  await T('Signed in', async () => { if (!me.user) throw new Error('Not signed in (fine for guests)'); return me.user.email; });
  await T('File storage', async () => { try { await api.fn('file-url', { path: 'sb/s/00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000000/x.txt' }); } catch (e) { if (/not set up/i.test(e.message)) throw new Error('Not set up yet'); if (/not available/i.test(e.message)) return 'Working'; throw e; } return 'Working'; });
  await T('Online payment', async () => { try { await api.fn('paystack-init', { school_id: '00000000-0000-0000-0000-000000000000', purpose: 'term' }); } catch (e) { if (/not set up/i.test(e.message)) throw new Error('Not set up yet (Paystack key missing)'); if (/sign in/i.test(e.message)) return 'Reachable'; return 'Reachable'; } return 'Reachable'; });
  const el = $('#dg'); if (el) el.innerHTML = out.map(([n, ok, m]) => `<div class="li"><span class="pill ${ok ? 'ok' : 'bad'}">${ok ? 'OK' : 'Problem'}</span><span class="grow"><b>${esc(n)}</b>${m ? `<br><small class="muted">${esc(m)}</small>` : ''}</span></div>`).join('');
}
