// DIVIRO offline bookshelf. All book files and search metadata stay on this device.
import { addRoute } from './core.js';
import { esc, ic, acts, toast, $ } from './ui.js';

const DB = 'diviro-offline-library';
const STORE = 'books';
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Offline library storage is unavailable.'));
  });
}
async function withStore(mode, work) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let req;
    try { req = work(store); } catch (e) { db.close(); reject(e); return; }
    tx.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('Could not update this device’s offline library.')); };
  });
}
const allBooks = () => withStore('readonly', (s) => s.getAll());
const getBook = (id) => withStore('readonly', (s) => s.get(id));
const putBook = (book) => withStore('readwrite', (s) => s.put(book));
const removeBook = (id) => withStore('readwrite', (s) => s.delete(id));
const bytes = (n) => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
let current = [];

function draw(query = '') {
  const out = $('#offline-books');
  if (!out) return;
  const q = query.trim().toLowerCase();
  const rows = current.filter((b) => !q || (b.title + ' ' + b.fileName).toLowerCase().includes(q));
  out.innerHTML = rows.length
    ? rows.map((b) => `<div class="li"><span class="ava">${ic('file',18)}</span><span class="grow" style="min-width:0"><b>${esc(b.title)}</b><br><small class="muted">PDF · ${bytes(b.size)}</small></span><button class="btn s" data-act="openofflinebook" data-id="${esc(b.id)}">Read</button><button class="btn s ghost" data-act="deleteofflinebook" data-id="${esc(b.id)}" aria-label="Remove ${esc(b.title)}">${ic('trash',16)}</button></div>`).join('')
    : `<div class="empty">${ic('book',32)}<h3>${q ? 'No matching books' : 'Your offline shelf is empty'}</h3><p class="muted">${q ? 'Try another title.' : 'Add PDF books to this device. They will remain available without internet.'}</p></div>`;
  const count = $('#offline-count');
  if (count) count.textContent = rows.length + ' book' + (rows.length === 1 ? '' : 's');
}
async function refresh() {
  current = await allBooks();
  current.sort((a,b) => a.title.localeCompare(b.title));
  draw($('#offline-query')?.value || '');
}
addRoute('/library', async () => ({
  title: 'Offline Library',
  wide: true,
  html: `<div class="hero"><small>Read without internet</small><h2>Offline Library</h2><p>Your books stay on this device. No account or internet connection is needed after adding them.</p></div>
  <div class="card"><label class="fld">Add books to this device<input class="in" id="offline-file-picker" type="file" accept="application/pdf,.pdf" multiple></label><p class="muted small" style="margin:8px 0 0">Choose PDF books already on your phone or device. Files are saved locally, not uploaded to DIVIRO or Supabase.</p></div>
  <input class="in" id="offline-query" placeholder="Search books on this device" autocomplete="off">
  <p class="muted small" id="offline-count"></p><div id="offline-books"></div>`,
  after() {
    refresh().catch((e) => toast(e.message || 'Could not open the offline shelf.', 'err'));
    $('#offline-query')?.addEventListener('input', (e) => draw(e.target.value));
    $('#offline-file-picker')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      let added = 0;
      for (const file of files) {
        if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) continue;
        const title = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled book';
        const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
        await putBook({ id, title, fileName: file.name, size: file.size, type: 'application/pdf', blob: file, addedAt: Date.now() });
        added++;
      }
      e.target.value = '';
      await refresh();
      toast(added ? added + ' book' + (added === 1 ? '' : 's') + ' saved on this device.' : 'Please choose PDF files.', added ? 'ok' : 'err');
    });
  },
}));
acts.openofflinebook = async (el) => {
  const tab = window.open('about:blank', '_blank');
  try {
    const book = await getBook(el.dataset.id);
    if (!book) throw new Error('This book is no longer on this device.');
    const url = URL.createObjectURL(book.blob);
    if (tab) { tab.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 60000); }
    else { location.href = url; }
  } catch (e) { if (tab) tab.close(); toast(e.message || 'Could not open this book.', 'err'); }
};
acts.deleteofflinebook = async (el) => {
  if (!confirm('Remove this book from this device?')) return;
  await removeBook(el.dataset.id);
  await refresh();
  toast('Book removed from this device.');
};
