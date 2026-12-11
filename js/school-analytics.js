// School-level weekly and monthly reporting. Uses the existing school-scoped note_stats RLS policy.
import * as api from './api.js';
import { addRoute, sel } from './core.js';
import { planBanner } from './school.js';

const sum = (rows, start) => rows.filter((r) => r.day >= start).reduce((n, r) => n + Number(r.views || 0), 0);
const dayKey = (d) => d.toISOString().slice(0, 10);
addRoute('/admin/analytics', async () => {
  if (!sel) return { title: 'School analytics', html: '<div class="empty">Choose a school first.</div>' };
  const notes = await api.from('notes').select('id').eq('school_id', sel.id).limit(1000);
  const since = new Date(); since.setDate(since.getDate() - 31);
  // The API query builder supports gt(), not gte(). Query from the day before
  // the reporting window so the first day is included, and restrict stats to
  // notes belonging to this school.
  const beforeSince = new Date(since); beforeSince.setDate(beforeSince.getDate() - 1);
  const rows = notes.length
    ? await api.from('note_stats').select('note_id,day,views').in('note_id', notes.map((n) => n.id)).gt('day', dayKey(beforeSince)).limit(10000)
    : [];
  const now = new Date();
  const week = new Date(); week.setDate(now.getDate() - 7);
  const month = new Date(); month.setDate(now.getDate() - 30);
  const w = sum(rows, dayKey(week));
  const m = sum(rows, dayKey(month));
  const tile = (n, label) => `<div class="stat"><b>${Number(n).toLocaleString('en-NG')}</b><small>${label}</small></div>`;
  return {
    title: 'School analytics', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>${sel.name}</small><h2>School analytics</h2><p>Weekly and monthly totals for your school's learning resources.</p></div>
      <div class="sec">Note opens</div><div class="stats">${tile(w, 'Last 7 days')}${tile(m, 'Last 30 days')}</div>
      <div class="sec">Library and notes</div><div class="stats">${tile(notes.length, 'Total notes uploaded')}</div>
      <p class="muted small">Note opens count every recorded opening, including repeat opens. Unique readers are not available in the current data model, so no reader count is estimated or invented.</p>`,
  };
}, { need: 'admin' });
