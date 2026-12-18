// Owner console: school groups and discounts, store products, per-school extras, and school ratings.
import * as api from './api.js';
import { addRoute, rerender } from './core.js';
import { esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtDate, naira, ago } from './ui.js';

let PRODS = {};
const PRICE = { secondary: { term: 35000, year: 105000 }, primary: { term: 25000, year: 75000 } };
const disc = (n, pct) => Math.round((n * (100 - pct)) / 100);
const KIND = { badge: 'Badge', storage: 'Storage', service: 'Service', other: 'Other' };
const wrap = 'overflow-wrap:anywhere;min-width:0';
const back = (h, t) => `<a class="small" href="${h}">← ${t}</a>`;
const stars = (n) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));

// ---------- groups ----------
addRoute('/owner/groups', async () => {
  const [groups, schools] = await Promise.all([
    api.from('school_groups').select('*').order('name').limit(500),
    api.from('schools').select('id,name,code,type,group_id').order('name').limit(5000),
  ]);
  const card = (g) => {
    const mem = schools.filter((s) => s.group_id === g.id);
    const free = schools.filter((s) => s.group_id !== g.id);
    const p = (t) => `${naira(disc(PRICE[t].year, g.discount_pct))}/yr · ${naira(disc(PRICE[t].term, g.discount_pct))}/term`;
    return `<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div class="grow"><h3 style="margin:0;${wrap}">${esc(g.name)}</h3><small class="muted">${mem.length} school${mem.length === 1 ? '' : 's'}</small></div><span class="pill ${g.discount_pct ? 'ok' : 'gray'}">${g.discount_pct}% off</span></div>
    <p class="small muted" style="margin:8px 0">Secondary: ${p('secondary')}<br>Primary: ${p('primary')}</p>
    ${mem.length ? mem.map((s) => `<div class="li"><span class="grow" style="${wrap}"><b>${esc(s.name)}</b> <small class="muted">${esc(s.code)}</small></span><button class="btn ghost" data-act="grpremove" data-id="${esc(s.id)}" data-n="${esc(s.name)}" data-g="${esc(g.name)}">Remove</button></div>`).join('') : '<p class="small muted">No schools yet.</p>'}
    ${free.length ? `<div class="row" style="margin-top:10px"><select class="in grow" id="add-${esc(g.id)}" aria-label="School to add">${free.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.group_id ? ' (in another group)' : ''}</option>`).join('')}</select><button class="btn" data-act="grpadd" data-g="${esc(g.id)}" data-gn="${esc(g.name)}">Add school</button></div>` : ''}
    <div class="row" style="margin-top:12px"><button class="btn ghost" data-act="grpedit" data-id="${esc(g.id)}" data-n="${esc(g.name)}" data-d="${g.discount_pct}">Rename or change discount</button><button class="btn danger" data-act="grpdel" data-id="${esc(g.id)}" data-n="${esc(g.name)}">Delete</button></div></div>`;
  };
  return {
    title: 'Groups', wide: true,
    html: `${back('#/owner', 'Console')}<div class="hero" style="margin-top:10px"><small>DIVIRO owner</small><h2>School groups</h2><p>Put schools of one owner or chain in a group and give them a discount on the plan price.</p><button class="btn" data-act="grpnew">New group</button></div>
    ${groups.length ? groups.map(card).join('') : `<div class="empty">${ic('users', 34)}<h3>No groups yet</h3><p class="muted">Create one to give a set of schools a discount.</p></div>`}`,
  };
}, { need: 'owner' });
const grpForm = (g) => `<h3>${g ? 'Edit group' : 'New group'}</h3><form data-form="grpsave"><input type="hidden" name="id" value="${esc(g ? g.id : '')}">
  <label class="fld">Group name<input class="in" name="name" required minlength="2" maxlength="80" value="${esc(g ? g.n : '')}"></label>
  <label class="fld">Discount in percent (0 to 100)<input class="in" name="pct" type="number" min="0" max="100" step="1" required value="${g ? esc(g.d) : '0'}"></label>
  <button class="btn block" type="submit">${g ? 'Save' : 'Create group'}</button></form>`;
acts.grpnew = () => sheet(grpForm(null));
acts.grpedit = (el) => sheet(grpForm({ id: el.dataset.id, n: el.dataset.n, d: el.dataset.d }));
forms.grpsave = async (f, d) => {
  const name = (d.name || '').trim(); const pct = Math.round(Number(d.pct));
  if (name.length < 2) throw new Error('Give the group a name.');
  if (!(pct >= 0 && pct <= 100)) throw new Error('The discount must be between 0 and 100.');
  const edit = !!d.id;
  if (!(await confirmBox({ title: edit ? 'Save changes to this group?' : 'Create this group?', msg: `${name}, ${pct}% off. Schools in the group pay the discounted price.`, ok: edit ? 'Save' : 'Create' }))) return;
  if (edit) await api.from('school_groups').update({ name, discount_pct: pct }).eq('id', d.id); else await api.from('school_groups').insert({ name, discount_pct: pct });
  toast(edit ? 'Group saved' : 'Group created'); rerender();
};
acts.grpdel = async (el) => {
  if (!(await confirmBox({ title: 'Delete this group?', msg: `"${el.dataset.n}" is removed. Its schools stay, but lose the discount.`, ok: 'Delete group', danger: true }))) return;
  await api.from('school_groups').del().eq('id', el.dataset.id); toast('Group deleted'); rerender();
};
acts.grpadd = async (el) => {
  const sel = document.getElementById('add-' + el.dataset.g); if (!sel || !sel.value) return;
  const name = sel.options[sel.selectedIndex].text;
  if (!(await confirmBox({ title: 'Add school to group?', msg: `${name} joins "${el.dataset.gn}" and gets its discount.`, ok: 'Add' }))) return;
  await api.from('schools').update({ group_id: el.dataset.g }).eq('id', sel.value); toast('School added'); rerender();
};
acts.grpremove = async (el) => {
  if (!(await confirmBox({ title: 'Remove school from group?', msg: `${el.dataset.n} leaves "${el.dataset.g}" and pays the full price.`, ok: 'Remove', danger: true }))) return;
  await api.from('schools').update({ group_id: null }).eq('id', el.dataset.id); toast('School removed'); rerender();
};

// ---------- products ----------
addRoute('/owner/products', async () => {
  const [prods, sp] = await Promise.all([
    api.from('products').select('*').order('sort').limit(500),
    api.from('school_products').select('product_id,status').limit(20000),
  ]);
  const bought = (id) => sp.filter((x) => x.product_id === id && x.status === 'active').length;
  const row = (p) => `<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div class="grow"><h3 style="margin:0;${wrap}">${esc(p.name)}</h3><small class="muted">${naira(p.price_kobo / 100)} · ${p.billing === 'yearly' ? 'every year' : 'one time'}${p.kind === 'storage' ? ' · ' + p.storage_mb + ' MB' : ''}</small></div><span class="pill ${p.active ? 'ok' : 'gray'}">${p.active ? 'On sale' : 'Hidden'}</span></div>
    ${p.description ? `<p class="small" style="${wrap}">${esc(p.description)}</p>` : ''}
    <p class="small muted">${esc(KIND[p.kind] || p.kind)} · ${bought(p.id)} school${bought(p.id) === 1 ? '' : 's'} bought it · order ${p.sort}</p>
    <div class="row"><button class="btn ghost" data-act="prodedit" data-id="${esc(p.id)}">Edit</button><button class="btn danger" data-act="proddel" data-id="${esc(p.id)}" data-n="${esc(p.name)}">Delete</button></div></div>`;
  PRODS = Object.fromEntries(prods.map((p) => [p.id, p]));
  return {
    title: 'Products', wide: true,
    html: `${back('#/owner', 'Console')}<div class="hero" style="margin-top:10px"><small>DIVIRO owner</small><h2>Store products</h2><p>What schools can buy from the Store page, or what you can give them by hand.</p><button class="btn" data-act="prodnew">New product</button></div>
    ${prods.length ? prods.map(row).join('') : `<div class="empty">${ic('cash', 34)}<h3>No products yet</h3><p class="muted">Create the first one.</p></div>`}`,
  };
}, { need: 'owner' });
const prodForm = (p) => {
  const o = (v, l, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${l}</option>`;
  return `<h3>${p ? 'Edit product' : 'New product'}</h3><form data-form="prodsave"><input type="hidden" name="id" value="${esc(p ? p.id : '')}">
  <label class="fld">Name<input class="in" name="name" required minlength="2" maxlength="80" value="${esc(p ? p.name : '')}"></label>
  <label class="fld">Description<textarea class="in" name="description" maxlength="400" rows="3">${esc(p ? p.description : '')}</textarea><span class="hint">Up to 400 characters.</span></label>
  <label class="fld">Kind<select class="in" name="kind">${Object.entries(KIND).map(([k, l]) => o(k, l, p ? p.kind : 'other')).join('')}</select></label>
  <label class="fld">Price in naira<input class="in" name="naira" type="number" min="1" step="0.01" required value="${p ? esc(p.price_kobo / 100) : ''}"></label>
  <label class="fld">Storage in MB (storage products)<input class="in" name="storage_mb" type="number" min="0" step="1" value="${p ? esc(p.storage_mb) : '0'}"></label>
  <label class="fld">Billing<select class="in" name="billing">${o('once', 'One time', p ? p.billing : 'once')}${o('yearly', 'Every year', p ? p.billing : 'once')}</select></label>
  <label class="fld">Order in the list<input class="in" name="sort" type="number" step="1" value="${p ? esc(p.sort) : '0'}"></label>
  <label class="row" style="margin-bottom:12px"><input type="checkbox" name="active" ${!p || p.active ? 'checked' : ''}> On sale (schools can see and buy it)</label>
  <button class="btn block" type="submit">${p ? 'Save' : 'Create product'}</button></form>`;
};
acts.prodnew = () => sheet(prodForm(null));
acts.prodedit = (el) => { const p = PRODS[el.dataset.id]; if (p) sheet(prodForm(p)); };
forms.prodsave = async (f, d) => {
  const name = (d.name || '').trim(); const n = Number(d.naira);
  if (name.length < 2) throw new Error('Give the product a name.');
  if ((d.description || '').length > 400) throw new Error('The description can be 400 characters at most.');
  if (!(n > 0)) throw new Error('Enter a price in naira.');
  const row = { name, description: (d.description || '').trim(), kind: d.kind, price_kobo: Math.round(n * 100), storage_mb: Math.max(0, Math.round(Number(d.storage_mb) || 0)), billing: d.billing, active: d.active === 'on', sort: Math.round(Number(d.sort) || 0) };
  const edit = !!d.id;
  if (!(await confirmBox({ title: edit ? 'Save this product?' : 'Create this product?', msg: `${name} at ${naira(n)}${row.active ? ', on sale.' : ', hidden.'}`, ok: edit ? 'Save' : 'Create' }))) return;
  if (edit) await api.from('products').update(row).eq('id', d.id); else await api.from('products').insert(row);
  toast(edit ? 'Product saved' : 'Product created'); rerender();
};
acts.proddel = async (el) => {
  if (!(await confirmBox({ title: 'Delete this product?', msg: `"${el.dataset.n}" is removed. If schools already hold it, hide it instead (Edit, then untick On sale).`, ok: 'Delete product', danger: true }))) return;
  await api.from('products').del().eq('id', el.dataset.id); toast('Product deleted'); rerender();
};

// ---------- per-school card (used on /owner/school/:id) ----------
export async function storeCard(s) {
  const [rows, prods, groups] = await Promise.all([
    api.from('school_products').select('*').eq('school_id', s.id).order('granted_at', false).limit(100),
    api.from('products').select('id,name,active').order('sort').limit(500),
    api.from('school_groups').select('id,name,discount_pct').order('name').limit(500),
  ]);
  const name = (id) => (prods.find((p) => p.id === id) || { name: 'Removed product' }).name;
  const held = new Set(rows.filter((r) => r.status === 'active').map((r) => r.product_id));
  const grantable = prods.filter((p) => p.active && !held.has(p.id));
  return `<div class="card"><h4>Store and extras</h4>
  ${rows.length ? rows.map((r) => `<div class="li"><span class="grow" style="${wrap}"><b>${esc(name(r.product_id))}</b><br><small class="muted">${r.granted_by === 'owner' ? 'Given by DIVIRO' : 'Paid'} · ${fmtDate(r.granted_at)}${r.expires_at ? ' · until ' + fmtDate(r.expires_at) : ''}</small></span><span class="pill ${r.status === 'active' ? 'ok' : 'gray'}">${esc(r.status)}</span>${r.status === 'active' ? `<button class="btn ghost" data-act="sprevoke" data-s="${esc(s.id)}" data-p="${esc(r.product_id)}" data-n="${esc(name(r.product_id))}">Revoke</button>` : ''}</div>`).join('') : '<p class="small muted">Nothing bought or given yet.</p>'}
  ${grantable.length ? `<div class="row" style="margin-top:10px"><select class="in grow" id="grant-pick" aria-label="Product to give">${grantable.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><button class="btn" data-act="spgrant" data-s="${esc(s.id)}">Grant</button></div>` : ''}
  <div class="row" style="margin-top:14px"><select class="in grow" id="grp-pick" aria-label="Group"><option value="">No group</option>${groups.map((g) => `<option value="${esc(g.id)}"${s.group_id === g.id ? ' selected' : ''}>${esc(g.name)} (${g.discount_pct}% off)</option>`).join('')}</select><button class="btn ghost" data-act="spgroup" data-s="${esc(s.id)}" data-n="${esc(s.name)}">Save group</button></div></div>`;
}
acts.spgrant = async (el) => {
  const sel = document.getElementById('grant-pick'); if (!sel || !sel.value) return;
  if (!(await confirmBox({ title: 'Give this product?', msg: `${sel.options[sel.selectedIndex].text} is given to the school at no charge.`, ok: 'Grant' }))) return;
  await api.rpc('owner_grant_product', { p_school: el.dataset.s, p_product: sel.value }); toast('Product granted'); rerender();
};
acts.sprevoke = async (el) => {
  if (!(await confirmBox({ title: 'Take this product back?', msg: `${el.dataset.n} is revoked for this school.`, ok: 'Revoke', danger: true }))) return;
  await api.rpc('owner_revoke_product', { p_school: el.dataset.s, p_product: el.dataset.p }); toast('Product revoked'); rerender();
};
acts.spgroup = async (el) => {
  const sel = document.getElementById('grp-pick'); if (!sel) return;
  if (!(await confirmBox({ title: 'Change the group?', msg: `${el.dataset.n}: ${sel.value ? sel.options[sel.selectedIndex].text : 'no group'}.`, ok: 'Save' }))) return;
  await api.from('schools').update({ group_id: sel.value || null }).eq('id', el.dataset.s); toast('Group saved'); rerender();
};

// ---------- ratings ----------
addRoute('/owner/ratings', async () => {
  const [rs, schools] = await Promise.all([
    api.from('school_ratings').select('*').order('created_at', false).limit(5000),
    api.from('schools').select('id,name,code').limit(5000),
  ]);
  const nm = (id) => (schools.find((s) => s.id === id) || { name: 'Unknown school' }).name;
  const by = {}; rs.forEach((r) => { (by[r.school_id] = by[r.school_id] || []).push(r); });
  const list = Object.entries(by).map(([id, a]) => ({ id, n: a.length, avg: a.reduce((t, r) => t + r.stars, 0) / a.length })).sort((a, b) => b.avg - a.avg);
  const recent = rs.filter((r) => (r.comment || '').trim()).slice(0, 30);
  return {
    title: 'Ratings', wide: true,
    html: `${back('#/owner', 'Console')}<div class="hero" style="margin-top:10px"><small>DIVIRO owner</small><h2>School ratings</h2><p>${rs.length} rating${rs.length === 1 ? '' : 's'} from ${list.length} school${list.length === 1 ? '' : 's'}.</p></div>
    ${list.length ? `<div class="sec">Average per school</div><div class="card">${list.map((x) => `<a class="li" href="#/owner/school/${esc(x.id)}" style="text-decoration:none;color:inherit"><span class="grow" style="${wrap}"><b>${esc(nm(x.id))}</b><br><small class="muted">${x.n} rating${x.n === 1 ? '' : 's'}</small></span><span style="white-space:nowrap"><b>${x.avg.toFixed(1)}</b> <span aria-hidden="true" style="color:#F59E0B">${stars(x.avg)}</span></span></a>`).join('')}</div>
    <div class="sec">Recent comments</div><div class="card">${recent.length ? recent.map((r) => `<div class="li" style="align-items:flex-start"><span class="grow" style="${wrap}"><b>${esc(nm(r.school_id))}</b> <span aria-hidden="true" style="color:#F59E0B">${stars(r.stars)}</span><br>${esc(r.comment)}<br><small class="muted">${ago(r.created_at)}</small></span></div>`).join('') : '<p class="small muted">No comments yet.</p>'}</div>` : `<div class="empty">${ic('star', 34)}<h3>No ratings yet</h3><p class="muted">Ratings from schools appear here.</p></div>`}`,
  };
}, { need: 'owner' });
