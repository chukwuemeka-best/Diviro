// School-admin website workspace. Uploaded source is only previewed inside a sandboxed, opaque-origin iframe.
import * as api from './api.js';
import { addRoute, sel, rerender } from './core.js';
import { esc, ic, fmtBytes, fmtDate, toast, confirmBox, acts, forms, $ } from './ui.js';
import { planBanner } from './school.js';

const allowed = (f) => {
  const ext = String(f.name || '').split('.').pop().toLowerCase();
  const map = { html: ['text/html','text/plain'], htm: ['text/html','text/plain'], css: ['text/css','text/plain'], js: ['text/javascript','application/javascript','text/plain'] };
  if (!map[ext] || !map[ext].includes(f.type || 'text/plain')) throw new Error('Choose an HTML, CSS or JavaScript file.');
  if (f.size > 5 * 1024 * 1024) throw new Error('Website source files must be 5 MB or smaller.');
  if (!f.size) throw new Error('That file is empty.');
  return ext === 'htm' ? 'html' : ext;
};
const siteStyle = () => {
  if ($('#website-admin-css')) return;
  const s = document.createElement('style'); s.id = 'website-admin-css';
  s.textContent = `
  .web-files{display:grid;gap:9px}.web-file{display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid var(--line)}.web-file:last-child{border:0}.web-preview{width:100%;height:min(72vh,680px);border:1px solid var(--line);border-radius:14px;background:#fff}.web-note{padding:12px;border-radius:12px;background:var(--soft,#f4f1fa);font-size:.88rem;line-height:1.5}.web-links{display:grid;gap:8px}.web-link{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}.web-link:last-child{border:0}`;
  document.head.appendChild(s);
};

addRoute('/admin/website', async () => {
  if (!sel) return { title:'Website & Public Links', html:'<div class="empty"><h3>Choose your school first</h3></div>' };
  const [site, files, links] = await Promise.all([
    api.from('school_websites').select('*').eq('school_id', sel.id).first().catch(() => null),
    api.from('school_website_files').select('*').eq('school_id', sel.id).order('created_at', false).limit(30).catch(() => []),
    api.from('school_public_links').select('*').eq('school_id', sel.id).order('sort').limit(30).catch(() => []),
  ]);
  const s = site || { site_title: sel.name, tagline: '', description: '', status: 'draft', hidden: false };
  const hasHtml = files.some((f) => String(f.asset_type || '').toLowerCase() === 'html');
  const live = !s.hidden && (hasHtml || !!s.external_url);
  const kinds = ['html','css','js'];
  const fileType = (f) => String(f.asset_type || '').toLowerCase();
  const primary = kinds.map(k => files.find(f => fileType(f) === k)).filter(Boolean);
  return {
    title: 'Website & Public Links', wide: true,
    html: `${planBanner(sel)}
      <div class="hero"><small>School management</small><h2>Website & Public Links</h2><p>Manage your school's website files and the important links you want visitors to find.</p></div>
      ${live ? `<div class="card" style="border-color:#2e7d32"><b style="color:#2e7d32">Your website is live.</b><p class="muted small" style="margin:4px 0 8px">Students and visitors see a "View Website" button on your school. Their link: <b>${esc(location.origin + location.pathname)}#/site/${esc(sel.code)}</b></p><a class="btn s" href="#/site/${esc(encodeURIComponent(sel.code))}">See it as a student</a></div>` : `<div class="web-note" style="margin-bottom:14px"><b>${s.hidden ? 'Your website is hidden.' : 'No website yet.'}</b><br>${s.hidden ? 'Untick "Hide my website" below to show it again.' : 'Upload your HTML page or add your website link. It shows automatically as a "View Website" button on your school.'}</div>`}
      <form class="card" data-form="webprofile"><h3>Website information</h3>
        <label class="fld">Website name<input class="in" name="site_title" required maxlength="120" value="${esc(s.site_title || sel.name)}"></label>
        <label class="fld">Tagline<input class="in" name="tagline" maxlength="160" value="${esc(s.tagline || '')}" placeholder="A short welcome message"></label>
        <label class="fld">About the school<textarea class="in" name="description" rows="4" maxlength="2000" placeholder="Tell visitors about your school">${esc(s.description || '')}</textarea></label>
        <label class="fld">Website link (optional)<span class="hint">If your school already has a website, paste its address. Students who tap "View Website" will be taken there.</span><input class="in" name="external_url" type="url" maxlength="500" placeholder="https://myschool.com" value="${esc(s.external_url || '')}"></label>
        <label class="row" style="gap:8px;margin:8px 0"><input type="checkbox" name="hidden" ${s.hidden ? 'checked' : ''}> Hide my website from students for now</label>
        <button class="btn" type="submit">Save website information</button>
      </form>
      <div class="card"><div class="row" style="justify-content:space-between;align-items:center"><div><h3 style="margin:0">Website files</h3><small class="muted">Upload your HTML, CSS and JavaScript source.</small></div><span class="pill">${files.length} files</span></div>
        <p class="muted small">Start with an HTML page (usually index.html). CSS and JavaScript files are optional. Upload source files individually; ZIP import and public publishing will be added with the isolated hosting stage.</p>
        <label class="fld">Choose a website file<input class="in" id="webfile" type="file" accept=".html,.htm,.css,.js,text/html,text/css,text/javascript"></label>
        <div id="webuploadstatus" class="muted small" aria-live="polite"></div>
        <div class="web-files" style="margin-top:10px">${files.length ? files.map(f => `<div class="web-file"><span class="ava">${ic(fileType(f)==='html'?'file':fileType(f)==='css'?'gear':'code',18)}</span><div class="grow" style="min-width:0"><b>${esc(f.file_name)}</b><br><small class="muted">${esc(fileType(f).toUpperCase())} · ${fmtBytes(f.file_bytes)} · ${fmtDate(f.created_at)}</small></div><button class="btn s ghost" type="button" data-act="webFileDelete" data-id="${esc(f.id)}" data-path="${esc(f.file_path)}" aria-label="Delete ${esc(f.file_name)}">${ic('trash',16)}</button></div>`).join('') : '<p class="muted small">No website files uploaded yet.</p>'}</div>
        ${primary.some(f=>fileType(f)==='html') ? '<button class="btn s soft" type="button" data-act="websitepreview">Preview latest HTML</button>' : ''}
        <div id="webpreviewhost"></div>
      </div>
      <div class="card"><h3>Public links</h3><p class="muted small">Add your school's official social pages, admissions form, map, prospectus or other useful public destinations.</p>
        <form data-form="addpubliclink"><label class="fld">Link name<input class="in" name="title" required maxlength="80" placeholder="e.g. Admissions form"></label><label class="fld">Full web address<input class="in" name="url" type="url" required maxlength="500" placeholder="https://example.com"></label><button class="btn s" type="submit">Add public link</button></form>
        <div class="web-links" style="margin-top:12px">${links.length ? links.map(l => `<div class="web-link"><span class="ava">${ic('link',18)}</span><div class="grow" style="min-width:0"><b>${esc(l.title)}</b><br><a class="small" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.url)}</a></div><button class="btn s ghost" type="button" data-act="webLinkDelete" data-id="${esc(l.id)}" aria-label="Remove ${esc(l.title)}">${ic('trash',16)}</button></div>`).join('') : '<p class="muted small">No public links added yet.</p>'}</div>
      </div>`,
    after() {
      siteStyle();
      const input = $('#webfile');
      if (input) input.addEventListener('change', async () => {
        const f = input.files && input.files[0]; if (!f) return;
        const status = $('#webuploadstatus');
        try {
          const type = allowed(f);
          const total = await api.from('school_website_files').select('id').eq('school_id', sel.id).count();
          if (total >= 20) throw new Error('You can store up to 20 website source files.');
          status.textContent = 'Uploading ' + f.name + '…';
          const up = await api.uploadFile(f, { school_id: sel.id, kind: 'website' });
          await api.from('school_website_files').insert({ school_id: sel.id, file_path: up.path, file_name: up.name, file_bytes: up.bytes, mime_type: f.type || 'text/plain', asset_type: type });
          status.textContent = 'Uploaded successfully.';
          toast(type === 'html' ? 'Your website is live. Students now see "View Website" on your school.' : 'Website file uploaded'); rerender();
        } catch (e) { status.textContent = e.message || 'Upload failed.'; toast(status.textContent, 'err'); }
        finally { input.value = ''; }
      });
    },
  };
}, { need: 'admin' });

forms.webprofile = async (f, d) => {
  let ext = (d.external_url || '').trim();
  if (ext) { let u; try { u = new URL(ext); } catch (_) { throw new Error('Enter a valid website address.'); } if (u.protocol !== 'https:') throw new Error('The website link must start with https://'); ext = u.href; }
  const payload = { school_id: sel.id, site_title: d.site_title.trim(), tagline: d.tagline.trim(), description: d.description.trim(), external_url: ext || null, hidden: !!d.hidden, updated_at: new Date().toISOString() };
  await api.from('school_websites').upsert(payload, 'school_id');
  toast('Website information saved'); rerender();
};
forms.addpubliclink = async (f, d) => {
  let u;
  try { u = new URL(d.url.trim()); } catch (_) { throw new Error('Enter a valid web address.'); }
  if (u.protocol !== 'https:') throw new Error('Public links must use a secure https:// address.');
  const count = await api.from('school_public_links').select('id').eq('school_id', sel.id).count();
  if (count >= 30) throw new Error('You can add up to 30 public links.');
  await api.from('school_public_links').insert({ school_id: sel.id, title: d.title.trim(), url: u.href, sort: count });
  toast('Public link added'); rerender();
};
acts.webLinkDelete = async (el) => {
  if (!(await confirmBox({ title:'Remove this public link?', ok:'Remove', danger:true }))) return;
  await api.from('school_public_links').del().eq('id', el.dataset.id).eq('school_id', sel.id);
  toast('Public link removed'); rerender();
};
export async function buildSiteHtml(rows) {
  const latest = (type) => rows.find(x => String(x.asset_type).toLowerCase() === type);
  const htmlFile = latest('html'); if (!htmlFile) throw new Error('Upload an HTML file first.');
  const read = async (f) => { const url = await api.fileUrl(f.file_path); const res = await fetch(url); if (!res.ok) throw new Error('Could not read ' + f.file_name); return res.text(); };
  let html = await read(htmlFile);
  const cssFile = latest('css'), jsFile = latest('js');
  const css = cssFile ? await read(cssFile) : '';
  const js = jsFile ? await read(jsFile) : '';
  const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob: https:; style-src \'unsafe-inline\' https:; script-src \'unsafe-inline\'; font-src data: https:; connect-src \'none\'; form-action \'none\'; object-src \'none\'; base-uri \'none\'">';
  const style = css ? '<style>' + css.replace(new RegExp('</style', 'gi'), '<' + String.fromCharCode(92) + '/style') + '</style>' : '';
  const script = js ? '<script>' + js.replace(new RegExp('</script', 'gi'), '<' + String.fromCharCode(92) + '/script') + '</script>' : '';
  const inject = csp + style + script;
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + inject) : '<!doctype html><html><head>' + inject + '</head><body>' + html + '</body></html>';
  return html;
}

acts.websitepreview = async () => {
  const host = $('#webpreviewhost'); if (!host) return;
  host.innerHTML = '<p class="muted small">Preparing a safe preview…</p>';
  try {
    const rows = await api.from('school_website_files').select('*').eq('school_id', sel.id).order('created_at', false).limit(30);
    const html = await buildSiteHtml(rows);
    host.innerHTML = '<h4 style="margin:14px 0 8px">Isolated preview</h4><iframe class="web-preview" title="School website preview" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe><p class="muted small">Preview runs in a restricted frame. Forms, external scripts and network connections are disabled.</p>';
    host.querySelector('iframe').srcdoc = html;
  } catch (e) { host.innerHTML = '<p class="muted small">' + esc(e.message || 'Preview unavailable') + '</p>'; }
};

acts.webFileDelete = async (el) => {
  if (!(await confirmBox({ title:'Delete this website file?', msg:'The uploaded file will be permanently removed.', ok:'Delete', danger:true }))) return;
  await api.fn('delete-website-file', { path: el.dataset.path });
  await api.from('school_website_files').del().eq('id', el.dataset.id).eq('school_id', sel.id);
  toast('Website file deleted'); rerender();
};

// ----- public: view a school's website inside DIVIRO -----
// Does this school have a website people can open? (an uploaded HTML page or a website link, unless the school hides it)
export async function siteInfo(schoolId) {
  try {
    const [w, h] = await Promise.all([
      api.from('school_websites').select('external_url').eq('school_id', schoolId).first().catch(() => null),
      api.from('school_website_files').select('id').eq('school_id', schoolId).eq('asset_type', 'html').first().catch(() => null),
    ]);
    const url = (w && w.external_url) || '', html = !!h;
    return url || html ? { url, html } : null;
  } catch (_) { return null; }
}
addRoute('/site/:code', async ({ params }) => {
  const sc = await api.from('schools').select('id,name,code').ilike('code', params.code.replace(/[%_\\]/g, '\\$&')).eq('status', 'active').first();
  const row = sc && await api.from('school_websites').select('*').eq('school_id', sc.id).first().catch(() => null);
  const site = row || {};
  const have = sc && await siteInfo(sc.id);
  if (!have) return { title: 'Website', html: `<div class="empty">${ic('search', 34)}<h3>This school has no website here</h3><a class="btn" href="#/schools">Back to schools</a></div>` };
  const files = await api.from('school_website_files').select('*').eq('school_id', sc.id).order('created_at', false).limit(30).catch(() => []);
  let html = '';
  try { html = await buildSiteHtml(files); } catch (_) { /* no uploaded page */ }
  if (!html && site.external_url) { setTimeout(() => { location.replace('#/schools'); window.open(site.external_url, '_blank', 'noopener'); }, 0); return { title: sc.name, html: '<p class="muted">Opening website…</p>' }; }
  return {
    title: site.site_title || sc.name, wide: true,
    html: `<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px"><a href="#/schools" class="btn s ghost">Back</a>${site.external_url ? `<a class="btn s soft" href="${esc(site.external_url)}" target="_blank" rel="noopener noreferrer">Open original website</a>` : ''}</div>
    <h2 style="margin:4px 0">${esc(site.site_title || sc.name)}</h2>${site.tagline ? `<p class="muted">${esc(site.tagline)}</p>` : ''}
    <iframe id="schoolsite" title="${esc(site.site_title || sc.name)}" sandbox="allow-scripts" referrerpolicy="no-referrer" style="width:100%;height:78vh;border:1px solid var(--line);border-radius:14px;background:#fff"></iframe>`,
    after() { const fr = document.getElementById('schoolsite'); if (fr) fr.srcdoc = html; },
  };
}, { full: false });
acts.viewsite = (el) => {
  if (el.dataset.html === '1') { location.hash = '#/site/' + encodeURIComponent(el.dataset.code); return; }
  if (el.dataset.url) window.open(el.dataset.url, '_blank', 'noopener');
};
