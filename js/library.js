// DIVIRO public online library.
import * as api from './api.js';
import { addRoute } from './core.js';
import { esc, ic, acts, forms, $ } from './ui.js';

let activeRequest = 0;
const cache = new Map();
function showResults(rows, query) {
  const out = $('#library-results');
  if (!out) return;
  if (!rows.length) {
    out.innerHTML = `<div class="empty">${ic('book-open', 30)}<h3>No matching books</h3><p class="muted">Try another title, author or subject.</p></div>`;
    return;
  }
  out.innerHTML = `<p class="muted small">${rows.length} available book${rows.length === 1 ? '' : 's'} · “${esc(query)}”</p><div class="card" style="padding:0;overflow:hidden">${rows.map((b) => `
    <div class="li" style="padding:14px">
      <span class="ava">${ic('book-open',19)}</span>
      <span class="grow" style="min-width:0">
        <b>${esc(b.title || 'Untitled')}</b><br>
        <small class="muted">${esc(b.author || 'Author unknown')}${b.language ? ' · ' + esc(b.language) : ''}</small>
      </span>
      <a class="btn s" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">Read</a>
    </div>`).join('')}</div>`;
}
async function searchBooks(raw) {
  const query = String(raw || '').trim();
  const out = $('#library-results');
  if (!out) return;
  if (query.length < 2) {
    out.innerHTML = '<div class="empty"><p>Enter at least two characters.</p></div>';
    return;
  }
  const key = query.toLowerCase();
  const requestId = ++activeRequest;
  if (cache.has(key)) { showResults(cache.get(key), query); return; }
  out.innerHTML = '<div class="empty"><span class="spinner"></span><p class="muted">Searching books…</p></div>';
  try {
    const data = await api.http('/functions/v1/library-search', {
      method: 'POST', auth: false, body: { query },
    });
    if (requestId !== activeRequest) return;
    const rows = Array.isArray(data?.results) ? data.results : [];
    cache.set(key, rows);
    showResults(rows, query);
  } catch (error) {
    if (requestId !== activeRequest) return;
    out.innerHTML = `<div class="empty">${ic('wifi-off',30)}<h3>Could not load books</h3><p class="muted">Check your connection and try again.</p><button class="btn s" data-act="libretry" data-q="${esc(query)}">Retry</button></div>`;
  }
}
addRoute('/library', async () => ({
  title: 'Library',
  wide: true,
  html: `<div class="hero">
    <small>DIVIRO</small>
    <h2>Library</h2>
    <p>Find books to read.</p>
  </div>
  <form data-form="libsearch" class="card">
    <label class="fld" for="libq">Search books</label>
    <div class="row">
      <input class="in grow" id="libq" name="q" type="search" minlength="2" maxlength="80" placeholder="Title, author or subject" autocomplete="off" required>
      <button class="btn" type="submit">${ic('search',17)} Search</button>
    </div>
  </form>
  <div id="library-results" aria-live="polite">
    <div class="empty">${ic('book-open',32)}<h3>Search the library</h3><p class="muted">Books you can open directly will appear here.</p></div>
  </div>`,
}));
forms.libsearch = async (_form, data) => searchBooks(data.q);
acts.libretry = async (el) => searchBooks(el.dataset.q || '');
