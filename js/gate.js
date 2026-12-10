// A school that set a student password shows only a password screen until the right password is typed.
import * as api from './api.js';
import { setGate, sel, me, rerender } from './core.js';
import { esc, ic, forms, toast, lsGet, lsSet } from './ui.js';

let memo = { id: null, t: 0, v: false };
async function locked() {
  if (memo.id === sel.id && Date.now() - memo.t < 15000) return memo.v;
  let v = false;
  try {
    const ss = await api.from('school_settings').select('reading_locked').eq('school_id', sel.id).first();
    if (ss && ss.reading_locked) v = !(await api.rpc('can_read_school', { p_school: sel.id }));
  } catch (_) { v = false; /* offline: let the saved copy open */ }
  memo = { id: sel.id, t: Date.now(), v }; return v;
}
setGate(async () => {
  if (!sel || me.owner || me.worker) return null;
  if (!(await locked())) return null;
  if (lsGet('skey:' + sel.id, '')) { lsSet('skey:' + sel.id, ''); api.setSchoolKey(''); }
  return {
    title: sel.name,
    html: `<div class="hero"><small>Private school</small><h2>${esc(sel.name)}</h2><p>This school keeps its notes private. Type the school password to read them. Your school gives it to you.</p></div>
    <form class="card" data-form="schoolkey"><label class="fld">School password<input class="in" name="pw" type="password" required autocomplete="off" autofocus></label><button class="btn block" type="submit">${ic('check', 18)} Open school</button><p class="small muted center" style="margin-top:10px"><a href="#/schools">Choose another school</a> · <a href="#/results">Check my result</a></p></form>`,
  };
});
forms.schoolkey = async (f, d) => {
  const r = await api.rpc('check_school_key', { p_code: sel.code, p_password: d.pw });
  if (!r || !r.ok) throw new Error((r && r.message) || 'That password is not right.');
  lsSet('skey:' + sel.id, r.key || ''); api.setSchoolKey(r.key || ''); api.urlCache.clear(); memo = { id: null, t: 0, v: false };
  toast('Welcome'); rerender();
};
