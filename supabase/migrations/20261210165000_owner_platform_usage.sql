-- Owner-only Supabase database and Storage usage snapshot.
-- Quotas are displayed by the app from the organization's current Free plan.
create or replace function public.owner_platform_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  db_bytes bigint;
  storage_bytes bigint;
  object_count bigint;
begin
  if not app.is_owner() then
    raise exception 'owner access required' using errcode = '42501';
  end if;

  select pg_catalog.pg_database_size(current_database()) into db_bytes;
  select
    coalesce(sum(case
      when (metadata->>'size') ~ '^[0-9]+$' then (metadata->>'size')::bigint
      else 0
    end), 0),
    count(*)
  into storage_bytes, object_count
  from storage.objects;

  return jsonb_build_object(
    'database_bytes', db_bytes,
    'storage_bytes', storage_bytes,
    'storage_objects', object_count,
    'measured_at', now()
  );
end;
$$;

revoke all on function public.owner_platform_usage() from public, anon;
grant execute on function public.owner_platform_usage() to authenticated;
