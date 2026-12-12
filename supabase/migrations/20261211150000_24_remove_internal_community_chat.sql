-- Remove Diviro's internal messaging product; keep school-managed external links only.
drop policy if exists community_channels_read on public.community_channels;
drop policy if exists community_messages_read on public.community_messages;

drop function if exists public.send_community_message(uuid, text, uuid);
drop function if exists public.edit_community_message(uuid, text);
drop function if exists public.delete_community_message(uuid);
drop function if exists app.can_access_community(uuid, text);

-- Deleting internal channels first removes their associated messages through the FK cascade.
delete from public.community_channels where channel_type = 'internal';

-- There is no Diviro chat history or messaging storage after this migration.
drop table if exists public.community_messages cascade;

alter table public.community_channels
  alter column channel_type set default 'other';

alter table public.community_channels
  drop constraint if exists community_channels_channel_type_check;
alter table public.community_channels
  add constraint community_channels_channel_type_check
  check (channel_type in ('whatsapp', 'discord', 'telegram', 'other'));

alter table public.community_channels
  drop constraint if exists community_external_url_check;
alter table public.community_channels
  add constraint community_external_url_check
  check (external_url ~ '^https://[^[:space:]]+$');

-- External links are now the only channel type; make previously archived links visible again.
update public.community_channels set is_active = true;

create policy community_channels_read on public.community_channels
for select to authenticated
using (
  school_id = app.uid_school()
  and app.uid_role() in ('admin', 'teacher', 'student')
  and (
    audience = 'all'
    or (audience = 'students' and app.uid_role() = 'student')
    or (audience = 'teachers' and app.uid_role() in ('teacher', 'admin'))
  )
);
