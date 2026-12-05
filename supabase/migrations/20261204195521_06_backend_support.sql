
-- ===== alerts (only things that need the owner's attention) =====
create table public.alerts (
  id bigint generated always as identity primary key,
  kind text not null,
  detail text,
  school_id uuid references public.schools(id) on delete cascade,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index alerts_school_idx on public.alerts(school_id);
alter table public.alerts enable row level security;
revoke all on public.alerts from anon;
create policy alerts_owner on public.alerts for all to authenticated using (app.is_owner()) with check (app.is_owner());

create function app.alert_new_school() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.alerts(kind, detail, school_id) values ('new_school', new.name || ' (' || new.code || ') registered and is waiting', new.id);
  return new;
end $$;
create trigger schools_new_alert after insert on public.schools for each row execute function app.alert_new_school();

-- ===== reports on showcase posts =====
create table public.post_reports (
  project_id uuid not null references public.projects(id) on delete cascade,
  device text not null check (char_length(device) between 8 and 64),
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (project_id, device)
);
alter table public.post_reports enable row level security;
revoke all on public.post_reports from anon;
create policy post_reports_admin_read on public.post_reports for select to authenticated
  using (app.is_admin((select p.school_id from public.projects p where p.id = project_id)) or app.is_owner());

create function public.report_project(p_project uuid, p_device text, p_reason text default '') returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if char_length(coalesce(p_device,'')) < 8 then raise exception 'bad device'; end if;
  if not exists (select 1 from public.projects where id = p_project and app.can_read(school_id)) then raise exception 'not found'; end if;
  insert into public.post_reports(project_id, device, reason) values (p_project, left(p_device,64), left(coalesce(p_reason,''),200)) on conflict do nothing;
  select count(*) into n from public.post_reports where project_id = p_project;
  return n;
end $$;

-- how many reports each visible post has (school admin / owner only)
create function public.report_counts(p_school uuid) returns table(project_id uuid, reports bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.is_admin(p_school) or app.is_owner()) then raise exception 'not allowed'; end if;
  return query select r.project_id, count(*) from public.post_reports r join public.projects p on p.id = r.project_id where p.school_id = p_school group by r.project_id;
end $$;

-- ===== owner and team =====
create function public.am_owner() returns boolean language sql stable security definer set search_path = '' as $$ select app.is_owner() $$;

create function public.remove_teacher(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles%rowtype;
begin
  select * into t from public.profiles where id = p_user;
  if not found or t.role <> 'teacher' or not (app.is_admin(t.school_id) or app.is_owner()) then raise exception 'not allowed'; end if;
  delete from public.profiles where id = p_user;
end $$;

-- ===== upload checks (called by the upload edge function with the user's own login) =====
create function public.check_upload(p_school uuid, p_kind text, p_bytes bigint) returns void
language plpgsql stable security definer set search_path = '' as $$
declare ok boolean;
begin
  if p_bytes is null or p_bytes < 1 or p_bytes > 26214400 then raise exception 'File size must be between 1 byte and 25 MB'; end if;
  if app.is_owner() then return; end if;
  ok := case p_kind
    when 'note' then app.is_staff(p_school)
    when 'library' then app.is_staff(p_school)
    when 'notice' then app.is_admin(p_school)
    when 'logo' then app.is_admin(p_school)
    when 'project' then (select app.uid_school()) = p_school
    else false end;
  if not coalesce(ok,false) then raise exception 'You are not allowed to upload here'; end if;
  if not app.can_write(p_school) then raise exception 'plan_inactive: this school plan has ended, uploads are paused'; end if;
  if p_kind <> 'logo' and app.used_bytes(p_school) + p_bytes > app.limit_bytes(p_school) then raise exception 'storage_full: this school has no storage left'; end if;
end $$;

-- ===== may this file be read? (called by the file-url edge function) =====
create function public.file_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.notes where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.library_items where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.notices where image_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.projects where image_path = p_path and not hidden and app.can_read(school_id))
      or exists (select 1 from public.schools where logo_path = p_path and status = 'active')
$$;

-- ===== payment confirmed by Paystack: activate or extend the plan (called only by the webhook) =====
create function public.apply_payment(p_reference text, p_amount_kobo bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pay public.payments%rowtype; s public.schools%rowtype; base date; nxt date; gb integer;
begin
  select * into pay from public.payments where reference = p_reference for update;
  if not found then
    insert into public.alerts(kind, detail) values ('unknown_payment', 'Paystack reported a payment we do not know: ' || left(coalesce(p_reference,''),60) || ' (' || p_amount_kobo/100 || ' naira)');
    return jsonb_build_object('ok', false, 'error', 'unknown');
  end if;
  if pay.status = 'success' then return jsonb_build_object('ok', true, 'already', true); end if;
  if pay.amount_kobo <> p_amount_kobo then
    insert into public.alerts(kind, detail, school_id) values ('amount_mismatch', 'Payment ' || pay.reference || ' expected ' || pay.amount_kobo/100 || ' naira but received ' || p_amount_kobo/100, pay.school_id);
    return jsonb_build_object('ok', false, 'error', 'amount');
  end if;
  select * into s from public.schools where id = pay.school_id for update;
  update public.payments set status = 'success', paid_at = now() where id = pay.id;
  if pay.purpose = 'addon' then
    gb := greatest(1, (pay.amount_kobo / 600000)::integer);
    update public.schools set extra_storage_mb = extra_storage_mb + gb * 1024, renew_extra = true where id = s.id;
  else
    base := greatest(coalesce(s.plan_end, current_date), current_date);
    nxt := (base + case pay.purpose when 'year' then interval '1 year' else interval '4 months' end)::date;
    update public.schools set status = 'active', plan_start = coalesce(plan_start, current_date), plan_end = nxt where id = s.id;
    update public.payments set period_from = base, period_to = nxt where id = pay.id;
  end if;
  return jsonb_build_object('ok', true, 'school_id', s.id);
end $$;

-- who may call what
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.ping() to anon, authenticated;
grant execute on function public.check_result(text,text,text) to anon, authenticated;
grant execute on function public.like_project(uuid,text) to anon, authenticated;
grant execute on function public.report_project(uuid,text,text) to anon, authenticated;
grant execute on function public.track_view(uuid) to anon, authenticated;
grant execute on function public.register_school(text,text,text,text,text,text,text,text,text) to authenticated;
grant execute on function public.join_school(uuid,text,text,text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.school_usage(uuid) to authenticated;
grant execute on function public.publish_results(uuid,text,text,text[],jsonb) to authenticated;
grant execute on function public.reset_pin(uuid) to authenticated;
grant execute on function public.set_results_visible(uuid,boolean) to authenticated;
grant execute on function public.delete_result_set(uuid) to authenticated;
grant execute on function public.export_school_data(uuid) to authenticated;
grant execute on function public.report_counts(uuid) to authenticated;
grant execute on function public.am_owner() to authenticated;
grant execute on function public.remove_teacher(uuid) to authenticated;
grant execute on function public.check_upload(uuid,text,bigint) to authenticated;
grant execute on function public.file_access(text) to service_role;
grant execute on function public.apply_payment(text,bigint) to service_role;
