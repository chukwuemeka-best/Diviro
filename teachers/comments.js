// DIVIRO Report Card Comment Generator. Runs in the browser only: nothing is sent anywhere, no account needed.
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var form = $('#rcForm'), list = $('#rcList'), empty = $('#rcEmpty'), toastEl = $('#toast');
  var toast = function (m) { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.classList.remove('on'); }, 2000); };
  var pick = function (a, used) { var c = a.filter(function (x) { return !used || used.indexOf(x) < 0; }); c = c.length ? c : a; var v = c[Math.floor(Math.random() * c.length)]; if (used) used.push(v); return v; };
  var shuffle = function (a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

  // {N} name, {He} he/she/they, {he}, {His} his/her/their, {his}, {Him}, {him}
  var OPEN = {
    excellent: ['{N} has had an outstanding {term}.', '{N} has produced excellent results this {term}.', 'It is a pleasure to report on {N}\'s excellent performance this {term}.'],
    verygood: ['{N} has performed very well this {term}.', '{N} has had a very good {term} and is making strong progress.', '{N} has achieved very pleasing results this {term}.'],
    good: ['{N} has made good progress this {term}.', '{N} has had a good {term}.', '{N}\'s performance this {term} has been good.'],
    fair: ['{N} has shown average performance this {term}.', '{N} has made some progress this {term}, but there is room for improvement.', '{N}\'s results this {term} are fair.'],
    weak: ['{N} has found this {term} challenging.', '{N}\'s performance this {term} is below expectation.', '{N} needs more support to reach {his} full potential.']
  };
  var STR = {
    punctual: '{He} is always punctual and ready to learn.', attitude: '{His} attitude to work is very positive.', participation: '{He} takes an active part in class discussions.',
    neat: '{His} work is neat and well organised.', homework: '{He} completes assignments promptly.', leadership: '{He} shows good leadership qualities.',
    respect: '{He} is respectful to teachers and classmates.', reading: '{He} reads with confidence and understanding.', numeracy: '{He} handles numerical work with confidence.',
    creative: '{He} is creative and imaginative.', sports: '{He} contributes positively to sports and group activities.', helpful: '{He} is helpful and works well with others.'
  };
  var IMP = {
    talks: '{He} should reduce unnecessary talking in class.', attention: '{He} needs to concentrate better during lessons.', homework: '{He} should submit assignments on time.',
    handwriting: '{His} handwriting needs more care.', reading: '{He} should read more regularly to improve {his} fluency.', maths: '{He} needs more practice in mathematics.',
    punctual: '{He} must improve {his} punctuality.', revision: '{He} would benefit from more regular revision at home.', participation: '{He} should take a more active part in class.', confidence: '{He} should be more confident in answering questions.'
  };
  var CLOSE = {
    warm: { excellent: ['Keep up the excellent work, {N}!', 'Well done, {N}. We are very proud of you.'], verygood: ['Well done, {N}. Keep it up!', 'Keep working hard, {N}, and the sky is the limit.'], good: ['Keep working hard, {N}. You can do even better.', 'Well done so far, {N}. Keep going!'], fair: ['With a little more effort, {N} can do much better.', 'We believe in you, {N}. Keep trying.'], weak: ['We will support {N} and believe {he} can improve.', 'With effort and support, {N} will do better next term.'] },
    formal: { excellent: ['{He} is encouraged to sustain this high standard.', 'This standard of performance is commendable.'], verygood: ['{He} is encouraged to keep up this standard.', 'This is a commendable performance.'], good: ['{He} is encouraged to aim higher next term.', 'With continued effort, {he} will improve further.'], fair: ['{He} is advised to put in more effort next term.', 'Greater consistency is required for better results.'], weak: ['{He} requires closer attention and support from school and home.', 'Urgent improvement is needed next term.'] },
    firm: { excellent: ['Do not relax; {he} can still achieve more.', 'Keep the standard high next term.'], verygood: ['With greater focus, {he} can reach the top.', 'More consistency will take {him} even higher.'], good: ['With greater effort, {he} can achieve much more next term.', '{He} has the ability; {he} must now use it consistently.'], fair: ['{He} must work harder and be more serious next term.', 'More effort and less distraction will bring better results.'], weak: ['{He} must put in far more effort next term.', 'Serious improvement is expected next term, with support from home.'] }
  };
  var PR = { he: { He: 'He', he: 'he', His: 'His', his: 'his', Him: 'Him', him: 'him' }, she: { He: 'She', he: 'she', His: 'Her', his: 'her', Him: 'Her', him: 'her' }, they: { He: 'They', he: 'they', His: 'Their', his: 'their', Him: 'Them', him: 'them' } };

  function fill(s, name, pr, term) { return s.replace(/\{N\}/g, name).replace(/\{term\}/g, term).replace(/\{(He|he|His|his|Him|him)\}/g, function (_, k) { return PR[pr][k]; }).replace(/\s+([.,!])/g, '$1'); }
  function checked(n) { return Array.prototype.slice.call(form.querySelectorAll('input[name=' + n + ']:checked')).map(function (x) { return x.value; }); }

  function one() {
    var f = form.elements, name = (f.name.value || 'The student').trim(), pr = f.pron.value, lvl = f.level.value, term = f.term.value, style = f.style.value;
    var sts = shuffle(checked('str')).slice(0, 3), imp = shuffle(checked('imp')).slice(0, 2);
    var parts = [pick(OPEN[lvl])];
    if (style === 'short') { if (sts.length) parts.push(STR[sts[0]]); else if (imp.length) parts.push(IMP[imp[0]]); parts.push(pick(CLOSE.warm[lvl])); }
    else {
      sts.forEach(function (k) { parts.push(STR[k]); });
      imp.forEach(function (k) { parts.push(IMP[k]); });
      parts.push(pick(CLOSE[style === 'warm' || style === 'formal' ? style : 'firm'][lvl]));
    }
    return fill(parts.join(' '), name, pr, term);
  }
  function make() {
    if (!form.elements.name.value.trim()) { toast('Please type the student\'s first name'); form.elements.name.focus(); return; }
    var seen = {}, res = [], tries = 0;
    while (res.length < 3 && tries++ < 40) { var c = one(); if (!seen[c]) { seen[c] = 1; res.push(c); } }
    list.innerHTML = res.map(function (c, i) { return '<div class="opt"><div class="n">Option ' + (i + 1) + '<span class="cnt">' + c.split(/\s+/).length + ' words</span></div><p contenteditable="true" spellcheck="true">' + c.replace(/[&<>]/g, function (x) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]; }) + '</p><button type="button" class="btn out sm cp">Copy comment</button></div>'; }).join('');
    list.hidden = false; empty.hidden = true; $('#rcMore').hidden = false;
    if (matchMedia('(max-width:940px)').matches) list.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function copy(str) {
    var ok = function () { toast('Comment copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(str).then(ok, function () { fb(str, ok); }); else fb(str, ok);
  }
  function fb(str, ok) { var t = document.createElement('textarea'); t.value = str; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); ok(); } catch (e) { toast('Could not copy. Select the text and copy it.'); } document.body.removeChild(t); }

  form.addEventListener('submit', function (e) { e.preventDefault(); make(); });
  $('#rcMore').addEventListener('click', make);
  $('#rcNext').addEventListener('click', function () { form.elements.name.value = ''; form.elements.name.focus(); window.scrollTo({ top: form.getBoundingClientRect().top + scrollY - 90, behavior: 'smooth' }); });
  list.addEventListener('click', function (e) { var b = e.target.closest('.cp'); if (b) copy(b.parentNode.querySelector('p').textContent.trim()); });
  list.addEventListener('input', function (e) { var p = e.target.closest('p'); if (p) p.parentNode.querySelector('.cnt').textContent = p.textContent.trim().split(/\s+/).length + ' words'; });
})();
