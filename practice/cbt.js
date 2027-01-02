/* DIVIRO free CBT practice. Runs in the browser. No account. Questions come from /practice/data/*.json */
(function(){
'use strict';
var root=document.getElementById('cbt');if(!root)return;
var EXAM=root.dataset.exam,SLUG=root.dataset.subject,NAME=root.dataset.name;
var HK='diviro.cbt.history',SK='diviro.cbt.session.'+EXAM+'.'+SLUG;
var bank=[],S=null,ov=null,timer=null,filter='all',palOpen=false;
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function ls(k,v){try{if(v===undefined){var r=localStorage.getItem(k);return r?JSON.parse(r):null}if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}}
function byId(id){for(var i=0;i<bank.length;i++)if(bank[i].id===id)return bank[i];return null}
function shuffle(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}return a}
function fmt(sec){sec=Math.max(0,Math.round(sec));var m=Math.floor(sec/60),s=sec%60;return m+':'+(s<10?'0':'')+s}
function letter(i){return 'ABCD'.charAt(i)}
function srcLabel(q){return q.source==='past-verified'?'<span class="cbt-tag past">Verified past question'+(q.year?' '+esc(q.year):'')+'</span>':'<span class="cbt-tag orig">Original practice question</span>'}
function grade(p){var g=[[75,'A1','Excellent'],[70,'B2','Very good'],[65,'B3','Good'],[60,'C4','Credit'],[55,'C5','Credit'],[50,'C6','Credit'],[45,'D7','Pass'],[40,'E8','Pass']];for(var i=0;i<g.length;i++)if(p>=g[i][0])return{c:g[i][1],t:g[i][2]};return{c:'F9',t:'Fail'}}

/* ---------- setup ---------- */
function topics(){var m={};bank.forEach(function(q){m[q.topic]=(m[q.topic]||0)+1});return m}
function renderSetup(){
  var t=topics(),names=Object.keys(t),h=ls(HK)||[],mine=h.filter(function(x){return x.exam===EXAM&&x.slug===SLUG}).slice(0,5),res=ls(SK);
  var html='';
  if(res&&res.ids&&!res.done){html+='<div class="cbt-resume"><div><b>You have a test in progress</b><span>'+res.ids.length+' questions · '+Object.keys(res.ans).length+' answered</span></div><button class="btn pri" data-a="resume" type="button">Continue</button><button class="btn out" data-a="discard" type="button">Discard</button></div>'}
  html+='<div class="cbt-setup"><h2>Set up your practice</h2><p class="hint">'+bank.length+' questions available in '+esc(NAME)+'.</p>';
  html+='<fieldset><legend>Mode</legend><div class="cbt-seg"><label><input type="radio" name="mode" value="exam" checked><span><b>Exam mode</b><small>Timed. No hints. See answers at the end.</small></span></label><label><input type="radio" name="mode" value="practice"><span><b>Practice mode</b><small>No timer. See the answer and explanation after each question.</small></span></label></div></fieldset>';
  var opts=[10,20].filter(function(n){return n<bank.length}).map(function(n){return '<option value="'+n+'">'+n+' questions</option>'}).join('')+'<option value="'+bank.length+'">All '+bank.length+' questions</option>';
  html+='<div class="cbt-row"><label class="fld"><span>Number of questions</span><select id="cbN">'+opts+'</select></label><label class="fld"><span>Time (exam mode)</span><select id="cbT"><option value="1">1 minute per question</option><option value="0.75">45 seconds per question</option><option value="1.5">90 seconds per question</option></select></label></div>';
  html+='<fieldset><legend>Topics</legend><div class="cbt-chips">'+names.map(function(n){return '<label><input type="checkbox" name="topic" value="'+esc(n)+'" checked><span>'+esc(n)+' <em>'+t[n]+'</em></span></label>'}).join('')+'</div><button class="cbt-link" data-a="alltopics" type="button">Select all / none</button></fieldset>';
  html+='<div class="cbt-go"><button class="btn pri big" data-a="start" type="button">Start test</button></div><p class="cbt-err" id="cbErr" role="alert" hidden></p></div>';
  if(mine.length){html+='<div class="cbt-hist"><h3>Your recent scores</h3><ul>'+mine.map(function(x){return '<li><span>'+esc(x.date)+' · '+(x.mode==='exam'?'Exam':'Practice')+'</span><b>'+x.score+'/'+x.total+' ('+x.pct+'%)</b></li>'}).join('')+'</ul><button class="cbt-link" data-a="clearhist" type="button">Clear my scores</button><p class="hint">Scores are saved only on this device.</p></div>'}
  root.innerHTML=html;
}
function pickQuestions(ids,n){
  var pool=bank.filter(function(q){return ids.indexOf(q.topic)>-1});
  var sel=shuffle(pool).slice(0,n);
  // keep questions that share a passage next to each other
  var out=[],seen={};
  sel.forEach(function(q){if(q.passage){if(seen[q.passage])return;seen[q.passage]=1;sel.forEach(function(r){if(r.passage===q.passage)out.push(r)})}else out.push(q)});
  return out.map(function(q){return q.id});
}
function start(){
  var tp=[].slice.call(root.querySelectorAll('input[name=topic]:checked')).map(function(e){return e.value});
  var err=root.querySelector('#cbErr');
  if(!tp.length){err.textContent='Choose at least one topic.';err.hidden=false;return}
  var n=+root.querySelector('#cbN').value,mode=root.querySelector('input[name=mode]:checked').value,per=+root.querySelector('#cbT').value;
  var ids=pickQuestions(tp,n);
  begin(ids,mode,per)
}
function begin(ids,mode,per){
  S={ids:ids,ans:{},flag:{},i:0,mode:mode,exam:EXAM,slug:SLUG,began:Date.now(),dur:mode==='exam'?Math.round(ids.length*per*60):0,done:false};
  S.endAt=S.dur?Date.now()+S.dur*1000:0;save();openRunner()
}
function save(){if(S)ls(SK,S)}

/* ---------- runner ---------- */
function openRunner(){
  closeRunner(true);
  ov=document.createElement('div');ov.className='cbt-ov';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label',NAME+' practice test');
  document.body.appendChild(ov);document.documentElement.classList.add('cbt-lock');
  ov.addEventListener('click',onOv);document.addEventListener('keydown',onKey);
  if(S.done)renderResult();else{renderShell();renderQ();tick();timer=setInterval(tick,500)}
}
function closeRunner(quiet){
  if(timer){clearInterval(timer);timer=null}
  document.removeEventListener('keydown',onKey);
  if(ov){ov.remove();ov=null}document.documentElement.classList.remove('cbt-lock');
  if(!quiet)renderSetup()
}
function renderShell(){
  ov.innerHTML='<header class="cbt-hd"><button class="cbt-x" data-a="exit" type="button" aria-label="Leave test">&times;</button><div class="cbt-ti"><b>'+esc(NAME)+'</b><span>'+(EXAM==='waec'?'WAEC':'JAMB')+' practice · '+(S.mode==='exam'?'Exam mode':'Practice mode')+'</span></div><div class="cbt-clock" id="cbClock" aria-live="off"></div><button class="cbt-pbtn" data-a="pal" type="button">Questions</button><button class="btn pri sm" data-a="finish" type="button">Submit</button></header><div class="cbt-body"><main class="cbt-main" id="cbMain" tabindex="-1"></main><aside class="cbt-side" id="cbSide" aria-label="Question palette"></aside></div>'
}
function tick(){
  var c=ov&&ov.querySelector('#cbClock');if(!c)return;
  if(!S.dur){c.textContent='No timer';c.className='cbt-clock off';return}
  var left=(S.endAt-Date.now())/1000;
  if(left<=0){c.textContent='0:00';finish(true);return}
  c.textContent=fmt(left);c.className='cbt-clock'+(left<60?' bad':left<300?' warn':'')
}
function renderQ(){
  var q=byId(S.ids[S.i]),a=S.ans[q.id],locked=S.mode==='practice'&&a!=null,main=ov.querySelector('#cbMain');
  var h='<div class="cbt-meta"><span>Question '+(S.i+1)+' of '+S.ids.length+'</span>'+srcLabel(q)+'<span class="cbt-topic">'+esc(q.topic)+'</span></div>';
  if(q.passage)h+='<div class="cbt-pass"><b>Read the passage and answer the questions</b><p>'+esc(q.passage)+'</p></div>';
  h+='<h2 class="cbt-q" id="cbQ">'+esc(q.q)+'</h2><div class="cbt-opts" role="radiogroup" aria-labelledby="cbQ">';
  q.options.forEach(function(o,k){
    var cls='cbt-opt';if(a===k)cls+=' sel';
    if(locked){if(k===q.answer)cls+=' ok';else if(a===k)cls+=' no'}
    h+='<button type="button" role="radio" aria-checked="'+(a===k)+'" class="'+cls+'" data-a="opt" data-k="'+k+'"'+(locked?' disabled':'')+'><i>'+letter(k)+'</i><span>'+esc(o)+'</span></button>'
  });
  h+='</div>';
  if(locked)h+='<div class="cbt-exp '+(a===q.answer?'good':'bad')+'"><b>'+(a===q.answer?'Correct.':'Not quite. The correct answer is '+letter(q.answer)+': '+esc(q.options[q.answer])+'.')+'</b><p>'+esc(q.explain)+'</p></div>';
  h+='<div class="cbt-nav"><button class="btn out" data-a="prev" type="button"'+(S.i===0?' disabled':'')+'>Previous</button><button class="btn out'+(S.flag[q.id]?' flagged':'')+'" data-a="flag" type="button">'+(S.flag[q.id]?'Flagged':'Flag for review')+'</button>'+(S.i<S.ids.length-1?'<button class="btn pri" data-a="next" type="button">Next</button>':'<button class="btn pri" data-a="finish" type="button">Finish test</button>')+'</div><p class="cbt-keys">Keys: 1–4 or A–D to answer · ← → to move · F to flag</p>';
  main.innerHTML=h;renderPal();main.scrollTop=0
}
function renderPal(){
  var side=ov.querySelector('#cbSide'),ans=0;
  var h='<div class="cbt-ph"><b>Questions</b><button class="cbt-x sm" data-a="pal" type="button" aria-label="Close">&times;</button></div><div class="cbt-grid">';
  S.ids.forEach(function(id,i){var c='cbt-n';if(S.ans[id]!=null){c+=' done';ans++}if(S.flag[id])c+=' fl';if(i===S.i)c+=' cur';h+='<button type="button" class="'+c+'" data-a="go" data-i="'+i+'" aria-label="Question '+(i+1)+(S.ans[id]!=null?', answered':', not answered')+(S.flag[id]?', flagged':'')+'">'+(i+1)+'</button>'});
  h+='</div><div class="cbt-leg"><span><i class="done"></i>Answered '+ans+'</span><span><i></i>Not answered '+(S.ids.length-ans)+'</span><span><i class="fl"></i>Flagged</span></div>';
  side.innerHTML=h;side.classList.toggle('open',palOpen)
}
function onOv(e){
  var b=e.target.closest('[data-a]');if(!b||!ov.contains(b))return;var a=b.dataset.a;
  if(a==='opt')answer(+b.dataset.k);
  else if(a==='next')go(S.i+1);else if(a==='prev')go(S.i-1);
  else if(a==='go'){palOpen=false;go(+b.dataset.i)}
  else if(a==='flag'){var id=S.ids[S.i];S.flag[id]=!S.flag[id];save();renderQ()}
  else if(a==='pal'){palOpen=!palOpen;ov.querySelector('#cbSide').classList.toggle('open',palOpen)}
  else if(a==='finish')askFinish();
  else if(a==='exit')askExit();
  else if(a==='filter'){filter=b.dataset.f;renderResult()}
  else if(a==='retry')retryWrong();
  else if(a==='again'){ls(SK,null);S=null;closeRunner()}
  else if(a==='close'){closeRunner()}
}
function answer(k){var q=byId(S.ids[S.i]);if(S.mode==='practice'&&S.ans[q.id]!=null)return;S.ans[q.id]=k;save();renderQ()}
function go(i){if(i<0||i>=S.ids.length)return;S.i=i;save();renderQ()}
function onKey(e){
  if(!ov||S.done)return;if(ov.querySelector('.cbt-dlg'))return;
  var t=e.target;if(t&&/INPUT|SELECT|TEXTAREA/.test(t.tagName))return;
  var k=e.key.length===1?e.key.toLowerCase():'';
  if(k>='1'&&k<='4')answer(+k-1);else if(k>='a'&&k<='d')answer(k.charCodeAt(0)-97);
  else if(e.key==='ArrowRight')go(S.i+1);else if(e.key==='ArrowLeft')go(S.i-1);
  else if(k==='f'){var id=S.ids[S.i];S.flag[id]=!S.flag[id];save();renderQ()}
}
function dialog(title,msg,yes,no,onYes){
  var d=document.createElement('div');d.className='cbt-dlg';d.innerHTML='<div class="cbt-card" role="alertdialog" aria-labelledby="dgT"><h3 id="dgT">'+esc(title)+'</h3><p>'+msg+'</p><div><button class="btn out" type="button" data-n>'+esc(no)+'</button><button class="btn pri" type="button" data-y>'+esc(yes)+'</button></div></div>';
  ov.appendChild(d);d.querySelector('[data-y]').focus();
  d.querySelector('[data-n]').onclick=function(){d.remove()};
  d.querySelector('[data-y]').onclick=function(){d.remove();onYes()};
}
function askFinish(){
  var un=S.ids.filter(function(id){return S.ans[id]==null}).length,fl=S.ids.filter(function(id){return S.flag[id]}).length;
  var m=un?'You have <b>'+un+'</b> unanswered question'+(un>1?'s':'')+'.':'You have answered every question.';
  if(fl)m+=' <b>'+fl+'</b> flagged for review.';
  dialog('Submit your test?',m+' You cannot change answers after you submit.','Submit','Keep working',function(){finish(false)})
}
function askExit(){dialog('Leave this test?','Your progress is saved on this device. You can continue later from the practice page.','Leave','Stay',function(){closeRunner()})}
function finish(auto){
  if(S.done)return;S.done=true;S.took=Math.min(Math.round((Date.now()-S.began)/1000),S.dur||1e9);
  var sc=0;S.ids.forEach(function(id){if(S.ans[id]===byId(id).answer)sc++});S.score=sc;
  var h=ls(HK)||[];h.unshift({exam:EXAM,slug:SLUG,score:sc,total:S.ids.length,pct:Math.round(sc/S.ids.length*100),mode:S.mode,date:new Date().toISOString().slice(0,10)});ls(HK,h.slice(0,40));
  save();S.auto=!!auto;filter='all';palOpen=false;if(timer){clearInterval(timer);timer=null}renderResult()
}

/* ---------- result ---------- */
function renderResult(){
  var n=S.ids.length,sc=S.score,pct=Math.round(sc/n*100),un=0,byT={};
  S.ids.forEach(function(id){var q=byId(id);byT[q.topic]=byT[q.topic]||{r:0,t:0};byT[q.topic].t++;if(S.ans[id]===q.answer)byT[q.topic].r++;if(S.ans[id]==null)un++});
  var g=grade(pct),wrong=n-sc-un;
  var h='<header class="cbt-hd"><button class="cbt-x" data-a="close" type="button" aria-label="Close">&times;</button><div class="cbt-ti"><b>'+esc(NAME)+' · Results</b><span>'+(EXAM==='waec'?'WAEC':'JAMB')+' practice</span></div></header><div class="cbt-body res"><main class="cbt-main" tabindex="-1">';
  if(S.auto)h+='<p class="cbt-note">Time is up. Your test was submitted automatically.</p>';
  h+='<section class="cbt-score"><div class="ring" style="--p:'+pct+'"><b>'+pct+'%</b></div><div><h1>You scored '+sc+' out of '+n+'</h1>';
  if(EXAM==='waec')h+='<p class="big">Indicative WAEC grade: <b>'+g.c+'</b> ('+g.t+')</p>';
  else h+='<p class="big">JAMB-style score: <b>'+pct+'</b> out of 100</p>';
  h+='<p class="sub">'+sc+' correct · '+wrong+' wrong · '+un+' unanswered'+(S.took?' · '+fmt(S.took)+' used':'')+'</p><p class="fine">'+(EXAM==='waec'?'The grade uses the usual WAEC score bands on this short test. It shows where you stand. It is not a prediction of your real result.':'JAMB scores each subject out of 100. This short test only shows where you stand. It is not a prediction of your real score.')+'</p></div></section>';
  h+='<section class="cbt-bk"><h2>How you did by topic</h2>';
  Object.keys(byT).forEach(function(t){var x=byT[t],p=Math.round(x.r/x.t*100);h+='<div class="row"><span>'+esc(t)+'</span><div class="bar"><i style="width:'+p+'%" class="'+(p>=70?'g':p>=50?'m':'r')+'"></i></div><b>'+x.r+'/'+x.t+'</b></div>'});
  var weak=Object.keys(byT).filter(function(t){return byT[t].r/byT[t].t<.5});
  if(weak.length)h+='<p class="cbt-tip"><b>Work on next:</b> '+weak.map(esc).join(', ')+'.</p>';
  h+='</section><div class="cbt-acts">'+(wrong+un?'<button class="btn pri" data-a="retry" type="button">Retry the questions I missed</button>':'')+'<button class="btn out" data-a="again" type="button">Start a new test</button></div>';
  var fc={all:n,wrong:wrong,un:un,fl:S.ids.filter(function(id){return S.flag[id]}).length};
  h+='<section class="cbt-rev"><h2>Review your answers</h2><div class="cbt-tabs" role="tablist">'+[['all','All'],['wrong','Wrong'],['un','Unanswered'],['fl','Flagged']].map(function(f){return '<button type="button" role="tab" aria-selected="'+(filter===f[0])+'" class="'+(filter===f[0]?'on':'')+'" data-a="filter" data-f="'+f[0]+'">'+f[1]+' ('+fc[f[0]]+')</button>'}).join('')+'</div>';
  var shown=0;
  S.ids.forEach(function(id,i){
    var q=byId(id),a=S.ans[id],ok=a===q.answer;
    if(filter==='wrong'&&(ok||a==null))return;if(filter==='un'&&a!=null)return;if(filter==='fl'&&!S.flag[id])return;
    shown++;
    h+='<article class="cbt-rc '+(a==null?'un':ok?'ok':'no')+'"><div class="cbt-meta"><span>Question '+(i+1)+'</span>'+srcLabel(q)+'<span class="cbt-topic">'+esc(q.topic)+'</span><b class="st">'+(a==null?'Not answered':ok?'Correct':'Wrong')+'</b></div>'+(q.passage?'<div class="cbt-pass sm"><p>'+esc(q.passage)+'</p></div>':'')+'<p class="q">'+esc(q.q)+'</p><ul>'+q.options.map(function(o,k){var c=k===q.answer?'ok':(k===a?'no':'');return '<li class="'+c+'"><i>'+letter(k)+'</i><span>'+esc(o)+'</span>'+(k===q.answer?'<em>Correct answer</em>':k===a?'<em>Your answer</em>':'')+'</li>'}).join('')+'</ul><p class="ex"><b>Why:</b> '+esc(q.explain)+'</p></article>'
  });
  if(!shown)h+='<p class="hint">Nothing to show here.</p>';
  h+='</section><div class="cbt-cta"><h2>Studying with a school?</h2><p>DIVIRO gives your school notes, results and a Showcase in one app. Schools start free.</p><a class="btn org" href="/app/#/signup">Register your school free</a></div></main></div>';
  ov.innerHTML=h;var m=ov.querySelector('.cbt-main');if(m)m.scrollTop=0;
  var fl=ov.querySelector('.cbt-tabs .on');if(fl&&filter!=='all'){var r=ov.querySelector('.cbt-rev');if(r)r.scrollIntoView({block:'start'})}
}
function retryWrong(){
  var ids=S.ids.filter(function(id){return S.ans[id]!==byId(id).answer});
  if(!ids.length)return;begin(ids,'practice',0)
}

/* ---------- boot ---------- */
root.addEventListener('click',function(e){
  var b=e.target.closest('[data-a]');if(!b)return;var a=b.dataset.a;
  if(a==='start')start();
  else if(a==='resume'){S=ls(SK);if(S)openRunner()}
  else if(a==='discard'){ls(SK,null);renderSetup()}
  else if(a==='alltopics'){var bx=[].slice.call(root.querySelectorAll('input[name=topic]')),all=bx.every(function(x){return x.checked});bx.forEach(function(x){x.checked=!all})}
  else if(a==='clearhist'){var h=(ls(HK)||[]).filter(function(x){return !(x.exam===EXAM&&x.slug===SLUG)});ls(HK,h);renderSetup()}
});
root.innerHTML='<p class="hint">Loading questions…</p>';
fetch('/practice/data/'+SLUG+'.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){
  bank=d.questions.filter(function(q){return q.exam==='both'||q.exam===EXAM});
  var s=ls(SK);if(s&&s.done)ls(SK,null);
  renderSetup()
}).catch(function(){root.innerHTML='<p class="cbt-err">The questions could not load. Check your connection and refresh the page.</p>'});
})();
