-- AI helpers: provider list (keys never leave the server) and generate-once results per note.
create table public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('gemini','groq')),
  label text not null default '' check (char_length(label) <= 60),
  model text not null check (char_length(model) between 2 and 80 and model ~ '^[A-Za-z0-9._:/-]+$'),
  api_key text not null default '',
  enabled boolean not null default true,
  priority integer not null default 1,
  created_at timestamptz not null default now()
);
create table public.note_ai (
  note_id uuid not null references public.notes(id) on delete cascade,
  kind text not null check (kind in ('questions','text','summary','translation')),
  lang text not null default '',
  content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (note_id, kind, lang)
);
alter table public.ai_providers enable row level security;
alter table public.note_ai enable row level security;
revoke all on public.ai_providers, public.note_ai from anon, authenticated;
-- no policies on purpose: only the server (service role) reads or writes these tables

create function public.ai_list_providers() returns table(id uuid, kind text, label text, model text, enabled boolean, priority integer, has_key boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_owner() then raise exception 'not allowed'; end if;
  return query select p.id, p.kind, p.label, p.model, p.enabled, p.priority, (p.api_key <> '') from public.ai_providers p order by p.priority, p.created_at;
end $$;

create function public.ai_save_provider(p_id uuid, p_kind text, p_label text, p_model text, p_key text, p_enabled boolean, p_priority integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  if not app.is_owner() then raise exception 'not allowed'; end if;
  if p_id is null then
    if coalesce(trim(p_key),'') = '' then raise exception 'Please paste the API key'; end if;
    insert into public.ai_providers(kind, label, model, api_key, enabled, priority)
      values (p_kind, left(trim(coalesce(p_label,'')),60), trim(p_model), trim(p_key), coalesce(p_enabled,true), coalesce(p_priority,1)) returning id into rid;
  else
    update public.ai_providers set kind = p_kind, label = left(trim(coalesce(p_label,'')),60), model = trim(p_model),
      api_key = case when p_key is null or trim(p_key) = '' then api_key else trim(p_key) end,
      enabled = coalesce(p_enabled,true), priority = coalesce(p_priority,1) where id = p_id returning id into rid;
    if rid is null then raise exception 'provider not found'; end if;
  end if;
  return rid;
end $$;

create function public.ai_delete_provider(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_owner() then raise exception 'not allowed'; end if;
  delete from public.ai_providers where id = p_id;
end $$;

revoke execute on function public.ai_list_providers(), public.ai_save_provider(uuid,text,text,text,text,boolean,integer), public.ai_delete_provider(uuid) from public, anon, authenticated;
grant execute on function public.ai_list_providers() to authenticated;
grant execute on function public.ai_save_provider(uuid,text,text,text,text,boolean,integer) to authenticated;
grant execute on function public.ai_delete_provider(uuid) to authenticated;
