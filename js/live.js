// Live updates, like a chat app: the database tells us when something changes and the screen updates in place.
// A slow check every 20 seconds is the backup if the connection drops.
import * as api from './api.js';
import { CFG } from './config.js';
import { route, sel } from './core.js';

const TABLES = ['notes', 'notices', 'projects', 'library_items', 'project_comments', 'result_sets', 'community_channels', 'community_messages'];
let ws = null, hb = null, retry = 0, forSchool = null, refN = 0, timer = null;
const refresh = () => { clearTimeout(timer); timer = setTimeout(() => route('soft'), 350); };

function open() {
  const sid = sel ? sel.id : null; forSchool = sid;
  try { if (ws) { ws.onclose = null; ws.close(); } } catch (_) { /* ignore */ }
  clearInterval(hb);
  if (!sid || document.hidden) { ws = null; return; }
  try { ws = new WebSocket(CFG.URL.replace('https://', 'wss://') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(CFG.KEY) + '&vsn=1.0.0'); } catch (_) { return; }
  ws.onopen = () => {
    retry = 0;
    const tok = (api.session() && api.session().access_token) || CFG.KEY;
    const changes = TABLES.map((t) => ({ event: '*', schema: 'public', table: t, filter: 'school_id=eq.' + sid })).concat([{ event: '*', schema: 'public', table: 'schools', filter: 'id=eq.' + sid }]);
    ws.send(JSON.stringify({ topic: 'realtime:school-' + sid, event: 'phx_join', payload: { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, postgres_changes: changes }, access_token: tok }, ref: String(++refN) }));
    hb = setInterval(() => { try { ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++refN) })); } catch (_) { /* ignore */ } }, 25000);
  };
  ws.onmessage = (m) => { try { const d = JSON.parse(m.data); if (d.event === 'postgres_changes') { const table = d.payload && d.payload.data && d.payload.data.table; if (table === 'community_messages') window.dispatchEvent(new Event('diviro:live')); else refresh(); } } catch (_) { /* ignore */ } };
  ws.onclose = () => { clearInterval(hb); ws = null; retry = Math.min(retry + 1, 6); setTimeout(() => { if (!ws && !document.hidden) open(); }, 1000 * 2 ** retry); };
  ws.onerror = () => { try { ws.close(); } catch (_) { /* ignore */ } };
}

export function startLive() {
  open();
  setInterval(() => { if (document.hidden) return; if ((sel ? sel.id : null) !== forSchool || !ws) open(); route('soft'); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!ws) open(); refresh(); } });
  window.addEventListener('online', () => { open(); refresh(); });
  window.addEventListener('focus', refresh);
}
