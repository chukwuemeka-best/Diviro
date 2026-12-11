// School-level weekly and monthly reporting. Uses the existing school-scoped note_stats RLS policy.
import * as api from './api.js';
import { addRoute, sel } from './core.js';
import { planBanner } from './school.js';
import { esc } from './ui.js';

const dayKey = (d) => d.toISOString().slice(0, 10);
const offsetDay = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return dayKey(d); };
const valueFor = (rows, key) => rows.filter((r) => String(r.day).slice(0, 10) === key).reduce((n, r) => n + Number(r.views || 0), 0);
const total = (items) => items.reduce((n, x) => n + x.value, 0);
const labelDate = (key, options) => new Date(key + 'T12:00:00').toLocaleDateString('en-NG', options);
const tile = (n, label) => `<div class="stat"><b>${Number(n).toLocaleString('en-NG')}</b><small>${label}</small></div>`;
function barChart(title, subtitle, items) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `<section class="sa-chart-card">
    <div class="sa-chart-heading"><div><h3>${title}</h3><p>${subtitle}</p></div><span class="sa-chart-mark">${items.reduce((n, x) => n + x.value, 0).toLocaleString('en-NG')} opens</span></div>
    <div class="sa-bars" role="group" aria-label="${title}">
      ${items.map((x) => {
        const height = x.value ? Math.max(5, Math.round((x.value / max) * 100)) : 2;
        return `<div class="sa-bar-column" role="img" aria-label="${esc(x.label)}: ${x.value} opens"><span class="sa-bar-value">${x.value.toLocaleString('en-NG')}</span><div class="sa-bar-track"><i style="height:${height}%"></i></div><small>${esc(x.label)}</small></div>`;
      }).join('')}
    </div>
  </section>`;
}
addRoute('/admin/analytics', async () => {
  if (!sel) return { title: 'School analytics', html: '<div class="empty">Choose a school first.</div>' };
  const notes = await api.from('notes').select('id,title,subject').eq('school_id', sel.id).limit(1000);
  const start = new Date(); start.setDate(start.getDate() - 30);
  const beforeStart = new Date(start); beforeStart.setDate(beforeStart.getDate() - 1);
  const rows = notes.length
    ? await api.from('note_stats').select('note_id,day,views').in('note_id', notes.map((n) => n.id)).gt('day', dayKey(beforeStart)).limit(10000)
    : [];
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const key = offsetDay(i - 6);
    return { key, value: valueFor(rows, key), label: labelDate(key, { weekday: 'short' }) };
  });
  const last30 = Array.from({ length: 5 }, (_, i) => {
    const from = i * 6 - 29, to = from + 5;
    const keys = Array.from({ length: 6 }, (_, j) => offsetDay(from + j));
    const value = keys.reduce((n, key) => n + valueFor(rows, key), 0);
    const first = labelDate(keys[0], { day: 'numeric', month: 'short' });
    const last = labelDate(keys[5], { day: 'numeric', month: 'short' });
    return { value, label: first + '–' + last };
  });
  const weekTotal = total(last7), monthTotal = total(last30);
  const byNote = new Map();
  rows.forEach((r) => byNote.set(r.note_id, (byNote.get(r.note_id) || 0) + Number(r.views || 0)));
  const topNotes = notes.map((n) => ({ ...n, views: byNote.get(n.id) || 0 }))
    .filter((n) => n.views > 0).sort((a, b) => b.views - a.views).slice(0, 5);
  const topMax = Math.max(1, ...topNotes.map((n) => n.views));
  return {
    title: 'School analytics', wide: true,
    html: `${planBanner(sel)}
      <div class="hero"><small>${esc(sel.name)}</small><h2>School analytics</h2><p>Understand how students are opening your school's learning resources.</p></div>
      <div class="stats sa-summary">${tile(weekTotal, 'Opens · last 7 days')}${tile(monthTotal, 'Opens · last 30 days')}${tile(notes.length, 'Notes uploaded')}${tile(topNotes.length, 'Notes opened this month')}</div>
      <div class="sec">Activity overview</div>
      ${barChart('Daily note opens', 'A day-by-day view of the last 7 days', last7)}
      ${barChart('Monthly activity', 'Note opens grouped into 6-day periods', last30)}
      <section class="sa-chart-card sa-top-notes">
        <div class="sa-chart-heading"><div><h3>Most-opened resources</h3><p>Top notes by recorded opens in the last 30 days</p></div></div>
        ${topNotes.length ? topNotes.map((n) => `<div class="sa-resource"><div class="sa-resource-copy"><b>${esc(n.title || 'Untitled note')}</b><small>${esc(n.subject || 'School resource')}</small></div><b class="sa-resource-count">${n.views.toLocaleString('en-NG')}</b><div class="sa-resource-meter"><i style="width:${Math.round(n.views / topMax * 100)}%"></i></div></div>`).join('') : '<p class="sa-no-data">No note opens have been recorded in this period yet. Activity will appear here as students use school resources.</p>'}
      </section>
      <p class="muted small sa-footnote">Opens count every recorded opening, including repeat opens. Unique readers are not available in the current data model, so no reader count is estimated or invented.</p>`,
  };
}, { need: 'admin' });
