
-- server-side jobs (payment webhook, console SQL) must not be blocked by the user-facing guards
create or replace function app.enforce_write() returns trigger language plpgsql set search_path = '' as $$
declare sz bigint; sid uuid;
begin
  sid := nullif(to_jsonb(new)->>'school_id','')::uuid;
  if sid is null or current_user not in ('anon','authenticated') or app.is_owner() then return new; end if;
  if not app.can_write(sid) then raise exception 'plan_inactive: this school plan has ended, uploads and posts are paused' using errcode = 'P0001'; end if;
  sz := coalesce(nullif(to_jsonb(new)->>'file_bytes','')::bigint, nullif(to_jsonb(new)->>'image_bytes','')::bigint, 0);
  if sz > 0 and app.used_bytes(sid) + sz > app.limit_bytes(sid) then raise exception 'storage_full: this school has no storage left' using errcode = 'P0001'; end if;
  return new;
end $$;
create or replace function app.lock_profile() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and not app.is_owner() and (new.role <> old.role or new.school_id is distinct from old.school_id) then
    raise exception 'role and school cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create or replace function app.lock_school() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and not app.is_owner() and (new.status <> old.status or new.plan_start is distinct from old.plan_start
     or new.plan_end is distinct from old.plan_end or new.free_first_year <> old.free_first_year
     or new.extra_storage_mb <> old.extra_storage_mb or new.code <> old.code or new.type <> old.type) then
    raise exception 'only DIVIRO can change the plan, status or storage' using errcode = 'P0001';
  end if;
  return new;
end $$;

create function app.new_pin() returns text language sql volatile set search_path = '' as
$$ select lpad((('x' || encode(extensions.gen_random_bytes(4),'hex'))::bit(32)::bigint % 1000000)::text, 6, '0') $$;

-- ===== keep-alive =====
create function public.ping() returns timestamptz language sql stable security definer set search_path = '' as $$ select now() $$;

-- ===== school sign-up: the person who registers becomes the school admin (school waits for DIVIRO to activate it) =====
create function public.register_school(p_code text, p_name text, p_type text, p_town text, p_state text,
  p_phone text, p_email text, p_admin_name text, p_admin_phone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); sid uuid;
begin
  if uid is null then raise exception 'sign in first'; end if;
  if exists (select 1 from public.profiles where id = uid) then raise exception 'this account already belongs to a school'; end if;
  insert into public.schools(code,name,type,town,state,phone,email)
    values (upper(trim(p_code)), trim(p_name), p_type, p_town, p_state, trim(p_phone), p_email) returning id into sid;
  insert into public.profiles(id,role,school_id,full_name,phone) values (uid,'admin',sid,trim(p_admin_name),trim(p_admin_phone));
  return sid;
end $$;

-- ===== join a school: a student by default, a teacher only with a valid invite =====
create function public.join_school(p_school uuid, p_name text, p_phone text, p_invite text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r text := 'student'; inv public.invites%rowtype;
begin
  if uid is null then raise exception 'sign in first'; end if;
  if exists (select 1 from public.profiles where id = uid) then raise exception 'this account already belongs to a school'; end if;
  if p_invite is not null and length(trim(p_invite)) > 0 then
    select * into inv from public.invites where token = trim(p_invite) and school_id = p_school and used_by is null and expires_at > now() for update;
    if not found then raise exception 'this invite is not valid or has expired'; end if;
    r := inv.role;
    update public.invites set used_by = uid where token = inv.token;
  elsif not app.can_read(p_school) then
    raise exception 'this school is not open yet';
  end if;
  insert into public.profiles(id,role,school_id,full_name,phone) values (uid,r,p_school,trim(p_name),trim(p_phone));
  return r;
end $$;

-- ===== delete my account (removes login, profile and my projects) =====
create function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); p public.profiles%rowtype;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select * into p from public.profiles where id = uid;
  if found and p.role = 'admin' and not exists (select 1 from public.profiles where school_id = p.school_id and role = 'admin' and id <> uid) then
    raise exception 'you are the only admin of this school. Add another admin first, or ask DIVIRO to close the school';
  end if;
  delete from auth.users where id = uid;
end $$;

-- ===== storage counter for a school =====
create function public.school_usage(p_school uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.is_staff(p_school) or app.is_owner()) then raise exception 'not allowed'; end if;
  return (select jsonb_build_object('used_bytes', app.used_bytes(p_school), 'limit_bytes', app.limit_bytes(p_school),
          'can_write', app.can_write(p_school), 'plan_end', s.plan_end, 'status', s.status) from public.schools s where s.id = p_school);
end $$;

-- ===== like a project (one like per device) =====
create function public.like_project(p_project uuid, p_device text) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if char_length(coalesce(p_device,'')) < 8 then raise exception 'bad device'; end if;
  if not exists (select 1 from public.projects where id = p_project and not hidden and app.can_read(school_id)) then raise exception 'not found'; end if;
  insert into public.project_likes(project_id, device) values (p_project, left(p_device,64)) on conflict do nothing;
  select count(*) into n from public.project_likes where project_id = p_project;
  update public.projects set likes = n where id = p_project;
  return n;
end $$;

-- ===== count an anonymous note view =====
create function public.track_view(p_note uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.note_stats(note_id, day, views)
  select n.id, current_date, 1 from public.notes n where n.id = p_note and app.can_read(n.school_id)
  on conflict (note_id, day) do update set views = public.note_stats.views + 1
$$;

-- ===== publish results: server makes student numbers and PINs, stores PINs hashed =====
create function public.publish_results(p_school uuid, p_term text, p_template text, p_subjects text[], p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; sid uuid; st public.students%rowtype; sc_id uuid; seqn integer; pin text; code text;
        created jsonb := '[]'::jsonb; upd integer := 0; had boolean;
begin
  if not (app.is_admin(p_school) or app.is_owner()) then raise exception 'not allowed'; end if;
  if not app.can_write(p_school) and not app.is_owner() then raise exception 'plan_inactive: this school plan has ended'; end if;
  if p_template not in ('classic','report','tiles','compact','bars') then raise exception 'unknown template'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'no rows'; end if;
  perform pg_advisory_xact_lock(hashtext(p_school::text));
  select s.code into code from public.schools s where s.id = p_school;
  had := exists (select 1 from public.result_sets where school_id = p_school and term_label = p_term);
  insert into public.result_sets(school_id, term_label, template, subjects, visible)
    values (p_school, p_term, p_template, p_subjects, true)
    on conflict (school_id, term_label) do update set template = excluded.template, subjects = excluded.subjects, published_at = now(), visible = true
    returning id into sc_id;
  delete from public.result_scores where set_id = sc_id;
  for r in select * from jsonb_array_elements(p_rows) loop
    sid := null;
    if nullif(r->>'student_id','') is not null then
      select id into sid from public.students where id = (r->>'student_id')::uuid and school_id = p_school;
      if sid is not null then
        update public.students set name = trim(r->>'name'), class_name = coalesce(nullif(trim(r->>'class'),''), class_name),
               admission_no = coalesce(nullif(trim(r->>'admission'),''), admission_no) where id = sid;
        upd := upd + 1;
      end if;
    end if;
    if sid is null then   -- new student: same names are fine, each gets their own number
      select coalesce(max(seq),0) + 1 into seqn from public.students where school_id = p_school;
      pin := app.new_pin();
      insert into public.students(school_id, seq, student_no, name, class_name, admission_no, pin_hash)
        values (p_school, seqn, code || '-' || lpad(seqn::text, 4, '0'), trim(r->>'name'), nullif(trim(r->>'class'),''), nullif(trim(r->>'admission'),''),
                extensions.crypt(pin, extensions.gen_salt('bf'))) returning id into sid;
      select * into st from public.students where id = sid;
      created := created || jsonb_build_array(jsonb_build_object('id', sid, 'student_no', st.student_no, 'name', st.name, 'class', st.class_name, 'pin', pin));
    end if;
    insert into public.result_scores(set_id, student_id, scores) values (sc_id, sid, coalesce(r->'scores','[]'::jsonb));
  end loop;
  insert into public.result_log(school_id, actor, action, detail)
    values (p_school, (select auth.uid()), case when had then 'updated' else 'published' end,
            p_term || ' (' || jsonb_array_length(p_rows) || ' students, ' || jsonb_array_length(created) || ' new)');
  return jsonb_build_object('set_id', sc_id, 'new_students', created, 'kept', upd);
end $$;

create function public.reset_pin(p_student uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare st public.students%rowtype; pin text := app.new_pin();
begin
  select * into st from public.students where id = p_student;
  if not found or not (app.is_admin(st.school_id) or app.is_owner()) then raise exception 'not allowed'; end if;
  update public.students set pin_hash = extensions.crypt(pin, extensions.gen_salt('bf')) where id = p_student;
  delete from public.result_attempts where key = upper(
    (select code from public.schools where id = st.school_id)) || '|' || upper(st.student_no);
  insert into public.result_log(school_id, actor, action, detail) values (st.school_id, (select auth.uid()), 'pin reset', st.student_no);
  return jsonb_build_object('student_no', st.student_no, 'name', st.name, 'pin', pin);
end $$;

create function public.set_results_visible(p_set uuid, p_visible boolean) returns void language plpgsql security definer set search_path = '' as $$
declare rs public.result_sets%rowtype;
begin
  select * into rs from public.result_sets where id = p_set;
  if not found or not (app.is_admin(rs.school_id) or app.is_owner()) then raise exception 'not allowed'; end if;
  update public.result_sets set visible = p_visible where id = p_set;
  insert into public.result_log(school_id, actor, action, detail)
    values (rs.school_id, (select auth.uid()), case when p_visible then 'shown again' else 'hidden' end, rs.term_label);
end $$;

create function public.delete_result_set(p_set uuid) returns void language plpgsql security definer set search_path = '' as $$
declare rs public.result_sets%rowtype;
begin
  select * into rs from public.result_sets where id = p_set;
  if not found or not (app.is_admin(rs.school_id) or app.is_owner()) then raise exception 'not allowed'; end if;
  delete from public.result_sets where id = p_set;
  insert into public.result_log(school_id, actor, action, detail) values (rs.school_id, (select auth.uid()), 'deleted', rs.term_label);
end $$;

-- ===== a student checks their own result: school code + student number + PIN =====
create function public.check_result(p_school_code text, p_student_no text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k text; a public.result_attempts%rowtype; sc public.schools%rowtype; st public.students%rowtype; sets jsonb;
begin
  k := left(upper(trim(coalesce(p_school_code,''))) || '|' || upper(trim(coalesce(p_student_no,''))), 40);
  select * into a from public.result_attempts where key = k;
  if found and a.locked_until is not null and a.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'message', 'Too many wrong tries. Please wait 15 minutes, or ask your school for a new PIN.');
  end if;
  select * into sc from public.schools where code = upper(trim(coalesce(p_school_code,''))) and app.can_read(id);
  if found then
    select * into st from public.students where school_id = sc.id and student_no = upper(trim(coalesce(p_student_no,'')));
  end if;
  if st.id is null or st.pin_hash <> extensions.crypt(coalesce(p_pin,''), st.pin_hash) then
    insert into public.result_attempts(key, fails) values (k, 1)
      on conflict (key) do update set fails = case when public.result_attempts.locked_until is not null and public.result_attempts.locked_until <= now() then 1 else public.result_attempts.fails + 1 end,
        locked_until = case when (case when public.result_attempts.locked_until is not null and public.result_attempts.locked_until <= now() then 1 else public.result_attempts.fails + 1 end) >= 5
                            then now() + interval '15 minutes' else null end;
    return jsonb_build_object('ok', false, 'error', 'invalid', 'message', 'We could not find a result with these details. Check the school, number and PIN.');
  end if;
  delete from public.result_attempts where key = k;
  select coalesce(jsonb_agg(jsonb_build_object(
      'term', rs.term_label, 'template', rs.template, 'subjects', rs.subjects, 'scores', x.scores,
      'total', (select coalesce(sum(v::numeric),0) from jsonb_array_elements_text(x.scores) v),
      'position', (select count(*) + 1 from public.result_scores o join public.students os on os.id = o.student_id
                   where o.set_id = rs.id and os.class_name is not distinct from st.class_name
                     and (select coalesce(sum(v::numeric),0) from jsonb_array_elements_text(o.scores) v)
                       > (select coalesce(sum(v::numeric),0) from jsonb_array_elements_text(x.scores) v)),
      'of', (select count(*) from public.result_scores o join public.students os on os.id = o.student_id
             where o.set_id = rs.id and os.class_name is not distinct from st.class_name))
      order by rs.published_at desc), '[]'::jsonb)
    into sets
    from public.result_sets rs join public.result_scores x on x.set_id = rs.id and x.student_id = st.id
    where rs.school_id = sc.id and rs.visible;
  return jsonb_build_object('ok', true,
    'school', jsonb_build_object('name', sc.name, 'code', sc.code, 'type', sc.type, 'logo_path', sc.logo_path),
    'student', jsonb_build_object('name', st.name, 'class', st.class_name, 'student_no', st.student_no),
    'sets', sets);
end $$;

-- ===== who may call what =====
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.ping() to anon, authenticated;
grant execute on function public.check_result(text,text,text) to anon, authenticated;
grant execute on function public.like_project(uuid,text) to anon, authenticated;
grant execute on function public.track_view(uuid) to anon, authenticated;
grant execute on function public.register_school(text,text,text,text,text,text,text,text,text) to authenticated;
grant execute on function public.join_school(uuid,text,text,text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.school_usage(uuid) to authenticated;
grant execute on function public.publish_results(uuid,text,text,text[],jsonb) to authenticated;
grant execute on function public.reset_pin(uuid) to authenticated;
grant execute on function public.set_results_visible(uuid,boolean) to authenticated;
grant execute on function public.delete_result_set(uuid) to authenticated;
revoke execute on function app.new_pin() from public, anon, authenticated;
