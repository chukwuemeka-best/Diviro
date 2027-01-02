// DIVIRO Lesson Note Generator. Runs in the browser only: nothing is sent anywhere, no account needed.
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var form = $('#lnForm'), out = $('#lnOut'), bar = $('#lnBar'), empty = $('#lnEmpty'), toastEl = $('#toast');
  var KEY = 'diviro.lessonnote.draft';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var lines = function (s) { return String(s || '').split(/\r?\n/).map(function (x) { return x.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim(); }).filter(Boolean); };
  var lower = function (s) { return s.charAt(0).toLowerCase() + s.slice(1); };
  var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  var toast = function (m) { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.classList.remove('on'); }, 2200); };
  var learners = function (cls) { return /^Primary|Nursery|Basic/i.test(cls) ? 'pupils' : 'students'; };
  var fmtDate = function (v) { if (!v) return ''; var d = new Date(v + 'T00:00:00'); return isNaN(d) ? v : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };

  function split(total, weights) {
    var sum = weights.reduce(function (a, b) { return a + b; }, 0), res = weights.map(function (w) { return Math.max(1, Math.round(total * w / sum)); });
    var diff = total - res.reduce(function (a, b) { return a + b; }, 0), i = 0;
    while (diff !== 0 && i < 200) { var k = res.length - 1 - (i % res.length); if (diff > 0) { res[k]++; diff--; } else if (res[k] > 1) { res[k]--; diff++; } i++; }
    return res;
  }

  function data() {
    var f = form.elements, g = function (n) { return (f[n].value || '').trim(); };
    var methods = Array.prototype.slice.call(form.querySelectorAll('input[name=method]:checked')).map(function (x) { return x.value; });
    return { subject: g('subject'), cls: g('cls'), topic: g('topic'), sub: g('sub'), dur: parseInt(g('dur'), 10) || 40, date: g('date'), term: g('term'), school: g('school'), teacher: g('teacher'),
      points: lines(f.points.value), objectives: lines(f.objectives.value), materials: g('materials'), prior: g('prior'), ref: g('ref'), eval: lines(f.evalq.value), assign: lines(f.assign.value), methods: methods };
  }

  function build(d) {
    var L = learners(d.cls), T = d.topic, pts = d.points.slice(0, 6);
    if (!pts.length) pts = ['the meaning and importance of ' + T];
    var obj = d.objectives.length ? d.objectives : ['explain what is meant by ' + T].concat(pts.slice(0, 3).map(function (p) { return (/\b(is|are|has|have|fixes|carries|makes|helps|can|should|must|means|uses|gives|keeps|forms)\b/i.test(p) && p.split(/\s+/).length >= 4 ? 'state that ' : 'explain ') + lower(p); }), ['answer questions on ' + T + ' correctly']);
    var methods = d.methods.length ? d.methods : ['Explanation', 'Question and answer'];
    var mats = d.materials || 'Textbook, chalkboard or whiteboard, markers, charts';
    var prior = d.prior || ('The ' + L + ' have been taught topics related to ' + T + ' in earlier lessons.');
    var evalq = d.eval.length ? d.eval : ['Explain what is meant by ' + T + '.'].concat(pts.slice(0, 4).map(function (p) { return 'Explain: ' + lower(p) + '.'; }));
    var assign = d.assign.length ? d.assign : ['Write short notes on ' + T + ' in your notebook.'].concat(d.eval.length ? [] : ['Answer any two of the evaluation questions at home.']);
    var mins = split(d.dur, [1.2].concat(pts.map(function () { return 5 / pts.length * 1; }), [1.6, 1]));
    var steps = [];
    steps.push({ n: 'Introduction', t: 'Greets the ' + L + ', revises the last lesson and asks a few questions. Introduces the topic "' + T + '" and states the objectives.', p: 'Answer the questions and listen to the topic and objectives.', m: mins[0] });
    pts.forEach(function (p, i) {
      steps.push({ n: 'Step ' + (i + 1), t: 'Teaches ' + lower(p) + ' using ' + methods.map(lower).join(' and ') + '. Writes the key points on the board and gives examples.', p: 'Listen, copy the key points, give examples and ask questions.', k: p, m: mins[i + 1] });
    });
    steps.push({ n: 'Evaluation', t: 'Asks the evaluation questions and corrects wrong answers.', p: 'Answer the questions orally and in writing.', m: mins[mins.length - 2] });
    steps.push({ n: 'Conclusion', t: 'Summarises the lesson, marks the notes and gives the assignment.', p: 'Copy the summary and write down the assignment.', m: mins[mins.length - 1] });
    return { d: d, L: L, obj: obj, methods: methods, mats: mats, prior: prior, evalq: evalq, assign: assign, steps: steps, pts: pts };
  }

  function html(b) {
    var d = b.d, meta = [['Subject', d.subject], ['Class', d.cls], ['Topic', d.topic + (d.sub ? ': ' + d.sub : '')], ['Duration', d.dur + ' minutes'], ['Date', fmtDate(d.date)], ['Term', d.term], ['Teacher', d.teacher], ['School', d.school]].filter(function (x) { return x[1]; });
    var h = '<h1>Lesson Note</h1><p class="sub">' + esc([d.subject, d.cls].filter(Boolean).join(' · ')) + '</p>';
    h += '<div class="meta">' + meta.map(function (m) { return '<div><b>' + esc(m[0]) + '</b>' + esc(m[1]) + '</div>'; }).join('') + '</div>';
    h += '<h3>Behavioural objectives</h3><p>By the end of the lesson, the ' + b.L + ' should be able to:</p><ol>' + b.obj.map(function (o) { return '<li>' + esc(cap(o)) + '</li>'; }).join('') + '</ol>';
    h += '<h3>Previous knowledge</h3><p>' + esc(b.prior) + '</p>';
    h += '<h3>Instructional materials</h3><p>' + esc(b.mats) + '</p>';
    h += '<h3>Teaching methods</h3><p>' + esc(b.methods.join(', ')) + '</p>';
    if (d.ref) h += '<h3>Reference</h3><p>' + esc(d.ref) + '</p>';
    h += '<h3>Presentation</h3><div class="tw"><table><thead><tr><th style="width:15%">Step</th><th>Teacher\'s activity</th><th>' + cap(b.L) + '\' activity</th><th style="width:22%">Teaching points</th></tr></thead><tbody>' +
      b.steps.map(function (s) { return '<tr><td><b>' + esc(s.n) + '</b><br><small>' + s.m + ' min</small></td><td>' + esc(s.t) + '</td><td>' + esc(s.p) + '</td><td>' + esc(s.k ? cap(s.k) : '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    h += '<h3>Evaluation</h3><ol>' + b.evalq.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol>';
    h += '<h3>Summary</h3><ul>' + b.pts.map(function (p) { return '<li>' + esc(cap(p)) + '</li>'; }).join('') + '</ul>';
    h += '<h3>Assignment</h3><ol>' + b.assign.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ol>';
    return h;
  }

  function text() {
    var c = out.cloneNode(true);
    c.querySelectorAll('h1,h3,p,li,tr,.meta div').forEach(function (e) { e.appendChild(document.createTextNode('\n')); });
    c.querySelectorAll('td,th').forEach(function (e) { e.appendChild(document.createTextNode('  |  ')); });
    return c.textContent.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim();
  }

  function render() {
    var d = data();
    if (!d.subject || !d.topic) { toast('Please add the subject and the topic'); (d.subject ? form.elements.topic : form.elements.subject).focus(); return false; }
    out.innerHTML = html(build(d)); out.hidden = false; bar.hidden = false; empty.hidden = true;
    try { localStorage.setItem(KEY, JSON.stringify(serialise())); } catch (e) { /* storage may be blocked */ }
    if (matchMedia('(max-width:940px)').matches) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }

  function serialise() { var o = {}; Array.prototype.forEach.call(form.elements, function (e) { if (!e.name) return; if (e.type === 'checkbox') { (o[e.name] = o[e.name] || []); if (e.checked) o[e.name].push(e.value); } else o[e.name] = e.value; }); return o; }
  function restore() { try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!o) return; Array.prototype.forEach.call(form.elements, function (e) { if (!e.name || !(e.name in o)) return; if (e.type === 'checkbox') e.checked = o[e.name].indexOf(e.value) > -1; else e.value = o[e.name]; }); } catch (e) { /* ignore */ } }

  function copy(str, ok) {
    var done = function () { toast(ok); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(str).then(done, function () { fallback(str, done); }); else fallback(str, done);
  }
  function fallback(str, done) { var t = document.createElement('textarea'); t.value = str; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Could not copy. Select the text and copy it.'); } document.body.removeChild(t); }

  function wordDoc() {
    var css = 'body{font-family:Calibri,Arial,sans-serif;font-size:11pt}h1{text-align:center;font-size:18pt}h3{font-size:10pt;text-transform:uppercase;color:#4A2A86;border-bottom:1px solid #ccc}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5px;vertical-align:top;font-size:10pt}th{background:#eee}.meta div{display:inline-block;width:48%;padding:3px 0}.meta b{font-size:8pt;text-transform:uppercase;color:#666;display:block}';
    var blob = new Blob(['\ufeff<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>' + css + '</style></head><body>' + out.innerHTML + '</body></html>'], { type: 'application/msword' });
    var a = document.createElement('a'), name = (form.elements.topic.value || 'lesson-note').trim().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    a.href = URL.createObjectURL(blob); a.download = 'lesson-note-' + name + '.doc'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); render(); });
  $('#lnSample').addEventListener('click', function () {
    var f = form.elements; f.subject.value = 'Basic Science'; f.cls.value = 'Primary 5'; f.topic.value = 'Parts of a flowering plant'; f.dur.value = '40';
    f.points.value = 'The root fixes the plant and absorbs water\nThe stem carries water and food\nThe leaf makes food for the plant\nThe flower helps the plant to reproduce';
    f.materials.value = 'A real plant, chart of a flowering plant, chalkboard, textbook'; f.ref.value = 'Basic Science for Primary Schools, Book 5'; render();
  });
  $('#lnCopy').addEventListener('click', function () { copy(text(), 'Lesson note copied'); });
  $('#lnPrint').addEventListener('click', function () { window.print(); });
  $('#lnWord').addEventListener('click', wordDoc);
  $('#lnEdit').addEventListener('click', function () { out.contentEditable = 'true'; out.focus(); toast('You can now click in the note and edit it'); });
  $('#lnReset').addEventListener('click', function () { form.reset(); out.hidden = true; bar.hidden = true; empty.hidden = false; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } });
  restore();
})();
