// DIVIRO Library: each school's own uploaded collection plus a public-domain book catalogue.
import * as api from './api.js';
import { addRoute, sel, isStaff, me, go, rerender } from './core.js';
import { esc, ic, acts, forms, toast, $, confirmBox } from './ui.js';

// External online-book catalogue removed. School-managed resources remain.
function schoolItemRow(item) {
  const source = item.source_url && /^https:\/\//i.test(item.source_url);
  const href = source ? item.source_url : '';
  const label = item.kind || 'Document';
  return `<div class="li" style="align-items:center"><span class="library-file-icon">${ic('file',21)}</span><span class="grow" style="min-width:0"><b>${esc(item.title)}</b><br><small class="muted">${esc(label)} · ${item.file_bytes ? Math.max(1,Math.round(item.file_bytes/1024))+' KB · ' : ''}${item.created_by_name ? 'Added by ' + esc(item.created_by_name) + ' · ' : ''}${new Date(item.created_at).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></span>${href ? `<a class="btn s" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Open</a>` : item.file_path ? `<button class="btn s" data-act="schoollibopen" data-path="${esc(item.file_path)}">Open</button>` : ''}${isStaff() && (me.profile?.role === 'admin' || item.created_by === me.user?.id) ? `<button class="btn s ghost" data-act="schoollibdelete" data-id="${esc(item.id)}">${ic('trash',15)}</button>` : ''}</div>`;
}
addRoute('/books', async () => {
  const schoolItems = sel ? await api.from('library_items').select('*').eq('school_id', sel.id).order('created_at', false).limit(300).catch(() => []) : [];
  return {
    title: 'Books', wide: true,
    html: `<div class="library-page">
      <header class="library-heading"><div class="library-heading-mark">${ic('lib',27)}</div><div><p class="library-kicker">${sel ? esc(sel.name) : 'DIVIRO LEARNING'}</p><h1>Books</h1><p>School learning materials shared by your teachers.</p></div></header>
      ${sel ? `<section class="library-section"><div class="library-section-heading"><div><h2>School Library</h2><p>Learning materials shared by your school</p></div>${isStaff() ? `<button class="btn s" data-act="schoollibform">${ic('plus',16)} Add resource</button>` : ''}</div>
      <div id="school-library-list" class="library-resource-list">${schoolItems.length ? schoolItems.map(schoolItemRow).join('') : `<div class="library-empty">${ic('lib',30)}<h3>No school resources yet</h3><p>${isStaff() ? 'Add books and learning materials for your students.' : 'Your school has not added any resources yet.'}</p></div>`}</div></section>` : ''}

    </div>`,
  };
});
acts.schoollibform = () => {
  if (!isStaff() || !sel) return;
  const view = $('#view');
  if (!view) return;
  const existing = $('#school-library-upload');
  if (existing) { existing.scrollIntoView({behavior:'smooth'}); return; }
  const wrap = document.createElement('section');
  wrap.id = 'school-library-upload';
  wrap.className = 'card';
  wrap.innerHTML = `<form data-form="schoollibupload"><h3>Add to School Library</h3><label class="fld">Resource title<input class="in" name="title" required minlength="3" maxlength="120" placeholder="Book or resource title"></label><label class="fld">Resource type<select class="in" name="kind"><option>Book</option><option>Textbook</option><option>Past Questions</option><option>Reference</option><option>Document</option></select></label><label class="fld">Upload file (optional)<input class="in" name="file" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,image/*"></label><label class="fld">Or direct HTTPS link<input class="in" name="url" type="url" placeholder="https://…"></label><p class="muted small">Add a file or a direct link. School uploads count towards the school's storage allowance.</p><div class="row"><button class="btn" type="submit">Save resource</button><button class="btn ghost" type="button" data-act="schoollibcancel">Cancel</button></div><div class="bar" id="schoollibbar" hidden><i></i></div></form>`;
  view.prepend(wrap);
  wrap.scrollIntoView({behavior:'smooth'});
};
acts.schoollibcancel = () => $('#school-library-upload')?.remove();
forms.schoollibupload = async (f, d) => {
  if (!isStaff() || !sel) throw new Error('Only school staff can add library resources.');
  const file = f.file.files[0] || null;
  const url = String(d.url || '').trim();
  if (!file && !url) throw new Error('Choose a file or enter a direct link.');
  if (url && !/^https:\/\//i.test(url)) throw new Error('Please enter a secure HTTPS link.');
  if (file && file.size > 25 * 1048576) throw new Error('This file is over 25 MB.');
  let up = null;
  if (file) {
    const bar = $('#schoollibbar'); if (bar) bar.hidden = false;
    up = await api.uploadFile(file, { school_id: sel.id, kind: 'library', onProgress: (p) => { if (bar?.firstElementChild) bar.firstElementChild.style.width = Math.round(p*100)+'%'; } });
  }
  await api.from('library_items').insert({ school_id: sel.id, title: d.title.trim(), kind: d.kind || 'Book', source_url: url || null, file_path: up?.path || null, file_bytes: up?.bytes || 0, created_by: me.user.id });
  toast('Added to the School Library.');
  rerender();
};
acts.schoollibopen = async (el) => {
  const w = window.open('', '_blank');
  try { const url = await api.fileUrl(el.dataset.path); if (w) w.location = url; else location.href = url; }
  catch (e) { if (w) w.close(); throw e; }
};
acts.schoollibdelete = async (el) => {
  if (!(await confirmBox({title:'Remove this resource?',ok:'Remove',danger:true}))) return;
  await api.from('library_items').del().eq('id',el.dataset.id);
  toast('Resource removed.');
  rerender();
};
