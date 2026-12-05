
create or replace function public.export_school_data(p_school uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.schools%rowtype; out jsonb;
begin
  if not (app.is_admin(p_school) or app.is_owner()) then raise exception 'not allowed'; end if;
  select * into s from public.schools where id = p_school;
  if not found then raise exception 'school not found'; end if;
  if s.status <> 'archived' and not app.can_read(p_school) and not app.is_owner() then
    raise exception 'the read-only period has ended. Ask DIVIRO to restore this school';
  end if;
  out := jsonb_build_object(
    'exported_at', now(),
    'school', jsonb_build_object('name', s.name, 'code', s.code, 'type', s.type, 'town', s.town, 'state', s.state,
                                 'phone', s.phone, 'email', s.email, 'plan_start', s.plan_start, 'plan_end', s.plan_end),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'class', class_level, 'term', term, 'session', session,
                 'subject', subject, 'description', description, 'file', file_name, 'file_path', file_path, 'by', author_name, 'date', created_at)
                 order by created_at) from public.notes where school_id = p_school), '[]'::jsonb),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'body', body, 'image_path', image_path, 'date', created_at)
                 order by created_at) from public.notices where school_id = p_school), '[]'::jsonb),
    'library', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'kind', kind, 'link', source_url, 'file_path', file_path, 'date', created_at)
                 order by created_at) from public.library_items where school_id = p_school), '[]'::jsonb),
    'showcase_posts', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'text', body, 'type', type, 'by', author_name, 'likes', likes,
                 'image_path', image_path, 'date', created_at) order by created_at) from public.projects where school_id = p_school), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object('student_no', student_no, 'name', name, 'class', class_name, 'admission_no', admission_no)
                 order by seq) from public.students where school_id = p_school), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(jsonb_build_object('term', rs.term_label, 'template', rs.template, 'subjects', rs.subjects, 'visible', rs.visible,
                 'rows', (select jsonb_agg(jsonb_build_object('student_no', st.student_no, 'name', st.name, 'class', st.class_name, 'scores', x.scores) order by st.seq)
                          from public.result_scores x join public.students st on st.id = x.student_id where x.set_id = rs.id))
                 order by rs.published_at) from public.result_sets rs where rs.school_id = p_school), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('reference', reference, 'amount_naira', amount_kobo / 100.0, 'status', status,
                 'purpose', purpose, 'paid_at', paid_at) order by created_at) from public.payments where school_id = p_school), '[]'::jsonb)
  );
  insert into public.result_log(school_id, actor, action, detail) values (p_school, (select auth.uid()), 'exported data', 'full school export');
  return out;
end $$;
