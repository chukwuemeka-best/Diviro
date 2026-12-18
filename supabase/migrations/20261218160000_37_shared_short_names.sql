-- A school's short name is only a label: many schools may share it. The generated School ID / id is the identity.
drop index if exists public.schools_code_lower_key;
create index if not exists schools_code_lower_idx on public.schools (lower(code));

create or replace function public.register_school(p_code text, p_name text, p_type text, p_town text, p_state text, p_phone text, p_email text, p_admin_name text, p_admin_phone text, p_username text default null)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := (select auth.uid()); sid uuid; un text; ex boolean;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select exists (select 1 from public.profiles where id = uid) into ex;
  insert into public.schools(code,name,type,town,state,phone,email) values (trim(p_code), trim(p_name), p_type, p_town, p_state, trim(p_phone), p_email) returning id into sid;
  if ex then
    update public.profiles set school_id = sid, role = 'admin' where id = uid;
  else
    un := app.pick_username(p_username, p_admin_name);
    insert into public.profiles(id,role,school_id,full_name,phone,username) values (uid,'admin',sid,trim(p_admin_name),coalesce(nullif(trim(coalesce(p_admin_phone,'')),''), trim(p_phone)),un);
  end if;
  insert into public.memberships(user_id,school_id,role) values (uid,sid,'admin');
  return sid;
end $function$;

-- Results: the school is found by its id (the app sends it) or by short name. If several schools share the short name, ask for the school to be opened first.
create or replace function public.check_result(p_school_code text, p_student_no text, p_pin text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare k text; a public.result_attempts%rowtype; sc public.schools%rowtype; st public.students%rowtype; sets jsonb; v_code text := trim(coalesce(p_school_code,'')); sid uuid; n int := 0;
begin
  if v_code ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    sid := v_code::uuid; n := 1;
  else
    select count(*), (array_agg(id))[1] into n, sid from public.schools where lower(code) = lower(v_code);
    if n > 1 then
      return jsonb_build_object('ok', false, 'error', 'ambiguous', 'message', 'More than one school uses this short name. Please open your school in DIVIRO first, then check your result there.');
    end if;
  end if;
  k := left(coalesce(sid::text, upper(v_code)) || '|' || upper(trim(coalesce(p_student_no,''))), 80);
  select * into a from public.result_attempts where key = k;
  if found and a.locked_until is not null and a.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked', 'message', 'Too many wrong tries. Please wait 15 minutes, or ask your school for a new PIN.');
  end if;
  select * into sc from public.schools where id = sid and app.plan_ok(id);
  if found then
    select * into st from public.students where school_id = sc.id and upper(student_no) = upper(trim(coalesce(p_student_no,'')));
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
end $function$;
