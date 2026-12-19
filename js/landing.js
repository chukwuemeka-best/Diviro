// The public website: what a visitor sees first.
import { addRoute, go, me, sel, homePath, needsName } from './core.js';
import { ic, logoMark, acts, esc, toast, sheet, copyText } from './ui.js';
import { CFG } from './config.js';

let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
window.addEventListener('appinstalled', () => { deferred = null; toast('DIVIRO is on your home screen'); });
const UA = navigator.userAgent;
const isIOS = /iphone|ipad|ipod/i.test(UA);
const inApp = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|Snapchat|Twitter|GSA\/|Telegram|WhatsApp/i.test(UA) || (/; wv\)/.test(UA) && !/Chrome\/\d+\.\d+\.\d+\.\d+ Mobile Safari/.test(UA));
const linkBtn = `<button class="btn block" style="margin-top:12px" data-act="copyhere">Copy the link</button>`;
acts.copyhere = () => copyText(location.href.split('#')[0]);
acts.install = async () => {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) { toast('DIVIRO is already installed'); return; }
  if (deferred) { deferred.prompt(); try { await deferred.userChoice; } catch (_) { /* ignore */ } deferred = null; return; }
  if (inApp) { sheet(`<h3>Open DIVIRO in your browser first</h3><p class="muted">Apps like WhatsApp, Facebook and Instagram open links in their own small browser, which cannot install apps.</p><ol class="small" style="line-height:1.8"><li>Tap the <b>three dots</b> (or the Share button) at the top.</li><li>Choose <b>Open in Chrome</b> (on iPhone: <b>Open in Safari</b>).</li><li>Press <b>Install app</b> again.</li></ol>${linkBtn}`); return; }
  if (isIOS) { sheet(`<h3>Add DIVIRO to your home screen</h3><p class="muted">On iPhone, open this page in <b>Safari</b>, tap the <b>Share</b> button (the square with an arrow), scroll down and tap <b>Add to Home Screen</b>.</p>${linkBtn}`); return; }
  sheet(`<h3>Install DIVIRO</h3><p class="muted">Your browser did not offer the install box yet. Try this:</p><ol class="small" style="line-height:1.8"><li>Use <b>Google Chrome</b> (or Samsung Internet).</li><li>Tap the <b>three dots</b> at the top right, then <b>Install app</b> or <b>Add to Home screen</b>.</li><li>No such option? Stay on this page for a few seconds and try again. If DIVIRO is already on your phone, open it from your app list.</li></ol>${linkBtn}`);
};

const FEATS = [['layers', 'Every note in its place', 'Year, term, class, subject. Students find any lesson in seconds.'], ['wifi', 'Opens without internet', 'Save notes once. They open on a bus, in a village, anywhere.'], ['print', 'A test in one tap', 'Teachers turn any note into a printable test with a marking scheme.'], ['spk', 'Listen to any note', 'Read aloud, so students can rest their eyes and still learn.'], ['qz', 'Test yourself', 'Practice questions and flashcards made from each note, the same for every student.'], ['bk', 'School and general library', 'Past questions, novels and textbooks, readable online.']];

addRoute('/about', landing, { full: true });
addRoute('/', async () => {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return { redirect: me.user ? (me.profile ? (me.profile.role === 'admin' ? '/admin' : me.profile.role === 'teacher' ? '/mine' : '/home') : me.owner ? '/owner' : needsName() ? '/onboard' : sel ? '/home' : '/schools') : sel ? '/home' : '/schools' };
  return landing();
}, { full: true });

function landing() {
  const html = `<div class="lp"><div class="bg" aria-hidden="true"><i class="o1"></i><i class="o2"></i><i class="o3"></i><i class="grid"></i></div>
  <header class="xh"><a class="xb" href="#/about" style="text-decoration:none">${logoMark(34)}DIVIRO</a><nav><a href="#/about" data-sc="feat">Features</a><a href="#/about" data-sc="res">Results</a><a href="#/about" data-sc="price">Price</a><a href="#/signin">Sign in</a></nav><button class="xbtn s" data-act="install">${ic('down', 16)} Install app</button></header>
  <section class="hero2" id="hero"><div><span class="chip2"><i></i>Notes and results for every school</span><h1>Every note.<br><em>Every student.</em></h1><p class="lead">DIVIRO puts your school’s lessons, notices, past questions and exam results in every student’s pocket. Simple to use, even without internet.</p>
  <div class="cta">${me.user || sel ? `<a class="xbtn big" href="#${homePath()}">${me.user ? 'Open my account' : 'Open ' + esc(sel.name)}</a><a class="xbtn ghost big" href="#/schools">Find my school</a>` : `<a class="xbtn big" href="#/schools">Find my school</a><button class="xbtn ghost big" data-act="install">${ic('down', 18)} Install app</button>`}</div><p class="fine">Free for students to read. No account needed. Works on phone, tablet, laptop and TV.</p></div>
  <div class="scene3d"><div class="sc" id="sc"><div class="win"><div class="wbar"><i></i><i></i><i></i><span>diviro.com.ng / your-school</span></div><div class="wapp"><div class="wtop"><b>${logoMark(22)}DIVIRO</b><div class="wtabs"><span>Notes</span><span>Library</span><span>Results</span><span>Showcase</span></div></div>
  <div class="wwel"><div><small>Sample school</small><h3>Welcome back,<br><em>Teacher!</em></h3><p>Upload notes, post notices and publish results.</p><span class="wpill">Open dashboard</span></div><div class="bld"><b></b><b></b><b></b><s></s></div></div>
  <div class="wst"><div><strong>250</strong><small>Students reading</small></div><div><strong>24</strong><small>Notes this term</small></div><div><strong>98%</strong><small>Results viewed</small></div></div>
  <div class="wact"><h5>Recent activity</h5><p><i></i>New note: Cell structure<em>2m</em></p><p><i class="b"></i>Notice: Exam timetable<em>15m</em></p><p><i class="c"></i>Results published: JSS 3<em>1h</em></p></div></div></div>
  <div class="ph"><div class="phs"><div class="y1"><small>SS 1 · Biology</small><b>Cell structure</b></div><div class="y2"><span>Flashcards</span><span>Quiz</span><span>Summary</span></div><div class="y3">Listen</div></div></div>
  <div class="fl f1">${ic('wifi', 14)} Opens offline</div><div class="fl f2">${ic('print', 14)} Test in one tap</div><div class="fl f3">${ic('qz', 14)} Practice questions</div></div></div></section>
  <section id="feat" class="sec2"><h2 class="rv">Everything a school needs, <em>nothing it does not</em></h2><div class="g3">${FEATS.map((f, i) => `<div class="fc rv" style="--d:${i * 70}ms"><span class="fi">${ic(f[0], 22)}</span><h4>${f[1]}</h4><p>${f[2]}</p></div>`).join('')}</div></section>
  <section id="res" class="sec2"><div class="row3"><div class="rv"><span class="chip2"><i></i>Exam results</span><h2 style="margin-top:14px">Students check their own result. <em>Nobody else’s.</em></h2><p class="nn">Your school uploads its Excel file once. DIVIRO shows each student only their own result, using their school, number and private PIN. Pick one of five designs, add your logo, and print the PIN cards.</p><ul class="ul"><li>Two students with the same name? Each one is kept safely.</li><li>Absent students show as “Abs”, never as zero.</li><li>You preview everything before it goes live, and can hide it at any time.</li></ul><p style="margin-top:18px"><a class="xbtn" href="#/results">Check my result</a></p></div>
  <div class="rv"><div class="rcard"><small>Sample result</small><b>Baptist High School</b>${[['Mathematics', 86], ['English', 74], ['Biology', 91], ['Civic Education', 68]].map(([s, n]) => `<div class="rr"><span>${s}</span><i style="--w:${n}%"></i><em>${n}</em></div>`).join('')}</div></div></div></section>
  <section id="price" class="sec2"><h2 class="rv">Start free. <em>Upgrade when you are ready.</em></h2><div class="g2"><div class="fc price rv"><h4>Free plan</h4><strong>₦0<small> / forever</small></strong><p>100 MB of storage and up to 20 accounts. No AI tools. Upgrade any time and nothing is lost.</p></div><div class="fc price rv"><h4>Pro · Secondary school</h4><strong>₦105,000<small> / year</small></strong><p>₦35,000 per term. 1 GB of storage.</p></div><div class="fc price rv" style="--d:80ms"><h4>Pro · Primary school</h4><strong>₦75,000<small> / year</small></strong><p>₦25,000 per term. 700 MB of storage.</p></div></div><p class="nn rv" style="margin-top:18px">No registration fee. Need more space? Add 1 GB for ₦6,000 a year. Students always read for free. You can export all your school’s data at any time.</p></section>
  <section class="sec2"><div class="band rv"><h2>Is your school ready?</h2><p>Register in two minutes. Teachers upload notes. Students read them.</p><a class="xbtn big" href="#/signup?as=school">Register your school</a></div></section>
  <footer class="foot2"><div>© DIVIRO</div><div><a href="about.html">About</a> · <a href="services.html">Services</a> · <a href="articles/">Blog</a> · <a href="contact.html">Contact</a> · <a href="privacy.html">Privacy Policy</a> · <a href="terms.html">Terms of Service</a>${CFG.SUPPORT_EMAIL ? ' · <a href="mailto:' + esc(CFG.SUPPORT_EMAIL) + '">' + esc(CFG.SUPPORT_EMAIL) + '</a>' : ''}${CFG.SUPPORT_PHONE ? ' · ' + esc(CFG.SUPPORT_PHONE) : ''}</div></footer></div>`;
  return {
    full: true, html,
    after() {
      const root = document.querySelector('.lp'); const sc = document.getElementById('sc'); const hero = document.getElementById('hero');
      root.addEventListener('click', (e) => { const a = e.target.closest('[data-sc]'); if (a) { e.preventDefault(); const t = document.getElementById(a.dataset.sc); if (t) t.scrollIntoView({ behavior: 'smooth' }); } });
      if (hero && sc) {
        hero.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const r = hero.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; sc.style.setProperty('--ry', (-14 + x * 14) + 'deg'); sc.style.setProperty('--rx', (6 - y * 10) + 'deg'); });
        hero.addEventListener('pointerleave', () => { sc.style.removeProperty('--ry'); sc.style.removeProperty('--rx'); });
      }
      const items = [...document.querySelectorAll('.lp .rv')];
      if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('shw'); io.unobserve(en.target); } }), { threshold: .12 }); items.forEach((n) => io.observe(n)); }
      else items.forEach((n) => n.classList.add('shw'));
    },
  };
}
