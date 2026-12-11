import * as api from './api.js';
import { addRoute, sel, me, isAdmin, rerender } from './core.js';
import { esc, ic, toast, acts, forms, confirmBox, $ } from './ui.js';
let active=null, reply=null, messages=[];
const audienceName=a=>({all:'Everyone',students:'Students',teachers:'Teachers & admins'}[a]||'Everyone');
const serviceName=t=>({whatsapp:'WhatsApp',discord:'Discord',telegram:'Telegram',other:'External link'}[t]||'External link');
const when=v=>{const d=new Date(v);return Number.isNaN(d.getTime())?'':d.toLocaleString([],{dateStyle:'medium',timeStyle:'short'});};
function channel(c){
 const type=c.channel_type, icon=type==='whatsapp'?'message':type==='discord'?'messages':type==='telegram'?'send':type==='internal'?'users':'link';
 const details='<span class="community-channel-icon '+esc(type)+'">'+ic(icon,20)+'</span><span class="community-channel-copy"><b>'+esc(c.name)+'</b><small>'+esc(c.description||audienceName(c.audience))+'</small><em>'+esc(audienceName(c.audience))+'</em></span>';
 if(type==='internal')return '<button class="community-channel '+(active&&active.id===c.id?'selected':'')+'" data-act="communityOpen" data-id="'+esc(c.id)+'">'+details+ic('link',16)+'</button>';
 return '<a class="community-channel" href="'+esc(c.external_url)+'" target="_blank" rel="noopener noreferrer">'+details+ic('link',15)+'</a>';
}
function bubble(m){
 const own=m.author_id===me.user.id, q=m.reply_to?messages.find(x=>x.id===m.reply_to):null, gone=!!m.deleted_at;
 let tools='';
 if(!gone){tools='<div class="community-message-actions"><button data-act="communityReply" data-id="'+esc(m.id)+'">'+ic('message-circle',14)+' Reply</button>';
 if(own&&Date.now()-new Date(m.created_at).getTime()<900000)tools+='<button data-act="communityEdit" data-id="'+esc(m.id)+'">'+ic('file',14)+' Edit</button>';
 if(own||isAdmin())tools+='<button data-act="communityDelete" data-id="'+esc(m.id)+'">'+ic('trash',14)+' Delete</button>';
 tools+='</div>';}
 return '<article class="community-message '+(own?'mine':'')+'">'+(own?'':'<b class="community-message-author">'+esc(m.author_name||'School member')+'</b>')+(q?'<div class="community-reply-quote">'+esc(q.deleted_at?'Message deleted':q.body.slice(0,100))+'</div>':'')+'<div class="community-message-body">'+(gone?'<i>This message was deleted.</i>':esc(m.body).replace(/\n/g,'<br>'))+'</div><small class="community-message-meta">'+esc(when(m.created_at))+(m.edited_at?' · Edited':'')+'</small>'+tools+'</article>';
}
async function refreshMessages(scroll){
 if(!active||active.channel_type!=='internal')return;
 const host=$('#community-messages');if(!host)return;
 try{
  messages=await api.from('community_messages').select('*').eq('school_id',sel.id).eq('channel_id',active.id).order('created_at',false).limit(150);
  messages=messages.reverse();
  const bottom=host.scrollHeight-host.clientHeight-host.scrollTop<120;
  host.innerHTML=messages.length?messages.map(bubble).join(''):'<div class="community-empty-chat"><b>Start the conversation</b><small>Send the first message in this group.</small></div>';
  if(scroll||bottom)host.scrollTop=host.scrollHeight;
 }catch(e){host.innerHTML='<div class="community-empty-chat">'+esc(e.message||'Could not load messages.')+'</div>';}
}
function showReply(m){
 reply=m||null;const box=$('#community-replying');if(!box)return;
 box.hidden=!reply;
 box.innerHTML=reply?'<span>Replying to <b>'+esc(reply.author_name||'School member')+'</b><small>'+esc(reply.body.slice(0,90))+'</small></span><button type="button" data-act="communityCancelReply" aria-label="Cancel reply">'+ic('x',16)+'</button>':'';
 if(reply)$('#community-message-input')?.focus();
}
addRoute('/community',async()=>{
 if(!sel||!me.profile||!['admin','teacher','student'].includes(me.profile.role))return{title:'Community & Communication',html:'<div class="empty"><h3>School community unavailable</h3><p class="muted">Sign in with a school account.</p></div>'};
 const all=await api.from('community_channels').select('*').eq('school_id',sel.id).order('created_at',true).limit(100);
 const channels=isAdmin()?all:all.filter(c=>c.is_active);
 const groups=channels.filter(c=>c.channel_type==='internal'&&c.is_active);
 const external=channels.filter(c=>c.channel_type!=='internal'&&c.is_active);
 active=groups.find(c=>active&&c.id===active.id)||groups[0]||null;
 const admin=isAdmin();
 let html='<div class="community-page"><header class="community-hero"><div><span class="community-eyebrow">YOUR SCHOOL, CONNECTED</span><h2>Community &amp; Communication</h2><p>School conversations and the communication services your community already uses.</p></div><span class="community-hero-mark">'+ic('message-circle',36)+'</span></header><div class="community-layout"><aside class="community-sidebar"><div class="community-sidebar-head"><div><span class="community-eyebrow">SCHOOL CHANNELS</span><h3>Conversations</h3></div><b>'+groups.length+'</b></div><div class="community-channel-list">'+(groups.map(channel).join('')||'<p class="muted small">No Diviro groups yet.</p>')+'</div>';
 if(external.length)html+='<div class="community-sidebar-head"><h3>Connected services</h3></div><div class="community-channel-list">'+external.map(channel).join('')+'</div>';
 if(admin)html+='<details class="community-add-panel"><summary>＋ Add a channel</summary><form class="community-add-form" data-form="communityAdd"><label class="fld">Channel name<input class="in" name="name" required minlength="2" maxlength="70" placeholder="e.g. Parents’ Community"></label><label class="fld">Description<input class="in" name="description" maxlength="240"></label><label class="fld">Type<select class="in" name="channel_type"><option value="internal">Diviro group chat</option><option value="whatsapp">WhatsApp group</option><option value="discord">Discord server</option><option value="telegram">Telegram group</option><option value="other">Other link</option></select></label><label class="fld">Audience<select class="in" name="audience"><option value="all">Everyone</option><option value="students">Students</option><option value="teachers">Teachers and admins</option></select></label><label class="fld">Invitation link<input class="in" name="external_url" type="url" placeholder="https://…" maxlength="500"><small class="hint">Required for external services. They open in a new tab.</small></label><button class="btn block" type="submit">Create channel</button></form></details>';
 html+='</aside><section class="community-chat">';
 if(active)html+='<header class="community-chat-head"><span class="community-channel-icon">'+ic('users',20)+'</span><div><h3>'+esc(active.name)+'</h3><small>'+esc(active.description||audienceName(active.audience))+'</small></div></header><div class="community-chat-notice">'+ic('shield',14)+' Private to members of this school channel</div><div class="community-messages" id="community-messages" aria-live="polite"></div><div class="community-composer-wrap"><div id="community-replying" class="community-replying" hidden></div><form class="community-composer" data-form="communitySend"><textarea class="in" id="community-message-input" name="body" rows="1" maxlength="2000" required placeholder="Write a message…"></textarea><button class="community-send" type="submit" aria-label="Send message">'+ic('up',18)+'</button></form><small class="community-composer-foot">Be respectful. Keep school conversations helpful. <span id="community-count">0 / 2,000</span></small></div>';
 else html+='<div class="community-chat-empty"><h3>Make room for conversation</h3><p>'+(admin?'Create a Diviro group chat or connect a service.':'Your school has not created a group yet.')+'</p></div>';
 html+='</section></div>';
 if(admin){html+='<section class="community-admin-foot"><div><span class="community-eyebrow">SCHOOL ADMIN</span><h3>Manage channels</h3><p>Archive channels that are no longer in use.</p></div><div class="community-manage-list">';
 channels.forEach(c=>{html+='<div class="community-manage-row"><b>'+esc(c.name)+'</b><small>'+esc(c.channel_type==='internal'?'Diviro chat':serviceName(c.channel_type))+' · '+esc(audienceName(c.audience))+'</small>'+(c.is_active?'<button class="btn s ghost" data-act="communityArchive" data-id="'+esc(c.id)+'">Archive</button>':'<button class="btn s ghost" data-act="communityRestore" data-id="'+esc(c.id)+'">Restore</button>')+'</div>';});
 html+='</div></section>';}
 html+='</div>';
 return{title:'Community & Communication',wide:true,html,after(){
  if(active)refreshMessages(true);
  const input=$('#community-message-input');if(input)input.addEventListener('input',()=>{const c=$('#community-count');if(c)c.textContent=input.value.length+' / 2,000';});
  if(!window.__communityLive){window.addEventListener('diviro:live',()=>refreshMessages(false));window.__communityLive=true;}
 }};
},{need:'auth'});
forms.communityAdd=async(f,d)=>{
 const type=d.channel_type;let url=null;
 if(type!=='internal'){try{const u=new URL((d.external_url||'').trim());if(u.protocol!=='https:')throw new Error();url=u.href;}catch(_){throw new Error('Enter a valid secure https:// link.');}}
 const created=await api.from('community_channels').insert({school_id:sel.id,name:d.name.trim(),description:(d.description||'').trim(),channel_type:type,audience:d.audience,external_url:url,created_by:me.user.id});
 if(type==='internal'&&created&&created[0])active=created[0];
 toast('Channel created');rerender();
};
forms.communitySend=async(f,d)=>{
 if(!active)throw new Error('Choose a group first.');
 const body=(d.body||'').trim();if(!body)throw new Error('Write a message first.');
 await api.rpc('send_community_message',{p_channel:active.id,p_body:body,p_reply_to:reply?reply.id:null});
 f.reset();showReply(null);const c=$('#community-count');if(c)c.textContent='0 / 2,000';await refreshMessages(true);
};
acts.communityOpen=el=>{active={id:el.dataset.id,channel_type:'internal'};showReply(null);rerender();};
acts.communityReply=el=>{const m=messages.find(x=>x.id===el.dataset.id);if(m&&!m.deleted_at)showReply(m);};
acts.communityCancelReply=()=>showReply(null);
acts.communityEdit=async el=>{
 const m=messages.find(x=>x.id===el.dataset.id);if(!m||m.author_id!==me.user.id)return;
 const v=window.prompt('Edit your message',m.body);if(v===null)return;if(!v.trim())throw new Error('A message cannot be empty.');
 await api.rpc('edit_community_message',{p_message:m.id,p_body:v.trim()});toast('Message updated');refreshMessages(false);
};
acts.communityDelete=async el=>{
 if(!(await confirmBox({title:'Delete this message?',ok:'Delete',danger:true})))return;
 await api.rpc('delete_community_message',{p_message:el.dataset.id});toast('Message deleted');refreshMessages(false);
};
acts.communityArchive=async el=>{
 if(!(await confirmBox({title:'Archive this channel?',ok:'Archive',danger:true})))return;
 await api.from('community_channels').update({is_active:false}).eq('id',el.dataset.id).eq('school_id',sel.id);
 if(active&&active.id===el.dataset.id)active=null;toast('Channel archived');rerender();
};

acts.communityRestore=async el=>{await api.from('community_channels').update({is_active:true}).eq('id',el.dataset.id).eq('school_id',sel.id);toast('Channel restored');rerender();};
