// Results for school admins: publish from a pasted sheet, manage visibility, students and PINs.
import * as api from './api.js';
import { addRoute, go, me, sel, rerender } from './core.js';
import { esc, ic, acts, forms, toast, sheet, closeSheet, confirmBox, fmtDate, $, $$, debounce } from './ui.js';
import { sessionSelect, readSession, TERMS, planBanner, renderResult } from './school.js';

const TPL = [['classic', 'Classic list'], ['report', 'Report card'], ['tiles', 'Subject tiles'], ['compact', 'Compact'], ['bars', 'Bars']];
const download = (name, text, type = 'text/csv;charset=utf-8') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

// parse text pasted from Excel (tabs) or a CSV file (commas, quotes)
export function parseTable(text) {
  text = String(text || '').replace(/^﻿/, '').replace(/\r/g, '');
  const first = text.split('\n')[0] || ''; const sep = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); rows.push(row);
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ''));
}
const norm = (h) => h.toLowerCase().replace(/[^a-z]/g, '');
const KNOWN = { name: 'name', fullname: 'name', studentname: 'name', class: 'class', classname: 'class', admission: 'admission', admissionno: 'admission', admissionnumber: 'admission', studentnumber: 'no', studentno: 'no', number: 'no', id: 'no' };
export function buildRows(text, students) {
  const t = parseTable(text); const errs = [];
  if (t.length < 2) return { errs: ['Paste the table with its heading row and at least one student.'], rows: [], subjects: [] };
  const head = t[0]; const map = []; const subjects = []; const subjIdx = [];
  head.forEach((h, i) => { const k = KNOWN[norm(h)]; if (k) map[i] = k; else if (h) { subjects.push(h); subjIdx.push(i); } });
  if (!map.includes('name')) errs.push('The first row must have a "Name" column.');
  if (!subjects.length) errs.push('Add at least one subject column after the name and class.');
  if (new Set(subjects.map((s) => s.toLowerCase())).size !== subjects.length) errs.push('Two subject columns have the same name.');
  const byNo = Object.fromEntries(students.map((s) => [s.student_no, s]));
  const seen = new Set(); const rows = [];
  t.slice(1).forEach((r, n) => {
    const line = n + 2; const o = { scores: [] }; map.forEach((k, i) => { if (k) o[k] = r[i] || ''; });
    if (!o.name || o.name.length < 2) { errs.push(`Row ${line}: the name is missing.`); return; }
    if (o.no) { const no = o.no.toUpperCase(); if (!byNo[no]) { errs.push(`Row ${line} (${o.name}): student number ${o.no} was not found.`); return; } if (seen.has(no)) { errs.push(`Row ${line}: ${o.no} appears twice.`); return; } seen.add(no); o.student_id = byNo[no].id; }
    let bad = false;
    subjIdx.forEach((i) => { const raw = (r[i] ?? '').trim(); if (raw === '') { o.scores.push(null); return; } const v = Number(raw.replace(',', '.')); if (isNaN(v) || v < 0 || v > 100) { errs.push(`Row ${line} (${o.name}): "${raw}" in ${head[i]} is not a score from 0 to 100.`); bad = true; } o.scores.push(v); });
    if (!bad) rows.push({ student_id: o.student_id || null, name: o.name, class: o.class || '', admission: o.admission || '', scores: o.scores });
  });
  return { errs, rows, subjects };
}

// ----- list -----
addRoute('/admin/results', async () => {
  if (sel.plan === 'free') return { title: 'Results', html: `<div class="empty">${ic('lock', 34)}<h3>Results are part of the Pro plan</h3><p class="muted">Upgrade your school to Pro to post results and let students check them with a student number and PIN. Everything you have already added stays as it is.</p><a class="btn" href="#/admin/plan">Upgrade to Pro</a></div>` };
  const [sets, studs, log] = await Promise.all([
    api.from('result_sets').select('*').eq('school_id', sel.id).order('published_at', false).limit(100),
    api.from('students').select('*').eq('school_id', sel.id).order('seq').limit(5000),
    api.from('result_log').select('*').eq('school_id', sel.id).order('created_at', false).limit(15),
  ]);
  window._studs = studs;
  return {
    title: 'Results', wide: true,
    html: `${planBanner(sel)}<div class="hero"><small>Results</small><h2>Publish results</h2><p>Paste from Excel, check the preview, publish. Students see only their own result with their number and PIN.</p><a class="btn s soft" href="#/admin/results/new">${ic('plus', 16)} New or updated result</a></div>
    ${sets.length ? `<div class="card">${sets.map((s) => `<div class="li"><span class="ava">${ic('chart', 18)}</span><div class="grow"><b>${esc(s.term_label)}</b><br><small class="muted">${s.subjects.length} subjects · ${esc((TPL.find((t) => t[0] === s.template) || [])[1] || s.template)} · ${fmtDate(s.published_at)}</small></div><button class="btn s ${s.visible ? 'soft' : 'ghost'}" data-act="togres" data-id="${esc(s.id)}" data-v="${s.visible ? 0 : 1}">${s.visible ? 'Visible' : 'Hidden'}</button><button class="btn s ghost" data-act="delres" data-id="${esc(s.id)}" data-t="${esc(s.term_label)}" aria-label="Delete">${ic('trash', 16)}</button></div>`).join('')}</div>` : `<div class="empty">${ic('chart', 34)}<h3>No results published</h3><p class="muted">Publish your first term to get started.</p></div>`}
    <div class="sec">Students (${studs.length})</div><div class="card"><input class="in" id="stq" placeholder="Search by name, number or class" autocomplete="off" style="margin-bottom:8px"><div id="stl"></div>${studs.length ? `<div class="row" style="margin-top:10px"><button class="btn s ghost" data-act="stcsv">${ic('down', 16)} Download list</button></div>` : ''}</div>
    ${log.length ? `<div class="sec">Recent activity</div><div class="card">${log.map((l) => `<div class="li"><span class="grow small"><b>${esc(l.action)}</b> ${esc(l.detail || '')}</span><small class="muted">${fmtDate(l.created_at)}</small></div>`).join('')}</div>` : ''}`,
    after() {
      const draw = () => { const q = ($('#stq').value || '').toLowerCase(); const r = studs.filter((s) => !q || (s.name + ' ' + s.student_no + ' ' + (s.class_name || '')).toLowerCase().includes(q)).slice(0, 100); $('#stl').innerHTML = r.length ? r.map((s) => `<div class="li"><span class="ava">${esc(s.name.slice(0, 2).toUpperCase())}</span><div class="grow"><b>${esc(s.name)}</b><br><small class="muted">${esc(s.student_no)}${s.class_name ? ' · ' + esc(s.class_name) : ''}</small></div><button class="btn s ghost" data-act="resetpin" data-id="${esc(s.id)}" data-n="${esc(s.name)}">New PIN</button></div>`).join('') + (studs.length > 100 && !q ? '<p class="muted small">Showing the first 100. Use search.</p>' : '') : '<p class="muted small">No students found.</p>'; };
      draw(); $('#stq').addEventListener('input', debounce(draw, 150));
    },
  };
}, { need: 'admin' });
acts.togres = async (el) => { await api.rpc('set_results_visible', { p_set: el.dataset.id, p_visible: el.dataset.v === '1' }); toast(el.dataset.v === '1' ? 'Students can see this result' : 'Result hidden from students'); rerender(); };
acts.delres = async (el) => { if (!(await confirmBox({ title: 'Delete ' + el.dataset.t + '?', msg: 'The scores for this term are removed. Students and PINs stay.', ok: 'Delete', danger: true }))) return; await api.rpc('delete_result_set', { p_set: el.dataset.id }); toast('Deleted'); rerender(); };
acts.stcsv = () => { const l = ['Student number,Name,Class,Admission no'].concat((window._studs || []).map((s) => [s.student_no, s.name, s.class_name, s.admission_no].map(csvCell).join(','))); download(`${sel.code}-students.csv`, '﻿' + l.join('\r\n')); };
const pinCards = (list) => `<div class="pincards">${list.map((p) => `<div class="pincard"><small class="muted">${esc(sel.name)} · code ${esc(sel.code)}</small><b>${esc(p.name)}</b><small class="muted">Student number</small><b>${esc(p.student_no)}</b><small class="muted">PIN</small><b class="pin">${esc(p.pin)}</b></div>`).join('')}</div>`;
acts.resetpin = async (el) => {
  if (!(await confirmBox({ title: 'Make a new PIN for ' + el.dataset.n + '?', msg: 'The old PIN stops working. The new PIN is shown once.', ok: 'New PIN' }))) return;
  const r = await api.rpc('reset_pin', { p_student: el.dataset.id });
  sheet(`<h3>New PIN</h3><p class="muted small">Write it down or print it now. We cannot show it again.</p>${pinCards([r])}<div class="row noprint" style="margin-top:12px"><button class="btn" onclick="window.print()">${ic('print', 18)} Print</button><button class="btn ghost" data-act="closesheet">Done</button></div>`);
};
acts.closesheet = () => closeSheet();

// ----- publish -----
addRoute('/admin/results/new', async () => {
  if (sel.plan === 'free') return { title: 'Results', html: `<div class="empty">${ic('lock', 34)}<h3>Results are part of the Pro plan</h3><p class="muted">Upgrade your school to Pro to post results and let students check them with a student number and PIN. Everything you have already added stays as it is.</p><a class="btn" href="#/admin/plan">Upgrade to Pro</a></div>` };
  const studs = await api.from('students').select('id,student_no,name,class_name').eq('school_id', sel.id).limit(5000);
  window._studs = studs;
  const existing = await api.from('result_sets').select('term_label').eq('school_id', sel.id).limit(100);
  window._existing = existing.map((x) => x.term_label);
  return {
    title: 'Publish results', wide: true,
    html: `<a class="small" href="#/admin/results">← Results</a>${planBanner(sel)}
    <form class="card" data-form="resprev" style="margin-top:10px"><h3>1. Which result is this?</h3><div class="row2" style="margin:0"><label class="fld">Session${sessionSelect('ses')}</label><label class="fld">Term<select class="in" name="term">${TERMS.map((t) => `<option>${t}</option>`).join('')}</select></label></div>
    <label class="fld">Look of the result<select class="in" name="tpl">${TPL.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <h3 style="margin-top:14px">2. Paste your table</h3><p class="muted small">In Excel, select the table with its heading row, copy, and paste here. Headings: <b>Name</b>, <b>Class</b>, optional <b>Admission</b>, optional <b>Student number</b> (use it when you publish again, so the same student keeps their PIN), then one column for each <b>subject</b>. Scores are 0 to 100.</p>
    <textarea class="in" name="data" rows="9" required placeholder="Name\tClass\tMathematics\tEnglish Language\nAda Obi\tJSS 1\t78\t65" style="font-family:ui-monospace,monospace;font-size:.85rem;white-space:pre"></textarea>
    <div class="row" style="margin:10px 0"><label class="btn s ghost" style="cursor:pointer">${ic('up', 16)} Or choose an Excel or CSV file<input type="file" id="csvf" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label><button type="button" class="btn s ghost" data-act="tplcsv">${ic('down', 16)} Download empty sheet</button></div>
    <button class="btn block" type="submit">Check and preview</button></form><div id="prev"></div>`,
    after() { $('#csvf').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        if (/\.xls$/i.test(f.name)) throw new Error('This is an old Excel file (.xls). Open it in Excel, choose Save As, and pick Excel Workbook (.xlsx) or CSV.');
        if (/\.xlsx$/i.test(f.name)) { const { xlsxToText } = await import('./xlsx-read.js'); $('[name=data]').value = await xlsxToText(f); toast('Excel file loaded. Check the preview below.'); }
        else $('[name=data]').value = await f.text();
      } catch (err) { toast(err.message || 'Could not read that file.', 'err'); }
      e.target.value = '';
    }); },
  };
}, { need: 'admin' });
acts.tplcsv = () => download('results-template.csv', '﻿Name,Class,Admission,Student number,Mathematics,English Language,Basic Science\r\nAda Obi,JSS 1,,,78,65,70\r\n');
let pending = null;
forms.resprev = async (f, d) => {
  const b = buildRows(d.data, window._studs || []);
  const sesName = readSession(d, 'ses'); if (!sesName) return toast('Write the session, for example 2040/2041', 'err');
  const label = `${sesName} ${d.term}`;
  const box = $('#prev');
  if (b.errs.length) { box.innerHTML = `<div class="banner bad">${ic('alert')}<div><b>Please fix these first:</b><ul style="margin:6px 0 0;padding-left:18px">${b.errs.slice(0, 12).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>${b.errs.length > 12 ? `<p>…and ${b.errs.length - 12} more.</p>` : ''}</div></div>`; pending = null; return; }
  const dup = (window._existing || []).includes(label); const fresh = b.rows.filter((r) => !r.student_id).length;
  pending = { label, tpl: d.tpl, subjects: b.subjects, rows: b.rows };
  const demo = { term: label, template: d.tpl, subjects: b.subjects, scores: b.rows[0].scores, position: 1, of: b.rows.length };
  box.innerHTML = `<div class="card"><h3>3. Check and publish</h3><div class="stats"><div class="stat"><b>${b.rows.length}</b><small>Students</small></div><div class="stat"><b>${b.subjects.length}</b><small>Subjects</small></div><div class="stat"><b>${fresh}</b><small>New students (get PINs)</small></div></div>
  ${dup ? `<div class="banner warn">${ic('alert')}<div><b>${esc(label)} is already published.</b> Publishing replaces all its scores. Students whose number you gave keep their PIN.</div></div>` : ''}
  ${fresh && b.rows.length > fresh ? `<div class="banner warn">${ic('alert')}<div>${fresh} row(s) have no student number, so they will be added as <b>new</b> students. If they are already registered, add their Student number to avoid duplicates.</div></div>` : ''}
  <p class="muted small">This is how the first student's result will look:</p>${renderResult(demo, { name: b.rows[0].name, class: b.rows[0].class }, sel)}
  <button class="btn block" data-act="dopublish">Publish ${esc(label)}</button></div>`;
  box.scrollIntoView({ behavior: 'smooth' });
};
acts.dopublish = async (el) => {
  if (!pending) return;
  if (!(await confirmBox({ title: 'Publish ' + pending.label + '?', msg: 'Students can see their results straight away. Check the preview once more.', ok: 'Publish' }))) return;
  const p = pending;
  const r = await api.rpc('publish_results', { p_school: sel.id, p_term: p.label, p_template: p.tpl, p_subjects: p.subjects, p_rows: p.rows });
  pending = null;
  const nw = r.new_students || [];
  $('#view').innerHTML = `<div class="card"><div class="banner ok">${ic('check')}<div><b>${esc(p.label)} is published.</b> ${p.rows.length} students.</div></div>${nw.length ? `<h3>PINs for ${nw.length} new student${nw.length === 1 ? '' : 's'}</h3><div class="banner warn">${ic('alert')}<div><b>Save these now.</b> PINs are shown only once. Print the cards and give each student theirs, or download the list.</div></div><div class="row noprint"><button class="btn" onclick="window.print()">${ic('print', 18)} Print cards</button><button class="btn ghost" data-act="pincsv">${ic('down', 18)} Download list</button></div>${pinCards(nw)}` : '<p class="muted">No new students were added.</p>'}<p class="noprint"><a class="btn ghost" href="#/admin/results">Back to results</a></p></div>`;
  window._newpins = nw; window.scrollTo(0, 0);
};
acts.pincsv = () => { const l = ['Student number,Name,Class,PIN'].concat((window._newpins || []).map((p) => [p.student_no, p.name, p.class, p.pin].map(csvCell).join(','))); download(`${sel.code}-pins.csv`, '﻿' + l.join('\r\n')); };
