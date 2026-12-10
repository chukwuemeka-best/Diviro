-- 17: flexible school codes, school passwords (student/teacher), multi-school teachers, usernames
-- secrets live in a locked table; nothing here is readable by anon/authenticated directly
create table if not exists public.school_secrets (
  school_id uuid primary key references public.schools(id) on delete cascade,
  student_hash text, student_token text, teacher_hash text, updated_at timestamptz default now());
alter table public.school_secrets enable row level security;
revoke all on public.school_secrets from anon, authenticated;

alter table public.school_settings add column if not exists reading_locked boolean not null default false;
alter table public.school_settings drop column if exists join_code;

-- school codes: 2-16 chars, letters/digits and . _ - @ +, unique ignoring case
alter table public.schools drop constraint if exists schools_code_check;
alter table public.schools add constraint schools_code_check check (code ~ '^[A-Za-z0-9][A-Za-z0-9._@+-]{1,15}$');
alter table public.schools drop constraint if exists schools_code_key;
drop index if exists public.schools_code_key;
create unique index schools_code_lower_key on public.schools (lower(code));

-- usernames
alter table public.profiles add column if not exists username text;
update public.profiles p set username = left(coalesce(nullif(regexp_replace(split_part(u.email,'@',1),'[^A-Za-z0-9._]','','g'),''),'user'),12) || substr(md5(p.id::text),1,4)
  from auth.users u where u.id = p.id and p.username is null;
alter table public.profiles add constraint profiles_username_check check (username ~ '^[A-Za-z0-9][A-Za-z0-9._]{2,19}$');
create unique index profiles_username_lower_key on public.profiles (lower(username));

create or replace function app.lock_profile() returns trigger language plpgsql set search_path='' as $$
begin
  if current_user in ('anon','authenticated') and not app.is_owner() and (new.role <> old.role or new.school_id is distinct from old.school_id or new.username is distinct from old.username) then
    raise exception 'role, school and username cannot be changed' using errcode='P0001';
  end if;
  return new;
end $$;

-- memberships (teachers can be in several schools; profiles.school_id is the active one)
create table if not exists public.memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  role text not null check (role in ('student','teacher','admin','ambassador')),
  created_at timestamptz default now(), primary key (user_id, school_id));
alter table public.memberships enable row level security;
create policy memberships_own on public.memberships for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.memberships from anon, authenticated;
insert into public.memberships(user_id, school_id, role) select id, school_id, role from public.profiles where school_id is not null on conflict do nothing;

-- reading lock
create or replace function app.plan_ok(sid uuid) returns boolean language sql stable security definer set search_path='' as
$$ select sid is null or exists (select 1 from public.schools s where s.id = sid and s.status = 'active' and s.plan_end is not null and current_date <= s.plan_end + 104) $$;

create or replace function app.can_read(sid uuid) returns boolean language sql stable security definer set search_path='' as $$
  select app.plan_ok(sid) and (
    sid is null
    or not exists (select 1 from public.school_secrets k where k.school_id = sid and k.student_hash is not null)
    or exists (select 1 from public.school_secrets k where k.school_id = sid and k.student_token is not null
               and k.student_token = coalesce(nullif(current_setting('request.headers', true),'')::json->>'x-school-key',''))
    or exists (select 1 from public.memberships m where m.school_id = sid and m.user_id = (select auth.uid()))
    or app.is_owner() or app.is_console())
$$;

create or replace function app.key_guard(k text, ok boolean) returns void language plpgsql security definer set search_path='' as $$
declare a public.result_attempts%rowtype;
begin
  select * into a from public.result_attempts where key = k;
  if found and a.locked_until is not null and a.locked_until > now() then raise exception 'Too many wrong tries. Please wait 10 minutes.'; end if;
  if ok then delete from public.result_attempts where key = k; return; end if;
  insert into public.result_attempts(key, fails) values (k, 1)
    on conflict (key) do update set fails = case when public.result_attempts.locked_until is not null and public.result_attempts.locked_until <= now() then 1 else public.result_attempts.fails + 1 end,
      locked_until = case when (case when public.result_attempts.locked_until is not null and public.result_attempts.locked_until <= now() then 1 else public.result_attempts.fails + 1 end) >= 10 then now() + interval '10 minutes' else null end;
end $$;
revoke all on function app.key_guard(text, boolean) from public, anon, authenticated;

-- helpers
create or replace function public.school_code_free(p_code text) returns boolean language sql stable security definer set search_path='' as
$$ select not exists (select 1 from public.schools where lower(code) = lower(trim(coalesce(p_code,'')))) $$;
create or replace function public.username_free(p_name text) returns boolean language sql stable security definer set search_path='' as
$$ select not exists (select 1 from public.profiles where lower(username) = lower(trim(coalesce(p_name,'')))) $$;
grant execute on function public.school_code_free(text), public.username_free(text) to anon, authenticated;

create or replace function app.pick_username(p text, seed text) returns text language plpgsql security definer set search_path='' as $$
declare u text := trim(coalesce(p,''));
begin
  if u = '' then
    u := left(coalesce(nullif(regexp_replace(coalesce(seed,''),'[^A-Za-z0-9._]','','g'),''),'user'),12) || substr(md5(random()::text),1,4);
  end if;
  if u !~ '^[A-Za-z0-9][A-Za-z0-9._]{2,19}$' then raise exception 'Username must be 3 to 20 letters, numbers, dot or underscore.'; end if;
  if lower(u) in ('admin','diviro','support','owner','root','system','moderator','staff') then raise exception 'That username has already been taken.'; end if;
  if exists (select 1 from public.profiles where lower(username) = lower(u)) then raise exception 'That username has already been taken.'; end if;
  return u;
end $$;
revoke all on function app.pick_username(text, text) from public, anon, authenticated;

-- check a student password; returns the reading key (token) to keep on the device
create or replace function public.check_school_key(p_code text, p_password text) returns jsonb language plpgsql security definer set search_path='' as $$
declare sc public.schools%rowtype; k public.school_secrets%rowtype; g text;
begin
  select * into sc from public.schools where lower(code) = lower(trim(coalesce(p_code,''))) and app.plan_ok(id);
  if not found then return jsonb_build_object('ok', false, 'message', 'School not found.'); end if;
  select * into k from public.school_secrets where school_id = sc.id;
  if not found or k.student_hash is null then return jsonb_build_object('ok', true, 'key', null); end if;
  g := 'k|' || sc.id::text;
  perform app.key_guard(g, false);
  if k.student_hash = extensions.crypt(coalesce(p_password,''), k.student_hash) then
    perform app.key_guard(g, true);
    return jsonb_build_object('ok', true, 'key', k.student_token);
  end if;
  return jsonb_build_object('ok', false, 'message', 'That password is not right.');
end $$;
grant execute on function public.check_school_key(text, text) to anon, authenticated;

-- admin: set or clear passwords
create or replace function public.set_school_password(p_school uuid, p_kind text, p_password text) returns void language plpgsql security definer set search_path='' as $$
declare pw text := coalesce(p_password,'');
begin
  if not app.is_admin(p_school) then raise exception 'only the school admin can do this'; end if;
  if p_kind not in ('student','teacher') then raise exception 'unknown password type'; end if;
  insert into public.school_secrets(school_id) values (p_school) on conflict do nothing;
  if pw = '' then
    if p_kind = 'student' then
      update public.school_secrets set student_hash = null, student_token = null, updated_at = now() where school_id = p_school;
      update public.school_settings set reading_locked = false where school_id = p_school;
    else update public.school_secrets set teacher_hash = null, updated_at = now() where school_id = p_school; end if;
    return;
  end if;
  if length(pw) < 6 then raise exception 'Use at least 6 characters.'; end if;
  if p_kind = 'student' then
    update public.school_secrets set student_hash = extensions.crypt(pw, extensions.gen_salt('bf')), student_token = encode(extensions.gen_random_bytes(18),'hex'), updated_at = now() where school_id = p_school;
    update public.school_settings set reading_locked = true where school_id = p_school;
  else
    update public.school_secrets set teacher_hash = extensions.crypt(pw, extensions.gen_salt('bf')), updated_at = now() where school_id = p_school;
  end if;
end $$;
create or replace function public.school_password_status(p_school uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare k public.school_secrets%rowtype;
begin
  if not app.is_admin(p_school) then raise exception 'only the school admin can do this'; end if;
  select * into k from public.school_secrets where school_id = p_school;
  return jsonb_build_object('student', k.student_hash is not null, 'teacher', k.teacher_hash is not null);
end $$;
grant execute on function public.set_school_password(uuid,text,text), public.school_password_status(uuid) to authenticated;

-- registration
drop function if exists public.register_school(text,text,text,text,text,text,text,text,text);
create or replace function public.register_school(p_code text, p_name text, p_type text, p_town text, p_state text, p_phone text, p_email text, p_admin_name text, p_admin_phone text, p_username text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := (select auth.uid()); sid uuid; un text; ex boolean;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select exists (select 1 from public.profiles where id = uid) into ex;
  if ex then raise exception 'this account already belongs to a school'; end if;
  if not public.school_code_free(p_code) then raise exception 'That school short name has already been taken. Add a number or a dash to make it different (for example BHS-1).'; end if;
  un := app.pick_username(p_username, p_admin_name);
  insert into public.schools(code,name,type,town,state,phone,email) values (trim(p_code), trim(p_name), p_type, p_town, p_state, trim(p_phone), p_email) returning id into sid;
  insert into public.profiles(id,role,school_id,full_name,phone,username) values (uid,'admin',sid,trim(p_admin_name),coalesce(nullif(trim(coalesce(p_admin_phone,'')),''), trim(p_phone)),un);
  insert into public.memberships(user_id,school_id,role) values (uid,sid,'admin');
  return sid;
end $$;
grant execute on function public.register_school(text,text,text,text,text,text,text,text,text,text) to authenticated;

drop function if exists public.join_school(uuid,text,text,text);
create or replace function public.join_school(p_school uuid, p_name text, p_phone text, p_invite text default null, p_username text default null) returns text language plpgsql security definer set search_path='' as $$
declare uid uuid := (select auth.uid()); r text := 'student'; inv public.invites%rowtype; jm text; tok text := trim(coalesce(p_invite,'')); k public.school_secrets%rowtype; cur public.profiles%rowtype; has boolean; g text := 'j|' || p_school::text || '|' || coalesce(((select auth.uid())::text),'');
begin
  if uid is null then raise exception 'sign in first'; end if;
  select * into cur from public.profiles where id = uid; has := found;
  if not app.plan_ok(p_school) then raise exception 'this school is not open yet'; end if;
  select join_mode into jm from public.school_settings where school_id = p_school;
  select * into k from public.school_secrets where school_id = p_school;
  if tok <> '' then
    select * into inv from public.invites where token = tok and school_id = p_school and used_by is null and expires_at > now() for update;
    if found then
      r := inv.role; update public.invites set used_by = uid where token = inv.token;
    elsif k.teacher_hash is not null and k.teacher_hash = extensions.crypt(tok, k.teacher_hash) then
      perform app.key_guard(g, true); r := 'teacher';
    elsif k.student_hash is not null and k.student_hash = extensions.crypt(tok, k.student_hash) then
      perform app.key_guard(g, true); r := 'student';
    else
      perform app.key_guard(g, false);
      raise exception 'That password is not right.';
    end if;
  else
    if coalesce(jm,'open') = 'invite' or k.student_hash is not null then raise exception 'This school needs its student password. Please ask your school for it.'; end if;
  end if;
  if has then
    if r = 'teacher' and cur.role in ('teacher','admin') then
      insert into public.memberships(user_id,school_id,role) values (uid,p_school,'teacher') on conflict do nothing;
      return 'teacher';
    end if;
    raise exception 'this account already belongs to a school';
  end if;
  insert into public.profiles(id,role,school_id,full_name,phone,username) values (uid,r,p_school,trim(p_name),nullif(trim(coalesce(p_phone,'')),''),app.pick_username(p_username,p_name));
  insert into public.memberships(user_id,school_id,role) values (uid,p_school,r);
  return r;
end $$;
grant execute on function public.join_school(uuid,text,text,text,text) to authenticated;

create or replace function public.switch_school(p_school uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.memberships%rowtype;
begin
  select * into m from public.memberships where user_id = (select auth.uid()) and school_id = p_school;
  if not found then raise exception 'you are not a member of that school'; end if;
  update public.profiles set school_id = m.school_id, role = m.role where id = m.user_id;
end $$;
grant execute on function public.switch_school(uuid) to authenticated;

-- results use code + student number + PIN, so they ignore the reading password; codes match ignoring case
do $$ declare d text; begin
  select pg_get_functiondef('public.check_result(text,text,text)'::regprocedure) into d;
  d := replace(d, 'where code = upper(trim(coalesce(p_school_code,''''))) and app.can_read(id)', 'where lower(code) = lower(trim(coalesce(p_school_code,''''))) and app.plan_ok(id)');
  d := replace(d, 'and student_no = upper(trim(coalesce(p_student_no,'''')))', 'and upper(student_no) = upper(trim(coalesce(p_student_no,'''')))');
  execute d;
end $$;

-- 18: key check helpers (applied separately)
create or replace function public.can_read_school(p_school uuid) returns boolean language sql stable security definer set search_path='' as $$ select app.can_read(p_school) $$;
grant execute on function public.can_read_school(uuid) to anon, authenticated;
grant execute on function public.file_access(text) to anon, authenticated;
