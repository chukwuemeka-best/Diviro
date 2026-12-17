-- Applied live as migration 34_public_school_rules.
-- Lets visitors who are not signed in (and private schools) still get each school's hide rules.
create or replace function public.public_school_rules()
returns table(school_id uuid, listed boolean, show_code boolean, show_id boolean)
language sql stable security definer set search_path = ''
as $$ select s.school_id, s.listed, s.show_code, s.show_id from public.school_settings s $$;
revoke all on function public.public_school_rules() from public;
grant execute on function public.public_school_rules() to anon, authenticated;
