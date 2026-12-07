-- Live updates: let the app hear about changes at once.
do $$
declare t text;
begin
  foreach t in array array['notes','notices','projects','library_items','project_comments','result_sets','schools','support_requests','alerts'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
