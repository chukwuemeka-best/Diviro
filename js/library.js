// DIVIRO public online library. Search is anonymous and book files are not stored by Diviro.
import * as api from './api.js';
import { addRoute } from './core.js';
import { esc, ic, acts, forms, $ } from './ui.js';

const popular = ['Mathematics', 'Science', 'History', 'African literature', 'Shakespeare', 'Stories'];
function renderResults(rows, query) {
  const out = $('#library-results');
  if (!out) return;
  if (!rows.length) {
    out.innerHTML = `<div class="empty">${ic('search', 32)}<h3>No books found</h3><p class="muted">Try another title, author or subject.</p></div>`;
    return;
  }
  out.innerHTML = `<p class="muted small">${rows.length} book${rows.length === 1 ? '' : 's'} found for “${esc(query)}”</p><div class="grid">${rows.map((b) => `
    <article class="card">
      <div class="row" style="align-items:flex-start">
        <span class="ava file">${ic('book', 20)}</span>
        <div class="grow" style="min-width:0">
          <h3 style="margin:0 0 5px;font-size:1rem">${esc(b.title || 'Untitled')}</h3>
          <p class="muted small" style="margin:0">${esc(b.author || 'Author unknown')}</p>
          ${b.language ? `<small class="muted">${esc(b.language)}</small>` : ''}
        </div>
      </div>
      <div class="row" style="margin-top:12px">
        <a class="btn s" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${ic('book-open', 16)} Read book</a>
        <small class="muted">Project Gutenberg</small>
      </div>
    </article>`).join('')}</div>`;
}
async function searchBooks(raw) {
  const query = String(raw || '').trim();
  const out = $('#library-results');
  if (!out) return;
  if (query.length < 2) {
    out.innerHTML = '<div class="empty"><p>Enter at least two characters to search.</p></div>';
    return;
  }
  out.innerHTML = '<div class="empty"><span class="spinner"></span><p class="muted">Searching the public book catalogue…</p></div>';
  try {
    const data = await api.http('/functions/v1/library-search', {
      method: 'POST', auth: false, body: { query },
    });
    renderResults(Array.isArray(data?.results) ? data.results : [], query);
  } catch (error) {
    out.innerHTML = `<div class="empty">${ic('wifi-off', 32)}<h3>Library temporarily unavailable</h3><p class="muted">${esc(error?.message || 'Please check your internet connection and try again.')}</p><button class="btn s" data-act="libretry" data-q="${esc(query)}">Try again</button></div>`;
  }
}
addRoute('/library', async () => ({
  title: 'Library',
  wide: true,
  html: `<div class="hero">
    <small>DIVIRO LIBRARY</small>
    <h2>Explore books</h2>
    <p>Search free books you can read online. No separate library account is required.</p>
  </div>
  <form data-form="libsearch" class="card">
    <label class="fld" for="libq">Search by book title, author or subject</label>
    <div class="row">
      <input class="in grow" id="libq" name="q" type="search" minlength="2" maxlength="80" placeholder="e.g. Things Fall Apart, science…" autocomplete="off" required>
      <button class="btn" type="submit">${ic('search', 17)} Search</button>
    </div>
  </form>
  <div class="card">
    <h4>Popular searches</h4>
    <div class="row" style="flex-wrap:wrap">${popular.map((q) => `<button class="btn s soft" type="button" data-act="libquick" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
  </div>
  <div id="library-results" aria-live="polite">
    <div class="empty">${ic('book-open', 34)}<h3>Find your next book</h3><p class="muted">Search the catalogue to see available books.</p></div>
  </div>`,
}));
forms.libsearch = async (_form, data) => searchBooks(data.q);
acts.libquick = async (el) => {
  const q = el.dataset.q || '';
  const input = $('#libq');
  if (input) input.value = q;
  await searchBooks(q);
};
acts.libretry = async (el) => searchBooks(el.dataset.q || '');
