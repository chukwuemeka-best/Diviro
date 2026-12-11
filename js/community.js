import * as api from './api.js';
import { addRoute, sel, me, isAdmin, rerender } from './core.js';
import { esc, ic, toast, acts, forms, confirmBox } from './ui.js';

const audienceName = (a) => ({ all: 'Everyone', students: 'Students', teachers: 'Teachers & admins' }[a] || 'Everyone');
function serviceFor(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'chat.whatsapp.com' || host === 'whatsapp.com' || host.endsWith('.whatsapp.com')) return 'whatsapp';
    if (host === 'discord.gg' || host === 'discord.com' || host.endsWith('.discord.com')) return 'discord';
    if (host === 't.me' || host === 'telegram.me' || host.endsWith('.telegram.me')) return 'telegram';
  } catch (_) {}
  return 'other';
}
const serviceName = (type) => ({ whatsapp: 'WhatsApp', discord: 'Discord', telegram: 'Telegram', other: 'External website' }[type] || 'External website');
function brandMark(type) {
  if (type === 'whatsapp') return '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3.2A12.5 12.5 0 0 0 5.2 22.1L3.5 28.5l6.6-1.7A12.5 12.5 0 1 0 16 3.2Z"/><path fill="#fff" d="M22.1 19.2c-.3-.2-2-1-2.3-1.1-.3-.1-.5-.2-.7.2-.2.3-.8 1.1-1 1.3-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.7-1.7-1-.9-1.7-2-1.9-2.3-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.6-.1-.2-.7-1.8-1-2.4-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.7s1.2 3.1 1.4 3.3c.2.2 2.3 3.5 5.6 4.9.8.3 1.4.5 1.9.6.8.3 1.6.2 2.2.1.7-.1 2-.8 2.3-1.6.3-.8.3-1.5.2-1.6-.1-.2-.3-.3-.6-.4Z"/></svg>';
  if (type === 'discord') return '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M25.4 7.2a23 23 0 0 0-5.7-1.8l-.7 1.4a21 21 0 0 0-6 0l-.7-1.4a23 23 0 0 0-5.7 1.8C3 12.5 2 17.7 2.5 22.8a23 23 0 0 0 7 3.5l1.5-2.4-2.3-1.1.6-.5c4.4 2 9.2 2 13.5 0l.6.5-2.3 1.1 1.5 2.4a23 23 0 0 0 7-3.5c.6-5.9-1-11-6.2-15.6ZM12 19.1c-1.3 0-2.3-1.2-2.3-2.7s1-2.7 2.3-2.7 2.3 1.2 2.3 2.7-1 2.7-2.3 2.7Zm8 0c-1.3 0-2.3-1.2-2.3-2.7s1-2.7 2.3-2.7 2.3 1.2 2.3 2.7-1 2.7-2.3 2.7Z"/></svg>';
  if (type === 'telegram') return '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="m28.8 5.1-4.2 21c-.3 1.5-1.2 1.9-2.5 1.2l-6.8-5-3.3 3.2c-.4.4-.7.7-1.4.7l.5-6.9L23.7 8.1c.5-.5-.1-.8-.7-.4L8.3 17.1l-6.5-2c-1.4-.4-1.4-1.4.3-2L27.4 4c1.2-.4 2.2.3 1.4 1.1Z"/></svg>';
  return ic('link', 20);
}
function channel(c) {
  const type = serviceFor(c.external_url), name = serviceName(type);
  return '<a class="community-channel" href="' + esc(c.external_url) + '" target="_blank" rel="noopener noreferrer" aria-label="Open ' + esc(c.name) + ' in ' + esc(name) + '">' +
    '<span class="community-brand-mark ' + type + '">' + brandMark(type) + '</span>' +
    '<span class="community-channel-copy"><b>' + esc(c.name) + '</b><small>' + esc(c.description || name) + '</small><em>' + esc(audienceName(c.audience)) + '</em></span>' +
    '<span class="community-open-mark">' + ic('link', 16) + '</span></a>';
}
addRoute('/community', async () => {
  if (!sel || !me.profile || !['admin', 'teacher', 'student'].includes(me.profile.role)) {
    return { title: 'School Community', html: '<div class="empty"><h3>School community unavailable</h3><p class="muted">Sign in with a school account.</p></div>' };
  }
  const all = await api.from('community_channels').select('*').eq('school_id', sel.id).eq('is_active', true).order('created_at', true).limit(100);
  const admin = isAdmin();
  const services = all || [];
  let html = '<div class="community-page"><header class="community-hero"><div><span class="community-eyebrow">YOUR SCHOOL, CONNECTED</span><h2>School Community</h2><p>Open the communication services and official links your school uses.</p></div><span class="community-hero-mark">' + ic('users', 36) + '</span></header>' +
    '<section class="community-services"><div class="community-sidebar-head"><div><span class="community-eyebrow">SCHOOL LINKS</span><h3>Connected services</h3></div><b>' + services.length + '</b></div>' +
    '<div class="community-channel-list">' + (services.map(channel).join('') || '<div class="community-empty-services"><b>No links have been added yet.</b><small>Your school can add its official WhatsApp group, Discord, Telegram or other website links here.</small></div>') + '</div>';
  if (admin) {
    html += '<details class="community-add-panel"><summary>＋ Add an external link</summary><form class="community-add-form" data-form="communityAdd">' +
      '<label class="fld">Name<input class="in" name="name" required minlength="2" maxlength="70" placeholder="e.g. Parents WhatsApp Group"></label>' +
      '<label class="fld">Description<input class="in" name="description" maxlength="240" placeholder="What is this link for?"></label>' +
      '<label class="fld">Invitation or website URL<input class="in" name="external_url" type="url" required placeholder="https://…" maxlength="500"><small class="hint">Paste the exact group invitation or page link. Diviro detects WhatsApp, Discord and Telegram automatically. For WhatsApp groups, use the group invitation link, not a personal wa.me chat link.</small></label>' +
      '<label class="fld">Audience<select class="in" name="audience"><option value="all">Everyone</option><option value="students">Students</option><option value="teachers">Teachers and admins</option></select></label>' +
      '<button class="btn block" type="submit">Add link</button></form></details>';
    html += '<section class="community-admin-foot"><div><span class="community-eyebrow">SCHOOL ADMIN</span><h3>Manage links</h3><p>Remove a link permanently when your school no longer uses it.</p></div><div class="community-manage-list">';
    services.forEach((c) => {
      const type = serviceFor(c.external_url);
      html += '<div class="community-manage-row"><b>' + esc(c.name) + '</b><small>' + esc(serviceName(type)) + ' · ' + esc(audienceName(c.audience)) + '</small><button class="btn s danger" data-act="communityDelete" data-id="' + esc(c.id) + '">Delete</button></div>';
    });
    html += '</div></section>';
  }
  html += '</section></div>';
  return { title: 'School Community', wide: true, html };
}, { need: 'auth' });

forms.communityAdd = async (f, d) => {
  let url;
  try {
    const parsed = new URL((d.external_url || '').trim());
    if (parsed.protocol !== 'https:') throw new Error();
    url = parsed.href;
  } catch (_) {
    throw new Error('Enter a valid secure https:// link.');
  }
  const type = serviceFor(url);
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'wa.me' || host === 'api.whatsapp.com') {
    throw new Error('That is a personal WhatsApp chat link. Paste the WhatsApp group invitation link instead (chat.whatsapp.com).');
  }
  if (type === 'whatsapp' && host !== 'chat.whatsapp.com') {
    throw new Error('For WhatsApp groups, paste the group invitation URL from chat.whatsapp.com. Personal chat links are not accepted.');
  }
  if (type === 'discord' && !(host === 'discord.gg' || (host === 'discord.com' && new URL(url).pathname.startsWith('/invite/')))) {
    throw new Error('Paste a Discord server invitation link (discord.gg or discord.com/invite).');
  }
  const created = await api.from('community_channels').insert({
    school_id: sel.id, name: d.name.trim(), description: (d.description || '').trim(),
    channel_type: type, audience: d.audience, external_url: url, created_by: me.user.id, is_active: true
  });
  if (!created) throw new Error('The link could not be saved.');
  toast('Link added');
  f.reset();
  document.querySelector('.community-add-panel')?.removeAttribute('open');
  rerender();
};
acts.communityDelete = async (el) => {
  if (!(await confirmBox({ title: 'Delete this link permanently?', msg: 'This removes the link from your school community. This cannot be undone.', ok: 'Delete', danger: true }))) return;
  await api.from('community_channels').delete().eq('id', el.dataset.id).eq('school_id', sel.id);
  toast('Link deleted');
  const { rerender } = await import('./core.js');
  rerender();
};
