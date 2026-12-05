
alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.platform_owners enable row level security;
alter table public.invites enable row level security;
alter table public.notes enable row level security;
alter table public.notices enable row level security;
alter table public.library_items enable row level security;
alter table public.projects enable row level security;
alter table public.project_likes enable row level security;
alter table public.note_stats enable row level security;
alter table public.students enable row level security;
alter table public.result_sets enable row level security;
alter table public.result_scores enable row level security;
alter table public.result_log enable row level security;
alter table public.result_attempts enable row level security;
alter table public.payments enable row level security;

-- anonymous visitors can never touch these tables directly
revoke all on public.profiles, public.platform_owners, public.invites, public.project_likes, public.note_stats,
  public.students, public.result_sets, public.result_scores, public.result_log, public.result_attempts, public.payments from anon;
revoke all on public.platform_owners, public.result_attempts, public.project_likes from authenticated;

-- ===== schools =====
create policy schools_read on public.schools for select to anon, authenticated
  using (status = 'active' or id = (select app.uid_school()));
create policy schools_admin_update on public.schools for update to authenticated
  using (app.is_admin(id)) with check (app.is_admin(id));
create policy schools_owner_all on public.schools for all to authenticated
  using (app.is_owner()) with check (app.is_owner());

-- ===== profiles (schools never see student names) =====
create policy profiles_self_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_admin_read_staff on public.profiles for select to authenticated
  using (role in ('teacher','admin') and school_id = (select app.uid_school()) and (select app.uid_role()) = 'admin');
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_owner_all on public.profiles for all to authenticated
  using (app.is_owner()) with check (app.is_owner());

-- ===== invites =====
create policy invites_admin_all on public.invites for all to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));

-- ===== notes =====
create policy notes_read on public.notes for select to anon, authenticated using (app.can_read(school_id));
create policy notes_insert on public.notes for insert to authenticated
  with check (app.is_staff(school_id) and author_id = (select auth.uid()));
create policy notes_update on public.notes for update to authenticated
  using (author_id = (select auth.uid()) or app.is_admin(school_id))
  with check (app.is_staff(school_id));
create policy notes_delete on public.notes for delete to authenticated
  using (author_id = (select auth.uid()) or app.is_admin(school_id));
create policy notes_owner_all on public.notes for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- ===== notices =====
create policy notices_read on public.notices for select to anon, authenticated using (app.can_read(school_id));
create policy notices_admin_write on public.notices for all to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy notices_owner_all on public.notices for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- ===== library =====
create policy library_read on public.library_items for select to anon, authenticated using (app.can_read(school_id));
create policy library_insert on public.library_items for insert to authenticated
  with check (school_id is not null and app.is_staff(school_id));
create policy library_delete on public.library_items for delete to authenticated
  using (school_id is not null and (created_by = (select auth.uid()) or app.is_admin(school_id)));
create policy library_owner_all on public.library_items for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- ===== showcase projects =====
create policy projects_read on public.projects for select to anon, authenticated
  using ((not hidden and app.can_read(school_id)) or author_id = (select auth.uid()) or app.is_admin(school_id));
create policy projects_insert on public.projects for insert to authenticated
  with check (school_id = (select app.uid_school()) and author_id = (select auth.uid()));
create policy projects_author_update on public.projects for update to authenticated
  using (author_id = (select auth.uid()) and not hidden) with check (author_id = (select auth.uid()) and not hidden);
create policy projects_moderate_update on public.projects for update to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy projects_delete on public.projects for delete to authenticated
  using (author_id = (select auth.uid()) or app.is_admin(school_id));
create policy projects_owner_all on public.projects for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- ===== note stats (staff read their own school's numbers) =====
create policy stats_staff_read on public.note_stats for select to authenticated
  using (app.is_staff((select n.school_id from public.notes n where n.id = note_id)));

-- ===== results: only the school admin; students use the secure function =====
create policy students_admin on public.students for all to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy result_sets_admin on public.result_sets for all to authenticated
  using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy result_scores_admin on public.result_scores for all to authenticated
  using (app.is_admin((select s.school_id from public.result_sets s where s.id = set_id)))
  with check (app.is_admin((select s.school_id from public.result_sets s where s.id = set_id)));
create policy result_log_admin_read on public.result_log for select to authenticated using (app.is_admin(school_id));
create policy result_owner_students on public.students for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- ===== payments: a school sees its own; only the server (payment webhook) can write =====
create policy payments_admin_read on public.payments for select to authenticated using (app.is_admin(school_id));
create policy payments_owner_read on public.payments for select to authenticated using (app.is_owner());

-- ===== triggers =====
create function app.fill_author() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.author_name := (select full_name from public.profiles where id = new.author_id);
  return new;
end $$;
create trigger notes_author before insert on public.notes for each row execute function app.fill_author();
create trigger projects_author before insert on public.projects for each row execute function app.fill_author();

-- stops uploads when the plan is over or storage is full (reading always still works)
create function app.enforce_write() returns trigger language plpgsql set search_path = '' as $$
declare sz bigint; sid uuid;
begin
  sid := nullif(to_jsonb(new)->>'school_id','')::uuid;
  if sid is null or app.is_owner() then return new; end if;
  if not app.can_write(sid) then raise exception 'plan_inactive: this school plan has ended, uploads and posts are paused' using errcode = 'P0001'; end if;
  sz := coalesce(nullif(to_jsonb(new)->>'file_bytes','')::bigint, nullif(to_jsonb(new)->>'image_bytes','')::bigint, 0);
  if sz > 0 and app.used_bytes(sid) + sz > app.limit_bytes(sid) then raise exception 'storage_full: this school has no storage left' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger notes_quota before insert on public.notes for each row execute function app.enforce_write();
create trigger notices_quota before insert on public.notices for each row execute function app.enforce_write();
create trigger library_quota before insert on public.library_items for each row execute function app.enforce_write();
create trigger projects_quota before insert on public.projects for each row execute function app.enforce_write();

-- people cannot promote themselves or move to another school
create function app.lock_profile() returns trigger language plpgsql set search_path = '' as $$
begin
  if not app.is_owner() and (new.role <> old.role or new.school_id is distinct from old.school_id) then
    raise exception 'role and school cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger profiles_lock before update on public.profiles for each row execute function app.lock_profile();

-- a school admin may edit contact details only; plan, status and storage are owner-only
create function app.lock_school() returns trigger language plpgsql set search_path = '' as $$
begin
  if not app.is_owner() and (new.status <> old.status or new.plan_start is distinct from old.plan_start
     or new.plan_end is distinct from old.plan_end or new.free_first_year <> old.free_first_year
     or new.extra_storage_mb <> old.extra_storage_mb or new.code <> old.code or new.type <> old.type) then
    raise exception 'only DIVIRO can change the plan, status or storage' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger schools_lock before update on public.schools for each row execute function app.lock_school();
