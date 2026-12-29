// Sign in, sign up, joining a school, school registration, account and legal pages.
import * as api from './api.js';
import { rateBox } from './extras.js';
import { fillPushBox } from './push.js';
import { addRoute, go, me, sel, setSel, clearSel, loadMe, afterLogin, needsName, homePath, rerender } from './core.js';
import { publicRules } from './settings.js';
import { hydrateLogos } from './store.js';
import { myAvatar, setAvatarFile, cacheAvatarUrl, esc, ic, logoMark, vbadge, badgeHue, acts, forms, toast, confirmBox, lsGet, lsSet, debounce, $, $$, sheet, closeSheet } from './ui.js';
import { CFG } from './config.js';
import { mountGoogle } from './google.js';
import { applyPrefs as applyAll, comfortHtml } from './prefs.js';

const phoneOk = (p) => /^\+?[\d\s-]{10,16}$/.test(String(p || '').trim()) && String(p).replace(/\D/g, '').length >= 10;
const likeEsc = (v) => String(v || '').trim().replace(/[\\%_]/g, '\\$&');
const fld = (label, name, o = {}) => `<label class="fld">${esc(label)}${o.hint ? `<span class="hint">${esc(o.hint)}</span>` : ''}<input class="in" name="${name}" type="${o.type || 'text'}" ${o.req === false ? '' : 'required'} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.val ? `value="${esc(o.val)}"` : ''} ${o.auto ? `autocomplete="${o.auto}"` : ''} ${o.attrs || ''}></label>`;
const authPage = (inner) => ({ full: true, after: () => mountGoogle(googleGate), html: `<div class="authwrap"><div class="authbox"><a class="brand" href="#/about" style="text-decoration:none;color:inherit">${logoMark(36)}DIVIRO</a>${inner}</div></div>` });
const GOOGLE = `<div id="gslot"><button type="button" class="btn gbtn block" data-act="google" data-old disabled style="opacity:.55"><svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 019.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 000 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>Continue with Google</button><div class="or">or use your email</div></div>`;
// Google gives us the name; DIVIRO makes the username itself, so nothing is needed before continuing.
const googleGate = () => true;
acts.google = () => { if (googleGate()) api.googleSignIn(); };

// ----- sign in -----
addRoute('/signin', async () => authPage(`<h2>Welcome back</h2><p class="muted">Sign in to your DIVIRO account.</p>${GOOGLE}<form data-form="signin">${fld('Email', 'email', { type: 'email', auto: 'email' })}${fld('Password', 'password', { type: 'password', auto: 'current-password' })}<button class="btn block" type="submit">Sign in</button></form><p class="center small" style="margin-top:14px"><a href="#/reset">Forgot your password?</a> · <a href="#/linkin">Email me a sign-in link</a></p><p class="center small">New here? <a href="#/signup">Create an account</a> · <a href="#/schools">Just open the Library</a></p>`), { full: true });
forms.signin = async (f, d) => {
  await api.signIn(d.email.trim(), d.password);
  await loadMe();
  const next = lsGet('next'); lsSet('next', null);
  if (needsName()) { go('/onboard'); return; }
  go(next && !/^\/(signin|signup)/.test(next) ? next : homePath());
};
// DIVIRO makes the username (e.g. ada_lovelace, or ada_lovelace482 if taken). The person only types their name.
async function autoUsername(name) {
  const words = String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || [];
  let base = (words.length > 1 ? words[0] + '_' + words[words.length - 1] : words[0] || 'user').slice(0, 14);
  if (base.length < 3) base = (base + 'user').slice(0, 14);
  for (let i = 0; i < 8; i++) {
    const cand = i === 0 ? base : base + String(Math.floor(100 + Math.random() * 9000 * (i > 4 ? 10 : 1))).slice(0, 4);
    try { if (await api.rpc('username_free', { p_name: cand })) return cand; } catch (_) { break; }
  }
  return (base.slice(0, 10) + Date.now().toString().slice(-6)).slice(0, 20);
}
// ----- sign up -----
addRoute('/signup', async () => {
  const page = authPage(`<h2>Create your DIVIRO account</h2><p class="muted">Type your name, or just continue with Google. DIVIRO gives you a username. After signing up, you will choose whether you are a student, teacher or school administrator.</p>${GOOGLE}<p class="small muted" style="margin:10px 0 0">By continuing you agree to the <a href="/terms.html" target="_blank" rel="noopener">Terms</a> and <a href="/privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</p><form data-form="signup">${fld('Full name', 'name', { auto: 'name' })}${fld('Email', 'email', { type: 'email', auto: 'email' })}${fld('Password', 'password', { type: 'password', auto: 'new-password', attrs: 'minlength="6"', hint: 'At least 6 characters.' })}<label class="row" style="margin:4px 0 14px"><input type="checkbox" name="agree" required><span class="small">I agree to the <a href="/terms.html" target="_blank" rel="noopener">Terms</a> and <a href="/privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label><button class="btn block" type="submit">Create account</button></form><p class="center small" style="margin-top:14px">Already have an account? <a href="#/signin">Sign in</a></p>`);
  page.after = () => { bindChecks(); mountGoogle(googleGate); };
  return page;
}, { full: true });
forms.signup = async (f, d) => {
  if (!d.agree) throw new Error('Please tick the box to agree to the Terms and Privacy Policy.');
  if (d.name.trim().length < 2) throw new Error('Please enter your full name.');
  const uname = await autoUsername(d.name);
  lsSet('signupDraft', { email: d.email.trim().toLowerCase(), full_name: d.name.trim(), username: uname });
  const r = await api.signUp(d.email.trim(), d.password, { full_name: d.name.trim(), username: uname });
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
async function allSchools() { if (!schoolCache) { const [rows, rules, sites, htmls] = await Promise.all([api.from('schools').select('id,name,code,join_id,town,state,type,logo_path,verified').eq('status', 'active').order('name').limit(1000), publicRules(), api.from('school_websites').select('school_id,external_url').limit(1000).catch(() => []), api.from('school_website_files').select('school_id').eq('asset_type', 'html').limit(1000).catch(() => [])]);
    const siteOf = {}; const hasHtml = new Set((htmls || []).map((h) => h.school_id)); (sites || []).forEach((w) => { if (w.external_url || hasHtml.has(w.school_id)) siteOf[w.school_id] = { url: w.external_url || '', html: hasHtml.has(w.school_id) }; }); schoolCache = rows.filter((x) => !(rules[x.id] && rules[x.id].listed === false)).map((x) => ({ ...x, hideCode: !!(rules[x.id] && rules[x.id].show_code === false), hideId: !!(rules[x.id] && rules[x.id].show_id === false), site: siteOf[x.id] || null })); } return schoolCache; }
const schoolRow = (s) => { const place = [s.town, s.state].filter(Boolean).join(', '); const chips = [s.hideCode ? '' : `<span class="fs-chip">${esc(s.code)}</span>`, s.hideId || !s.join_id ? '' : `<span class="fs-chip">ID ${esc(s.join_id)}</span>`, s.verified ? vbadge() : ''].join(''); return `<button class="fs-card" data-act="pickschool" data-id="${esc(s.id)}"><span class="fs-logo school-badge" style="--h:${badgeHue(s.name)}"${s.logo_path ? ` data-logo="${esc(s.logo_path)}"` : ''}>${esc(s.name.slice(0, 2).toUpperCase())}</span><span class="fs-info"><b>${esc(s.name)}</b>${place ? `<small>${esc(place)}</small>` : ''}${chips ? `<span class="fs-chips">${chips}</span>` : ''}</span>${s.site ? `<span class="fs-site" role="link" tabindex="0" data-act="viewsite" data-code="${esc(s.code)}" data-html="${s.site.html ? 1 : 0}" data-url="${esc(s.site.url)}">View Website ${ic('link', 14)}</span>` : ''}</button>`; };
const SHOW_FIRST = 4;
const listHtml = (arr, all) => arr.length > SHOW_FIRST && !all ? arr.slice(0, SHOW_FIRST).map(schoolRow).join('') + `<button class="fs-showall" type="button" data-act="moreschools">Show all ${arr.length} schools</button>` : arr.map(schoolRow).join('');
addRoute('/schools', async () => {
  const list = await allSchools().catch(() => []);
  return {
    title: 'Find your school', html: `<div class="fs-page">
      <div class="fs-top"><h1 class="fs-title">Find your school</h1><a class="fs-me" href="#/account" aria-label="Account">${ic('user', 34)}</a></div>
      <div class="fs-search"><span>${ic('search', 22)}</span><input id="sq" placeholder="School name, town or short name" autocomplete="off"><button class="btn" id="sgo" type="button">Search</button></div>
      <section class="fs-banner"><h2>No account needed.</h2><p><b>Pick your school to continue.</b></p><p>Search from all registered schools on Diviro.</p></section>
      <h3 class="fs-h">Registered Schools</h3>
      <div id="slist">${list.length ? listHtml(list) : `<div class="card empty">${ic('search', 32)}<p>No school is open yet.</p></div>`}</div>
      <section class="fs-more"><h3>Is your school not here?</h3>
        <div class="fs-two"><a class="fs-out" href="#/signup?as=school">Register a school</a><button class="fs-out" data-act="reqopen" data-k="register" data-t="Ask Diviro to add your school" data-h="Tell us the school name, town and a phone number. We will contact the principal.">Ask Diviro to contact my school</button></div>
        <a class="fs-result" href="#/results">Check my result</a></section></div>`,
    after() { const q = $('#sq'); const run = debounce(async () => { const v = q.value.trim().toLowerCase(); const r = list.filter((s) => !v || (s.name + ' ' + (s.town || '') + ' ' + (s.state || '') + (s.hideCode ? '' : ' ' + s.code) + ' ' + (s.hideId ? '' : (s.join_id || ''))).toLowerCase().includes(v)); if (!r.length && v.length >= 2) { try { const hit = await api.from('schools').select('id,name,code,join_id,town,state,type,logo_path,verified').ilike('code', likeEsc(v)).eq('status', 'active').first() || await api.from('schools').select('id,name,code,join_id,town,state,type,logo_path,verified').eq('join_id', v.replace(/\s/g, '')).eq('status', 'active').first(); if (hit && !list.some((x) => x.id === hit.id)) { list.push({ ...hit, hideCode: false }); r.push(hit); } } catch (_) { /* offline */ } }
 $('#slist').innerHTML = r.length ? listHtml(r, !!v) : '<div class="empty">No school found. If your school is hidden, type its exact short name or School ID.</div>'; hydrateLogos($('#slist')); }, 120); q.addEventListener('input', run); $('#sgo').addEventListener('click', run); hydrateLogos($('#slist')); },
  };
});
acts.moreschools = async () => { const l = $('#slist'); if (!l) return; l.innerHTML = (await allSchools()).map(schoolRow).join(''); hydrateLogos(l); };
acts.pickschool = async (el) => { const s = (await allSchools()).find((x) => x.id === el.dataset.id); if (!s) return; const full = await api.from('schools').select('*').eq('id', s.id).first(); if (!full) return; go('/school-profile/' + encodeURIComponent(full.code)); };
addRoute('/s/:code', async ({ params }) => {
  const s = await api.from('schools').select('*').ilike('code', likeEsc(params.code)).eq('status', 'active').first();
  if (!s) return { title: 'School', html: `<div class="empty">${ic('search', 34)}<h3>We could not find this school</h3><p class="muted">Check the link with your school.</p><a class="btn" href="#/schools">Find my school</a></div>` };
  setSel(s); return { redirect: '/home' };
}, { full: false });

// ----- onboarding: after sign-in, the account must belong to a school -----
addRoute('/onboard', async ({ query }) => {
  const another = query.another === '1' && query.m === 'school' && !!me.profile;
  if ((me.profile && !another) || me.owner || me.worker) return { redirect: homePath() };
  const meta = (me.user && me.user.user_metadata) || {};
  const savedDraft = lsGet('signupDraft') || {};
  // Never reuse an email-signup draft for a different account (especially Google sign-in).
  const draft = me.user && me.user.email && savedDraft.email && String(savedDraft.email).trim().toLowerCase() === String(me.user.email).trim().toLowerCase() ? savedDraft : {};
  const name = (me.profile && me.profile.full_name) || meta.full_name || meta.name || '';
  // Like Claude: one friendly question, "What should we call you?", for accounts that came through Google. Nothing else.
  if (me.user && !me.profile && !me.owner && !me.worker && !meta.username && lsGet('nameOk') !== me.user.id) {
    const guess = String(meta.full_name || meta.name || '').trim();
    return {
      title: 'Your name',
      html: `<div class="hero"><small>Welcome to DIVIRO</small><h2>What should we call you?</h2><p>Type your name. We use it to make DIVIRO feel like yours.</p></div><form class="card" data-form="namefirst">${fld('Your name', 'name', { val: guess, auto: 'name' })}<button class="btn block" type="submit">Continue</button></form>`,
    };
  }
  let username = (me.profile && me.profile.username) || meta.username || '';
  if (me.user && !me.profile && name.trim().length >= 2 && !/^[A-Za-z0-9][A-Za-z0-9._]{2,19}$/.test(username)) {
    try {
      const generated = await autoUsername(name);
      await api.updateUserData({ full_name: name.trim(), username: generated });
      await loadMe();
      const savedMeta = (me.user && me.user.user_metadata) || {};
      const savedUsername = String((me.profile && me.profile.username) || savedMeta.username || '').trim();
      username = /^[A-Za-z0-9][A-Za-z0-9._]{2,19}$/.test(savedUsername) ? savedUsername : '';
    } catch (_) { username = ''; }
  }
  const phone = meta.phone || '';
  const m = ['student', 'teacher', 'school'].includes(query.m) ? query.m : '';
  const intro = `<div class="hero"><small>Set up your account</small><h2>Choose how you will use DIVIRO</h2><p>You decide your account type. DIVIRO will not assign a school until you choose one and confirm.</p></div>`;
  if (!name || !username || !/^[A-Za-z0-9][A-Za-z0-9._]{2,19}$/.test(username)) {
    return {
      title: 'Complete your profile',
      html: `<div class="hero"><small>Before you continue</small><h2>Your name and username</h2><p>Every DIVIRO account needs a name and a unique username.</p></div><form class="card" data-form="profilecomplete">${fld('Your full name', 'name', { val: name, auto: 'name' })}${fld('Choose a username', 'uname', { val: username, ph: 'e.g. ada_lovelace', hint: '3 to 20 letters, numbers, dots or underscores.', attrs: 'minlength="3" maxlength="20" pattern="[A-Za-z0-9][A-Za-z0-9._]{2,19}" autocapitalize="off" autocomplete="username" spellcheck="false"' })}<div class="small" id="unmsg" style="margin:-6px 0 10px"></div><button class="btn block" type="submit">Continue</button></form>`,
      after: bindChecks,
    };
  }
  if (!m) {
    return {
      title: 'Choose account type', html: `${intro}<div class="card link" data-act="ob" data-m="student"><div class="row"><span class="ava">${ic('user', 20)}</span><div class="grow"><h4>I am a student</h4><p class="muted small">Join your school using its details.</p></div></div></div>
      <div class="card link" data-act="ob" data-m="teacher"><div class="row"><span class="ava">${ic('book', 20)}</span><div class="grow"><h4>I am a teacher</h4><p class="muted small">Join with your school's short name and teacher invite.</p></div></div></div>
      <div class="card link" data-act="ob" data-m="school"><div class="row"><span class="ava">${ic('home', 20)}</span><div class="grow"><h4>I am a school administrator</h4><p class="muted small">Register a school that you are authorised to manage.</p></div></div></div>`,
    };
  }
  const needPhone = !phoneOk(phone);
  const identity = `<div class="banner"><div>Account: <b>${esc(name)}</b> · <b>@${esc(username)}</b></div></div>`;
  const after = bindChecks;
  if (m === 'student') {
    const list = await allSchools().catch(() => []);
    return {
      title: 'Join your school', html: `${intro}${identity}<form class="card" data-form="joinstudent"><h3>I am a student</h3><label class="fld">Your school<select class="in" name="school" required><option value="">Choose your school</option>${list.map((s) => `<option value="${esc(s.id)}"${(lsGet('onboardSchool') && lsGet('onboardSchool').user_id === me.user.id && lsGet('onboardSchool').school_id === s.id) ? ' selected' : ''}>${esc(s.name)} (${esc(s.town || s.state || s.code)})</option>`).join('')}</select></label>${fld('School ID', 'jid', { req: false, ph: 'e.g. 48213#', hint: 'Your school gives you this ID. Not needed if you opened a personal invite link.', attrs: 'autocapitalize="off" autocomplete="off"' })}${fld('School password (only if your school uses one)', 'jcode', { req: false, ph: 'Leave empty if none', attrs: 'autocomplete="off"' })}<button class="btn block" type="submit">Join school</button><p class="small muted center" style="margin-top:10px"><a href="#/onboard">Back to account type</a></p></form>`, after() { const s = $('select[name=school]'); if (s) s.addEventListener('change', () => lsSet('onboardSchool', s.value ? { user_id: me.user.id, school_id: s.value } : null)); },
    };
  }
  if (m === 'teacher') {
    return { title: 'Teacher sign-up', html: `${intro}${identity}<form class="card" data-form="jointeacher"><h3>I am a teacher</h3>${fld('School short name', 'code', { ph: 'e.g. BHS-1', hint: 'The short name your school admin chose. Ask the admin.', val: query.code || '', attrs: 'autocapitalize="off" autocomplete="off"' })}${fld('School ID', 'jid', { req: false, ph: 'e.g. 48213#', hint: 'Your school gives you this ID. Not needed if you opened a personal invite link.', attrs: 'autocapitalize="off" autocomplete="off"' })}${fld('Teacher password (or invite code)', 'invite', { val: query.invite || '', attrs: 'autocomplete="off"', hint: 'Your school admin gives you this.' })}<button class="btn block" type="submit">Join as teacher</button><p class="small muted center" style="margin-top:10px"><a href="#/onboard">Back to account type</a></p></form>`, after };
  }
  const guess = (n) => (n.match(/[A-Za-z]+/g) || []).filter((w) => !/^(of|the|and|school|schools)$/i.test(w)).map((w) => w[0]).join('').toUpperCase().slice(0, 5);
  return {
    title: 'Register your school', html: `${intro}${identity}<form class="card" data-form="regschool"><h3>Register your school</h3>
    <div class="row2" style="margin:0"><label class="fld">School type<select class="in" name="type" required><option value="">Choose</option><option value="secondary">Secondary</option><option value="primary">Primary</option></select></label>${fld('School short name', 'code', { ph: 'BHS', hint: 'Letters, numbers and - . _ @ + (2 to 16). Capitals are fine but not needed. If a name is taken, add a number or dash, like BHS-1.', attrs: 'maxlength="16" autocapitalize="off" autocomplete="off" spellcheck="false"' })}</div><div class="small" id="codemsg" style="margin:-6px 0 10px"></div>
    ${fld('School name', 'sname', { auto: 'organization' })}<div class="row2" style="margin:0">${fld('Town', 'town')}${fld('State', 'state')}</div>
    ${fld('School phone or WhatsApp', 'sphone', { type: 'tel', hint: 'Students and parents see this.' })}${fld('School email (optional)', 'semail', { type: 'email', req: false })}
    <h4 style="margin:8px 0">Choose your plan</h4>
    <label class="opt" style="display:block;border:1.5px solid var(--line);border-radius:14px;padding:12px;margin-bottom:8px"><input type="radio" name="plan" value="free" checked> <b>Start free</b><br><small class="muted">100 MB storage and up to 20 accounts. Try DIVIRO with your real notes. No AI tools. Upgrade to Pro any time and nothing is lost.</small></label>
    <label class="opt" style="display:block;border:1.5px solid var(--line);border-radius:14px;padding:12px;margin-bottom:8px"><input type="radio" name="plan" value="pro"> <b>Pro</b><br><small class="muted">Full storage, all accounts, AI learning tools. You pay on the Plan page after registering.</small></label>
    <h4 style="margin:8px 0">You, the admin</h4><p class="muted small">Your admin account will use ${esc(name)} (@${esc(username)}).</p>${fld('Referral or access code (only if you were given one)', 'refcode', { req: false, ph: 'Leave empty if you have none', attrs: 'style="text-transform:uppercase" autocomplete="off"' })}
    <button class="btn block" type="submit">Register school</button><p class="small muted center" style="margin-top:10px">The Free plan starts straight away. Pro starts once your first payment is confirmed. <a href="#/onboard">Back</a></p></form>`,
    after() { const n = $('input[name=sname]'), c = $('input[name=code]'); n.addEventListener('input', () => { if (!c.dataset.touched) c.value = guess(n.value); }); c.addEventListener('input', () => { c.dataset.touched = 1; c.value = c.value.replace(/[^A-Za-z0-9._@+-]/g, ''); }); bindChecks(); },
  };
}, { need: 'auth', full: false });
function bindChecks() {
  const note = (el, ok, t) => { if (el) { el.textContent = t; el.style.color = ok ? 'var(--ok,#15803d)' : 'var(--bad,#b91c1c)'; } };
  const u = $('input[name=uname]'); if (u) u.addEventListener('blur', async () => { const v = u.value.trim(); if (!/^[A-Za-z0-9][A-Za-z0-9._]{2,19}$/.test(v)) return note($('#unmsg'), false, v ? '3 to 20 letters, numbers, dot or underscore.' : ''); try { const free = await api.rpc('username_free', { p_name: v }); note($('#unmsg'), free, free ? 'Username is free.' : 'That username has already been taken.'); } catch (_) { /* offline */ } });
  const c = $('input[name=code]'); if (c && $('#codemsg')) c.addEventListener('blur', async () => { const v = c.value.trim(); if (v.length < 2) return; try { const free = await api.rpc('school_code_free', { p_code: v }); note($('#codemsg'), true, 'Short names can be shared. Your school gets its own School ID.'); } catch (_) { /* offline */ } });
}
acts.ob = (el) => go('/onboard?m=' + el.dataset.m);
const onboardingIdentity = async () => {
  const m = (me.user && me.user.user_metadata) || {};
  const name = String((me.profile && me.profile.full_name) || m.full_name || m.name || '').trim();
  if (name.length < 2) throw new Error('Please complete your full name first.');
  let username = String((me.profile && me.profile.username) || m.username || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._]{2,19}$/.test(username)) {
    username = await autoUsername(name);
    await api.updateUserData({ full_name: name, username });
    await loadMe();
    const savedMeta = (me.user && me.user.user_metadata) || {};
    username = String((me.profile && me.profile.username) || savedMeta.username || '').trim();
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._]{2,19}$/.test(username)) throw new Error('DIVIRO could not save your username. Please check your connection and try again.');
  return { name, username };
};
forms.namefirst = async (f, d) => {
  const name = d.name.trim();
  if (name.length < 2) throw new Error('Please type your name.');
  const username = await autoUsername(name);
  await api.updateUserData({ full_name: name, username });
  lsSet('nameOk', me.user.id); lsSet('obUser', { id: me.user.id, name, username });
  await loadMe();
  go('/onboard');
};
forms.profilecomplete = async (f, d) => {
  const name = d.name.trim(), username = d.uname.trim();
  if (name.length < 2) throw new Error('Please enter your full name.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._]{2,19}$/.test(username)) throw new Error('Choose a username with 3 to 20 letters, numbers, dots or underscores.');
  if (!(await api.rpc('username_free', { p_name: username }))) throw new Error('That username is already taken. Please choose another.');
  await api.updateUserData({ full_name: name, username });
  await loadMe();
  lsSet('signupDraft', null);
  go('/onboard');
};
const joinRpc = async (args) => { const r = await api.rpc('join_school', args); if (r === 'bad_id') throw new Error('That School ID is not right. Ask your school administrator for the correct ID.'); return r; };
// Short names can be shared by many schools. The School ID and the teacher password pick the right one.
const joinByShortName = async (d, who) => {
  const list = await api.from('schools').select('id,name').ilike('code', likeEsc(d.code)).limit(12);
  if (!list.length) throw new Error('We could not find a school with that short name.');
  let firstErr = null;
  for (const s of list) {
    try { await joinRpc({ p_school: s.id, p_phone: '', p_invite: d.invite.trim(), p_join_id: d.jid, ...who }); return s; }
    catch (e) { if (!firstErr) firstErr = e; if (list.length === 1) throw e; }
  }
  throw new Error(list.length > 1 ? 'More than one school uses this short name. Check the School ID and the teacher password you were given.' : firstErr.message);
};
forms.joinstudent = async (f, d) => { const identity = await onboardingIdentity(); if (!d.school) throw new Error('Choose your school.'); await joinRpc({ p_school: d.school, p_name: identity.name, p_phone: '', p_invite: (d.jcode || '').trim() || null, p_username: identity.username, p_join_id: d.jid }); lsSet('onboardSchool', null); lsSet('signupDraft', null); toast('Welcome!'); await afterLogin(); };
forms.jointeacher = async (f, d) => {
  const identity = await onboardingIdentity();
  await joinByShortName(d, { p_name: identity.name, p_username: identity.username });
  lsSet('onboardSchool', null); lsSet('signupDraft', null);
  toast('Welcome, teacher!'); await afterLogin();
};
forms.regschool = async (f, d) => {
  const identity = await onboardingIdentity();
  if (!phoneOk(d.sphone)) throw new Error('Please enter the school phone number.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._@+-]{1,15}$/.test(d.code.trim())) throw new Error('The school short name must be 2 to 16 letters or numbers. You may also use - . _ @ +');
  await api.rpc('register_school', { p_code: d.code.trim(), p_name: d.sname.trim(), p_type: d.type, p_town: d.town.trim(), p_state: d.state.trim(), p_phone: d.sphone.trim(), p_email: d.semail.trim() || null, p_admin_name: identity.name, p_admin_phone: '', p_username: identity.username });
  let gotAccess = false;
  if ((d.refcode || '').trim()) { try { const rr = await api.rpc('apply_referral', { p_code: d.refcode.trim().toUpperCase() }); if (rr === 'access') { gotAccess = true; toast('Code accepted. Your school plan is active.'); } } catch (e) { toast('School registered, but the code was not accepted: ' + e.message, 'err'); } }
  if (!gotAccess && d.plan !== 'pro') { try { await api.rpc('start_free_plan'); } catch (e) { toast('School registered, but the Free plan could not start: ' + e.message, 'err'); } }
  lsSet('onboardSchool', null); lsSet('signupDraft', null); toast('School registered'); await afterLogin();
};

// ----- account -----
const mySchoolsHtml = (mine) => {
  if (!me.profile || (me.profile.role === 'student' && (mine || []).length < 2)) return '';
  const cur = me.profile.school_id;
  return `<div class="sec">My schools</div><div class="card">${(mine || []).map((m) => `<div class="li"><span class="ava">${esc(((m.schools && m.schools.name) || '?').slice(0, 2).toUpperCase())}</span><span class="grow"><b>${esc(m.schools ? m.schools.name : 'School')}</b><br><small class="muted">${esc(m.role)}</small></span>${m.school_id === cur ? '<span class="pill ok">Open now</span>' : `<button class="btn s" data-act="switchschool" data-id="${esc(m.school_id)}">Open</button>`}</div>`).join('') || '<p class="muted small">Your school will show here.</p>'}
  <form data-form="joinanother" style="margin-top:12px"><b>Teach at another school?</b><p class="muted small" style="margin:4px 0 8px">Type its short name and its teacher password.</p>${fld('School short name', 'code', { attrs: 'autocapitalize="off" autocomplete="off"' })}${fld('School ID', 'jid', { req: false, ph: 'e.g. 48213#', hint: 'Your school gives you this ID. Not needed if you opened a personal invite link.', attrs: 'autocapitalize="off" autocomplete="off"' })}${fld('Teacher password', 'invite', { attrs: 'autocomplete="off"' })}<button class="btn s" type="submit">Add this school</button></form></div>`;
};
const TYPE_NAME = { student: 'Student', teacher: 'Teacher', admin: 'School administrator' };
const TYPE_RANK = { student: 1, teacher: 2, admin: 3 };
async function grantedHere() {
  const p = me.profile; if (!p) return 'student';
  const rows = await api.from('memberships').select('school_id,role').eq('user_id', me.user.id).catch(() => []);
  const r = (rows || []).find((x) => x.school_id === p.school_id);
  return r ? r.role : p.role;
}
acts.acctype = async () => {
  const p = me.profile; if (!p) return;
  const g = await grantedHere();
  const opt = (t, sub) => { const ok = TYPE_RANK[t] <= TYPE_RANK[g]; const on = p.role === t; return `<button class="atype${on ? ' on' : ''}${ok ? '' : ' lock'}" data-act="settype" data-t="${t}"><span class="ava">${ic(t === 'student' ? 'user' : t === 'teacher' ? 'book' : 'home', 20)}</span><span class="grow"><b>${TYPE_NAME[t]}</b><small>${sub}</small></span>${on ? ic('check', 20) : ok ? '' : ic('lock', 18)}</button>`; };
  sheet(`<h3>Account type</h3><p class="muted small">One account can be a student, a teacher and a school administrator. Choose how you want to use DIVIRO now.</p><div class="atypes">${opt('student', 'Read lessons, check results, use Showcase')}${opt('teacher', 'Upload to the Library and see your uploads')}${opt('admin', 'Manage teachers, results, notices and the plan')}</div>${g === 'admin' ? '' : '<p class="muted small" style="margin-top:12px">A locked type needs permission from your school. Tap it to see how to get it.</p>'}`);
};
acts.settype = async (el) => {
  const t = el.dataset.t; const p = me.profile; if (!p || t === p.role) { closeSheet(); return; }
  const g = await grantedHere();
  if (TYPE_RANK[t] > TYPE_RANK[g]) {
    if (t === 'teacher') sheet(`<h3>Become a teacher${me.school ? ' at ' + esc(me.school.name) : ''}</h3><p class="muted small">Type the teacher password your school gave you. The same password protects the school, so please keep it private.</p><form data-form="joinanother"><input type="hidden" name="code" value="${esc(me.school ? me.school.code : '')}">${fld('Teacher password', 'invite', { attrs: 'autocomplete="off"' })}<button class="btn block" type="submit">Become a teacher</button></form>`);
    else sheet(`<h3>School administrator</h3><p class="muted">Only a school administrator can give you this access${me.school ? ' at ' + esc(me.school.name) : ''}.</p><p class="muted small">Ask your administrator to open <b>Team</b> and tap <b>Make administrator</b> next to your name. You must be a teacher there first.</p><p class="muted small">Do you own another school? You can register it with this same account.</p><a class="btn block" href="#/onboard?m=school&another=1">Register my own school</a>`);
    return;
  }
  await api.rpc('set_account_type', { p_type: t });
  await loadMe(); toast('You are now using DIVIRO as ' + TYPE_NAME[t].toLowerCase()); go(homePath());
};
acts.switchschool = async (el) => { await api.rpc('switch_school', { p_school: el.dataset.id }); await loadMe(); toast('School changed'); go(homePath()); };
forms.joinanother = async (f, d) => {
  const s = await joinByShortName(d, { p_name: me.profile.full_name });
  await loadMe(); toast('Added ' + s.name); go(homePath());
};
export const applyPrefs = applyAll;
addRoute('/account', async () => {
  const prefs = `<div class="sec">Tools</div><div class="card"><a class="li" href="#/tools/notes" style="text-decoration:none;color:inherit"><span class="ava">${ic('file', 18)}</span><span class="grow"><b>Notes</b><br><small class="muted">Your personal notebook, private on this device</small></span></a><a class="li" href="#/tools/calc" style="text-decoration:none;color:inherit"><span class="ava">${ic('grid', 18)}</span><span class="grow"><b>Calculator</b><br><small class="muted">Scientific calculator</small></span></a></div><div class="sec">Notifications</div><div class="card" id="pushbox"></div>${comfortHtml()}`;
  const tail = `${rateBox()}<div class="sec">Help</div><div class="card"><a class="btn ghost s" href="/help.html" target="_blank" rel="noopener" style="margin-bottom:8px">Help centre: common questions</a><button class="btn ghost s" data-act="reqopen" data-k="report" data-t="Report a problem" data-h="Tell us what went wrong. We read every message.">Report a problem or send feedback</button></div><div class="sec">Offline</div><div class="card"><p class="muted small">Library files you downloaded are kept on this device so they open without internet.</p><button class="btn ghost s" data-act="clearoffline">Clear downloaded files on this device</button></div><p class="center small muted" style="margin-top:20px">${CFG.SUPPORT_EMAIL || CFG.SUPPORT_PHONE ? 'Help: ' + (CFG.SUPPORT_EMAIL ? '<a href="mailto:' + esc(CFG.SUPPORT_EMAIL) + '">' + esc(CFG.SUPPORT_EMAIL) + '</a>' : '') + (CFG.SUPPORT_PHONE ? ' · ' + esc(CFG.SUPPORT_PHONE) : '') + (CFG.SUPPORT_WHATSAPP ? ' · WhatsApp ' + esc(CFG.SUPPORT_WHATSAPP) : '') + '<br>' : ''}<a href="#/legal/privacy">Privacy</a> · <a href="#/legal/terms">Terms</a> · <a href="#/diagnose">Check connection</a></p>`;
  const after = () => { fillPushBox(); };
  const mine = me.user && me.profile ? await api.from('memberships').select('school_id,role,schools(name,code)').eq('user_id', me.user.id).catch(() => []) : [];
  if (!me.user) return { title: 'Account', html: `<div class="card"><h3>You are reading as a guest</h3><p class="muted">${sel ? 'School: <b>' + esc(sel.name) + '</b>. ' : ''}Reading needs no account. An account lets you post projects and comment.</p><div class="row"><a class="btn" href="#/signin">Sign in</a><a class="btn ghost" href="#/signup">Create account</a><a class="btn ghost" href="#/schools">Change school</a></div></div>${prefs}${tail}`, after };
  const p = me.profile;
  const meta = (me.user && me.user.user_metadata) || {};
  const displayName = (p && p.full_name) || meta.full_name || meta.name || (me.user.email ? me.user.email.split('@')[0] : 'Account');
  const avatarPath = (p && p.avatar_path) || (me.owner && meta.avatar_path) || null;
  const returnHome = me.owner || me.worker ? ['/owner', 'Back to Console'] : p && p.role === 'admin' ? ['/admin', 'Back to School'] : p && p.role === 'teacher' ? ['/mine', 'Back to My uploads'] : ['/home', 'Back to Home'];
  const backToWorkspace = `<a class="btn block account-workspace-return" href="#${returnHome[0]}">${ic('arrow-left', 16)} ${esc(returnHome[1])}</a>`;
  return {
    title: 'Account', after, html: `${backToWorkspace}<div class="card"><div class="row">${myAvatar(displayName, 64, me.user.id)}<div class="grow"><h3>${esc(displayName)}</h3>${p && p.username ? `<small class="muted">@${esc(p.username)}</small><br>` : ''}${p ? `<span class="pill">${esc(p.role)}</span> ` : ''}${me.owner ? '<span class="pill ok">DIVIRO owner</span>' : ''}${me.school ? `<br><small class="muted">${esc(me.school.name)}</small>` : ''}</div></div><div class="row" style="margin-top:12px"><label class="btn s ghost" style="cursor:pointer">${ic('cam', 16)} ${avatarPath ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" id="avfile" hidden></label>${avatarPath ? '<button class="btn s ghost" data-act="avremove">Remove photo</button>' : ''}</div><p class="muted small" style="margin:8px 0 0">Your profile photo is saved to your Diviro account and follows you across devices.</p></div>
    ${p ? `<div class="sec">Your name</div><form class="card" data-form="profile">${fld('Your full name', 'name', { val: p.full_name })}${p.role === 'student' ? '' : fld('Phone or WhatsApp (optional)', 'phone', { type: 'tel', val: p.phone, req: false })}<button class="btn s" type="submit">Save</button></form>` : (me.owner ? '' : `<div class="banner warn">${ic('alert')}<div>Your account does not belong to a school yet. <a href="#/onboard">Choose your school</a></div></div>`)}
    ${p && !me.owner ? `<div class="card" style="padding:0"><button class="li typerow" data-act="acctype" style="width:100%;border:0;background:none;text-align:left;cursor:pointer;font:inherit;color:inherit"><span class="ava">${ic('users', 18)}</span><span class="grow"><b>Account type</b></span><span class="muted small">${esc(TYPE_NAME[p.role] || p.role)}</span>${ic('arrow', 16)}</button></div>` : ''}
    ${mySchoolsHtml(mine)}${prefs}${tail}<div class="sec">Sign out or delete</div><div class="card"><div class="row"><button class="btn ghost" data-act="signout">${ic('logout', 18)} Sign out</button><button class="btn danger" data-act="delacct">${ic('trash', 18)} Delete my account</button></div><p class="muted small" style="margin-top:10px">Deleting removes your login, your details and your Showcase posts for good.</p></div>`,
  };
});
acts.clearoffline = async () => { if ('caches' in window) { await caches.delete('diviro-files'); } toast('Downloaded files cleared from this device'); };
const wipeLocal = () => { ['signupDraft', 'nameOk', 'onboardSchool', 'obUser'].forEach((k) => lsSet(k, null)); };
acts.signout = async () => { wipeLocal(); await api.signOut(); await loadMe(); toast('Signed out'); go(sel ? '/home' : '/'); };
forms.profile = async (f, d) => { checkId(d); const ph = me.profile?.role === 'student' ? '' : (d.phone || '').trim(); if (ph && !phoneOk(ph)) throw new Error('Please enter a valid phone number (at least 10 digits), or leave it empty.'); await api.from('profiles').update({ full_name: d.name.trim(), phone: ph || null }).eq('id', me.user.id); await loadMe(); toast('Saved'); rerender(); };
acts.delacct = async () => {
  const ok = await confirmBox({ title: 'Delete your account?', msg: 'This removes your login, your details and your Showcase posts. Notes you shared stay for your students, shown as "Former teacher". It cannot be undone.', ok: 'Delete my account', danger: true, typeWord: 'DELETE' });
  if (!ok) return;
  await api.rpc('delete_my_account'); wipeLocal(); await api.signOut(); await loadMe(); clearSel(); toast('Your account was deleted'); go('/');
};

// ----- legal -----
const LEGAL = {
  privacy: ['Privacy', `<p><b>What we keep.</b> For a school: its name, contact details, study materials, notices, library items, results, payments. For teachers and students with an account: name, phone, email and what they post. Readers without an account are not tracked; we only count how many times a material is opened.</p><p><b>Showcase is public.</b> Anything posted to the Diviro Showcase, including pictures, drawings, stories, comments, your username and your school's name, can be seen by anyone, with or without an account, and may be shared outside Diviro. Do not post anything private. Your email address is never shown to other people. You can delete your own posts and comments at any time.</p><p><b>Student results.</b> A student sees only their own result, using school code, student number and a private PIN. PINs are stored scrambled, so even DIVIRO cannot read them. Schools cannot see the names of students who only open the Library.</p><p><b>Children.</b> Many students on DIVIRO are under 18. A school must have permission from each student’s parent or guardian before the student uses DIVIRO or their results and posts are published. DIVIRO collects only what is needed (name, class and school), never uses pupils’ data for advertising, and parents may ask the school to remove a post or an account at any time.</p><p><b>Google sign-in.</b> If you choose Continue with Google, Google tells us your name, email address and profile picture. We use them only to create and secure your DIVIRO account and to sign you in, never for advertising or sale. Use of information received from Google follows the Google API Services User Data Policy, including its Limited Use requirements.</p><p><b>Personal notes.</b> What you write in the Notes tool stays on your own device. It is never sent to DIVIRO.</p><p><b>Deleting your data.</b> Anyone with an account can delete it from the Account page. This removes their login, details and posts. A school can export all of its data at any time.</p><p><b>Who sees it.</b> Only the school, the student themselves and DIVIRO staff who run the service. We do not sell data and we show no adverts.</p><p><b>Cookies and storage.</b> DIVIRO does not use tracking or advertising cookies. It keeps your settings, your sign-in and saved notes on your own device so the app can work offline. You can clear them any time in your browser or phone settings.</p><p><b>Other services we use.</b> Supabase stores DIVIRO’s data. Paystack handles payments, and we never see or keep card details. Google provides “Continue with Google” and the fonts on our website. An AI provider reads the text of a note when a teacher or student uses the learning tools such as questions, summaries and flashcards. We do not sell data to any of them.</p><p><b>Contact.</b> Questions about privacy or your data? Email <a href="mailto:contact.diviro@gmail.com">contact.diviro@gmail.com</a>.</p>`],
  terms: ['Terms of service', `<p><b>The service.</b> DIVIRO lets schools share study materials, notices, a library, Showcase posts and exam results with their students.</p><p><b>Price.</b> A Free plan is available (100 MB of storage, up to 20 accounts, no AI tools). On the Pro plan, secondary schools pay ₦105,000 a year (₦35,000 a term). Primary schools pay ₦75,000 a year (₦25,000 a term). There is no registration fee and there are no hidden fees. Extra storage is ₦6,000 per 1 GB a year. The price may change at renewal, with notice.</p><p><b>Refunds.</b> You can try DIVIRO on the Free plan before you pay, so a payment for a period that has already started is not refunded. We refund in full, or fix the problem, if: you were charged twice; you paid but the plan was not switched on and we could not fix it within 14 days; or a serious fault on our side stops your school using DIVIRO and we cannot fix it (then we refund the unused part). To ask, email contact.diviro@gmail.com with your payment reference. We reply within 14 days.</p><p><b>When a plan ends.</b> Your school has 14 days to renew. After that, for 90 more days, everything can still be read but nothing new can be uploaded or posted. After that the school is archived. An archived school can be restored if you renew within about 12 months; after that its data may be deleted.</p><p><b>Your data belongs to you.</b> At any time, and for 90 days after your plan ends, the school admin can export all of the school's data from the Plan page. We keep one yearly cycle: results and materials from past years stay in your school and can be exported.</p><p><b>Showcase is public.</b> The Diviro Showcase is open to everyone. Posts, comments, usernames and school names shown there can be seen by anyone and may be shared outside Diviro. Only post work you are happy to show the public. Schools and parents may ask for any post to be removed, and DIVIRO may remove posts at any time.</p><p><b>Accounts.</b> Every account has a username that other people see instead of an email address. Passwords given out by a school (student and teacher passwords) are the school's to manage and must not be shared outside the school.</p><p><b>What schools post.</b> Schools and students are responsible for what they upload. Library items are posted at the poster's own risk; DIVIRO takes no responsibility for copyrighted material posted by others. Admins can remove anything from their school. DIVIRO may remove content that breaks the law or harms children. <b>Schools moderate their own students.</b> A school is responsible for what its students, teachers and other members post, including pictures, videos, comments and files. School admins have the power to hide or remove any post made by someone from their school, and are expected to do so when a post breaks their school's rules or these terms. DIVIRO may also use automated tools to flag content for review, and may warn a school or an account, or remove content or suspend an account, where the law or the safety of children requires it. <b>What you may post.</b> These rules apply to everything posted in Showcase, whether it is writing, a picture or a video, and everyone must tap "Agree and continue" before posting. You may share lessons, experiments, projects, school events, performances, sports, and your own work about learning or school life. You must not share: nudity or sexual content; fighting, violence, bullying or shaming anyone; insults or hate against a tribe, religion or person; drugs, alcohol, weapons or dangerous stunts; exam malpractice or leaked papers; photos or videos of anyone without their permission; copyrighted music, movies or other people's work; adverts, scams or politics; phone numbers, addresses or other private details. A post that breaks these rules can be removed. The poster may be warned, and repeated or serious breaches can lead to the account being blocked.</p><p><b>Free plan and misuse.</b> The Free plan is offered in good faith so that schools can try DIVIRO. It is not a way to post illegal material, to harm or deceive others, or to avoid the rules. If a school or an account, on the Free plan or on Pro, posts illegal content or anything these Terms forbid, or uses DIVIRO in a way that harms other users or the service, DIVIRO may remove the content, warn the school or account, suspend or block the school or account, and delete it, with or without notice where the law or child safety requires it. A school that is suspended or blocked for breaking these Terms is not entitled to a refund.</p><p><b>Results.</b> Schools are responsible for the accuracy of the results they publish. DIVIRO lets a school hide or delete published results at any time.</p><p><b>Payments.</b> Payments are made online by Paystack. A plan starts when the payment is confirmed.</p><p><b>Contact.</b> Questions about these terms or using DIVIRO? Email <a href="mailto:contact.diviro@gmail.com">contact.diviro@gmail.com</a>.</p>`],
};
addRoute('/legal/:k', async ({ params }) => { const l = LEGAL[params.k]; if (!l) return { redirect: '/' }; return { title: l[0], html: `<div class="card legalpage"><h2>${l[0]}</h2><p class="muted small">Plain-language summary. Last updated December 2026.</p>${l[1]}</div>` }; });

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

document.addEventListener('change', async (e) => {
  const i = e.target;
  if (!i || i.id !== 'avfile' || !i.files || !i.files[0]) return;
  try {
    if (!me.user) throw new Error('Sign in before adding a profile picture.');
    const file = await setAvatarFile(i.files[0], me.user.id);
    const uploaded = await api.uploadFile(file, { kind: 'general' });
    if (me.owner && !me.profile) {
      const metadata = { ...(me.user.user_metadata || {}), avatar_path: uploaded.path };
      await api.updateUserData(metadata);
      me.user = await api.loadUser();
      if (!me.user || !me.user.user_metadata || me.user.user_metadata.avatar_path !== uploaded.path) {
        throw new Error('The picture uploaded, but the owner account did not confirm the saved photo. Please try again.');
      }
    } else {
      const saved = await api.from('profiles').update({ avatar_path: uploaded.path }).eq('id', me.user.id).select('id,avatar_path');
      if (!Array.isArray(saved) || !saved.some((row) => row.id === me.user.id && row.avatar_path === uploaded.path)) {
        throw new Error('The picture uploaded, but Diviro could not save it to your profile. Please try again.');
      }
    }
    const photoUrl = await api.fileUrl(uploaded.path);
    cacheAvatarUrl(me.user.id, photoUrl);
    if (me.profile) me.profile = { ...me.profile, avatar_path: uploaded.path };
    toast('Profile photo saved and displayed'); rerender();
  } catch (err) { toast(err.message || 'Could not save your profile photo.', 'err'); }
  i.value = '';
});
acts.avremove = async () => {
  if (!me.user) return;
  try {
    if (me.owner && !me.profile) {
      const metadata = { ...(me.user.user_metadata || {}) };
      delete metadata.avatar_path;
      await api.updateUserData(metadata);
      me.user = await api.loadUser();
    } else {
      const saved = await api.from('profiles').update({ avatar_path: null }).eq('id', me.user.id).select('id,avatar_path');
      if (!Array.isArray(saved) || !saved.some((row) => row.id === me.user.id && row.avatar_path === null)) {
        throw new Error('Diviro could not remove the saved profile photo. Please try again.');
      }
    }
    cacheAvatarUrl(me.user.id, null); await loadMe();
    toast('Profile photo removed'); rerender();
  } catch (err) { toast(err.message || 'Could not remove your profile photo.', 'err'); }
};
