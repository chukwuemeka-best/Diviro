// "Sign in with Google" using Google's own popup, so people see DIVIRO (not the Supabase address).
// If the popup cannot load (offline, blocked, in-app browser), the old button that redirects stays and still works.
import * as api from './api.js';
import { afterLogin } from './core.js';
import { toast } from './ui.js';

const CLIENT_ID = '241952225462-ue9bbof0d8bemfntts2sfmj3h2lemil2.apps.googleusercontent.com';
let loading = null;
const loadGis = () => loading || (loading = new Promise((res, rej) => {
  if (window.google && window.google.accounts && window.google.accounts.id) return res();
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => (window.google && window.google.accounts && window.google.accounts.id ? res() : rej(new Error('no gis')));
  s.onerror = () => rej(new Error('gis blocked')); document.head.appendChild(s);
  setTimeout(() => rej(new Error('gis slow')), 6000);
}));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function makeNonce() {
  const raw = hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
  return { raw, hashed };
}

// gate() runs before we use the Google answer (the sign-up page needs a name and username first). It returns true to go on.
export async function mountGoogle(gate) {
  const slot = document.getElementById('gslot'); if (!slot || slot.dataset.ready || slot.dataset.busy) return;
  slot.dataset.busy = '1';
  // The old redirect button stays switched off while the new Google popup loads, so the two never compete.
  // It is switched on only if the popup truly cannot be used.
  const useOld = () => { const b = slot.querySelector('[data-old]'); if (b) { b.disabled = false; b.style.opacity = ''; } };
  try {
    if (!navigator.onLine || !window.crypto || !crypto.subtle) return useOld();
    await loadGis();
    if (!document.getElementById('gslot')) return; // the page changed while loading
    const nonce = await makeNonce();
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID, nonce: nonce.hashed, ux_mode: 'popup', auto_select: false, itp_support: true, use_fedcm_for_button: true,
      callback: async (resp) => {
        try {
          if (gate && !gate()) return;
          if (!resp || !resp.credential) throw new Error('Google did not send your sign-in. Please try again.');
          await api.googleIdTokenSignIn(resp.credential, nonce.raw);
          toast('Signed in'); await afterLogin();
        } catch (e) { toast((e && e.message) || 'Google sign-in did not work. Please try again.', 'err'); }
      },
    });
    const box = document.createElement('div'); box.id = 'gbox'; box.style.cssText = 'display:flex;justify-content:center;min-height:44px';
    const signup = (location.hash || '').split('?')[0] === '#/signup';
    window.google.accounts.id.renderButton(box, { type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular', text: signup ? 'signup_with' : 'signin_with', logo_alignment: 'left', width: Math.min(400, Math.max(200, Math.floor(slot.clientWidth || 300))) });
    slot.dataset.ready = '1'; slot.innerHTML = ''; slot.appendChild(box);
  } catch (_) { useOld(); }
  finally { delete slot.dataset.busy; }
}
