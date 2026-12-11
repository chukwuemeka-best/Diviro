-- Diviro Community & Communication: internal school chat plus external service links.
create table if not exists public.community_channels (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 name text not null check(char_length(btrim(name)) between 2 and 70),
 description text not null default '' check(char_length(description)<=240),
 channel_type text not null default 'internal' check(channel_type in ('internal','whatsapp','discord','telegram','other')),
 audience text not null default 'all' check(audience in ('all','students','teachers')),
 external_url text, is_active boolean not null default true,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 constraint community_external_url_check check(
  (channel_type='internal' and external_url is null) or
  (channel_type<>'internal' and external_url ~ '^https://[^[:space:]]+$')
 )
);
create table if not exists public.community_messages (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id) on delete cascade,
 channel_id uuid not null references public.community_channels(id) on delete cascade,
 author_id uuid references public.profiles(id) on delete set null,
 author_name text not null, body text not null default '',
 reply_to uuid references public.community_messages(id) on delete set null,
 created_at timestamptz not null default now(), edited_at timestamptz, deleted_at timestamptz,
 constraint community_message_body_length check(char_length(body)<=2000)
);
create index if not exists community_channels_school_active_idx on public.community_channels(school_id,is_active,created_at);
create index if not exists community_messages_channel_created_idx on public.community_messages(school_id,channel_id,created_at desc);
create index if not exists community_messages_reply_idx on public.community_messages(reply_to) where reply_to is not null;
alter table public.community_channels enable row level security;
alter table public.community_messages enable row level security;
revoke all on public.community_channels,public.community_messages from anon;
grant select,insert,update,delete on public.community_channels to authenticated;
grant select on public.community_messages to authenticated;

create or replace function app.can_access_community(p_school uuid,p_audience text)
returns boolean language sql stable security definer set search_path=''
as $$
 select coalesce((select app.uid_school()=p_school and app.uid_role() in ('admin','teacher','student')
  and (p_audience='all' or (p_audience='students' and app.uid_role()='student')
  or (p_audience='teachers' and app.uid_role() in ('teacher','admin'))),false)
$$;
revoke all on function app.can_access_community(uuid,text) from public,anon;
grant execute on function app.can_access_community(uuid,text) to authenticated;
create policy community_channels_read on public.community_channels for select to authenticated
 using(app.can_access_community(school_id,audience) and (is_active or app.is_admin(school_id)));
create policy community_channels_admin_insert on public.community_channels for insert to authenticated
 with check(app.is_admin(school_id) and created_by=(select auth.uid()));
create policy community_channels_admin_update on public.community_channels for update to authenticated
 using(app.is_admin(school_id)) with check(app.is_admin(school_id));
create policy community_channels_admin_delete on public.community_channels for delete to authenticated
 using(app.is_admin(school_id));
create policy community_messages_read on public.community_messages for select to authenticated
 using(app.can_access_community(school_id,(select c.audience from public.community_channels c
 where c.id=channel_id and c.school_id=community_messages.school_id)));
revoke insert,update,delete on public.community_messages from authenticated;

create or replace function public.send_community_message(p_channel uuid,p_body text,p_reply_to uuid default null)
returns public.community_messages language plpgsql security definer set search_path=''
as $$
declare uid uuid:=(select auth.uid()); prof public.profiles%rowtype; ch public.community_channels%rowtype;
 parent public.community_messages%rowtype; result public.community_messages%rowtype; clean_body text:=btrim(coalesce(p_body,''));
begin
 if uid is null then raise exception 'sign in first'; end if;
 select * into prof from public.profiles where id=uid;
 if not found or prof.role not in ('admin','teacher','student') then raise exception 'not allowed'; end if;
 select * into ch from public.community_channels where id=p_channel and school_id=prof.school_id and is_active;
 if not found or not app.can_access_community(ch.school_id,ch.audience) then raise exception 'this channel is not available to your account'; end if;
 if char_length(clean_body)<1 or char_length(clean_body)>2000 then raise exception 'messages must be between 1 and 2,000 characters'; end if;
 if p_reply_to is not null then
  select * into parent from public.community_messages where id=p_reply_to and channel_id=ch.id and school_id=ch.school_id and deleted_at is null;
  if not found then raise exception 'the message you are replying to is no longer available'; end if;
 end if;
 insert into public.community_messages(school_id,channel_id,author_id,author_name,body,reply_to)
 values(ch.school_id,ch.id,uid,coalesce(nullif(btrim(prof.full_name),''),'School member'),clean_body,p_reply_to) returning * into result;
 return result;
end $$;

create or replace function public.edit_community_message(p_message uuid,p_body text)
returns public.community_messages language plpgsql security definer set search_path=''
as $$
declare uid uuid:=(select auth.uid()); msg public.community_messages%rowtype; result public.community_messages%rowtype;
 clean_body text:=btrim(coalesce(p_body,''));
begin
 if uid is null then raise exception 'sign in first'; end if;
 if char_length(clean_body)<1 or char_length(clean_body)>2000 then raise exception 'messages must be between 1 and 2,000 characters'; end if;
 select * into msg from public.community_messages where id=p_message for update;
 if not found or msg.author_id is distinct from uid or msg.deleted_at is not null then raise exception 'you can only edit your own available messages'; end if;
 if app.uid_school() is distinct from msg.school_id or app.uid_role() not in ('admin','teacher','student') then raise exception 'not allowed'; end if;
 if msg.created_at<now()-interval '15 minutes' then raise exception 'messages can only be edited for 15 minutes after sending'; end if;
 update public.community_messages set body=clean_body,edited_at=now() where id=msg.id returning * into result;
 return result;
end $$;

create or replace function public.delete_community_message(p_message uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare uid uuid:=(select auth.uid()); msg public.community_messages%rowtype;
begin
 if uid is null then raise exception 'sign in first'; end if;
 select * into msg from public.community_messages where id=p_message for update;
 if not found or msg.deleted_at is not null then raise exception 'message not found'; end if;
 if app.uid_school() is distinct from msg.school_id or app.uid_role() not in ('admin','teacher','student') then raise exception 'not allowed'; end if;
 if msg.author_id is distinct from uid and not app.is_admin(msg.school_id) then raise exception 'not allowed'; end if;
 update public.community_messages set body='',deleted_at=now(),edited_at=null where id=msg.id;
end $$;
revoke all on function public.send_community_message(uuid,text,uuid) from public,anon;
revoke all on function public.edit_community_message(uuid,text) from public,anon;
revoke all on function public.delete_community_message(uuid) from public,anon;
grant execute on function public.send_community_message(uuid,text,uuid) to authenticated;
grant execute on function public.edit_community_message(uuid,text) to authenticated;
grant execute on function public.delete_community_message(uuid) to authenticated;

do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='community_channels') then
   alter publication supabase_realtime add table public.community_channels;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='community_messages') then
   alter publication supabase_realtime add table public.community_messages;
  end if;
 end if;
end $$;
