-- Settings, workers, audit log, referrals, library sources, comments, requests, ratings.

-- ---------- helpers ----------
create table public.platform_workers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '', can_finance boolean not null default false,
  active boolean not null default true, created_at timestamptz not null default now()
);
alter table public.platform_workers enable row level security;
create function app.is_worker() returns boolean language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.platform_workers w where w.user_id = (select auth.uid()) and w.active) $$;
create function app.worker_finance() returns boolean language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.platform_workers w where w.user_id = (select auth.uid()) and w.active and w.can_finance) $$;
create function app.is_console() returns boolean language sql stable security definer set search_path = '' as
$$ select app.is_owner() or app.is_worker() $$;

create policy workers_owner on public.platform_workers for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy workers_self on public.platform_workers for select to authenticated using (user_id = (select auth.uid()));

create function public.am_worker() returns boolean language sql stable security definer set search_path = '' as $$ select app.is_worker() $$;
create function public.owner_add_worker(p_email text, p_name text, p_finance boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not app.is_owner() then raise exception 'not allowed'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'That person has not created an account yet. Ask them to sign up first.'; end if;
  insert into public.platform_workers(user_id, name, can_finance) values (uid, left(trim(coalesce(p_name,'')),60), coalesce(p_finance,false))
  on conflict (user_id) do update set name = excluded.name, can_finance = excluded.can_finance, active = true;
  insert into public.audit_log(actor, actor_name, action, target, detail) values ((select auth.uid()), 'owner', 'worker_added', uid::text, jsonb_build_object('email', p_email));
end $$;
revoke execute on function public.am_worker(), public.owner_add_worker(text,text,boolean) from public, anon;
grant execute on function public.am_worker(), public.owner_add_worker(text,text,boolean) to authenticated;

-- ---------- site settings ----------
create table public.site_settings (key text primary key, value text not null default '', updated_at timestamptz not null default now());
alter table public.site_settings enable row level security;
create policy settings_read on public.site_settings for select to anon, authenticated using (true);
create policy settings_owner on public.site_settings for all to authenticated using (app.is_owner()) with check (app.is_owner());
insert into public.site_settings(key, value) values ('support_phone',''),('support_whatsapp',''),('support_email','');

-- ---------- audit log ----------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid, actor_name text not null default '', action text not null, target text not null default '',
  detail jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index audit_log_created on public.audit_log (created_at desc);
alter table public.audit_log enable row level security;
create policy audit_read on public.audit_log for select to authenticated using (app.is_console());

create function app.audit_schools() returns trigger language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  select case when app.is_owner() then 'owner' when app.is_worker() then 'worker' else 'system' end into who;
  if new.status is distinct from old.status or new.plan_end is distinct from old.plan_end or new.free_first_year is distinct from old.free_first_year
     or new.group_id is distinct from old.group_id or new.verified is distinct from old.verified or new.extra_storage_mb is distinct from old.extra_storage_mb then
    insert into public.audit_log(actor, actor_name, action, target, detail) values ((select auth.uid()), who, 'school_changed', new.id::text,
      jsonb_build_object('name', new.name, 'status', jsonb_build_array(old.status, new.status), 'plan_end', jsonb_build_array(old.plan_end, new.plan_end),
        'free_first_year', jsonb_build_array(old.free_first_year, new.free_first_year), 'extra_mb', jsonb_build_array(old.extra_storage_mb, new.extra_storage_mb), 'verified', jsonb_build_array(old.verified, new.verified)));
  end if;
  return new;
end $$;
create trigger schools_audit after update on public.schools for each row execute function app.audit_schools();

-- ---------- referrals ----------
create table public.referral_agencies (
  id uuid primary key default gen_random_uuid(), name text not null, phone text not null default '', note text not null default '',
  active boolean not null default true, created_at timestamptz not null default now()
);
create table public.referral_codes (
  code text primary key check (code = upper(code) and length(code) between 3 and 20),
  agency_id uuid not null references public.referral_agencies(id) on delete cascade,
  percent numeric(5,2) not null check (percent >= 0 and percent <= 50),
  starts_on date not null, ends_on date not null check (ends_on >= starts_on), paused boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.referral_commissions (
  id uuid primary key default gen_random_uuid(), agency_id uuid not null references public.referral_agencies(id),
  code text not null, school_id uuid not null unique references public.schools(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null, base_kobo bigint not null, percent numeric(5,2) not null,
  amount_kobo bigint not null, paid_out boolean not null default false, created_at timestamptz not null default now()
);
alter table public.schools add column referral_code text references public.referral_codes(code) on update cascade on delete set null;
alter table public.referral_agencies enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referral_commissions enable row level security;
create policy ref_ag_owner on public.referral_agencies for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy ref_code_owner on public.referral_codes for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy ref_com_owner on public.referral_commissions for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- a school admin may enter a code once, before the first payment
create function public.apply_referral(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare sid uuid := app.uid_school(); c public.referral_codes; cur text;
begin
  if sid is null or not app.is_admin(sid) then raise exception 'Only the school admin can do this'; end if;
  select referral_code into cur from public.schools where id = sid;
  if cur is not null then raise exception 'A code is already saved for this school'; end if;
  if exists(select 1 from public.payments where school_id = sid and status = 'success') then raise exception 'A code can only be added before the first payment'; end if;
  select * into c from public.referral_codes where code = upper(trim(p_code));
  if not found or c.paused or current_date not between c.starts_on and c.ends_on then raise exception 'This code is not valid'; end if;
  update public.schools set referral_code = c.code where id = sid;
  return c.code;
end $$;
revoke execute on function public.apply_referral(text) from public, anon; grant execute on function public.apply_referral(text) to authenticated;

-- commission once, on the first successful payment of a school
create function app.referral_commission() returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.referral_codes; rcode text;
begin
  if new.status <> 'success' or (tg_op = 'UPDATE' and old.status = 'success') then return new; end if;
  if coalesce(new.purpose,'') in ('product') then return new; end if;
  select s.referral_code into rcode from public.schools s where s.id = new.school_id;
  if rcode is null then return new; end if;
  select * into c from public.referral_codes where referral_codes.code = rcode;
  if not found or c.percent <= 0 then return new; end if;
  begin
    insert into public.referral_commissions(agency_id, code, school_id, payment_id, base_kobo, percent, amount_kobo)
    values (c.agency_id, c.code, new.school_id, new.id, new.amount_kobo, c.percent, round(new.amount_kobo * c.percent / 100));
  exception when unique_violation then null; end;
  return new;
end $$;
create trigger payments_referral after insert or update of status on public.payments for each row execute function app.referral_commission();

-- ---------- library sources ----------
create table public.library_sources (
  id uuid primary key default gen_random_uuid(), school_id uuid references public.schools(id) on delete cascade,
  name text not null check (length(name) between 2 and 60), url text not null check (url ~ '^https://'),
  enabled boolean not null default true, created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
alter table public.library_sources enable row level security;
create policy lsrc_read on public.library_sources for select to anon, authenticated using (enabled and (school_id is null or app.can_read(school_id)));
create policy lsrc_owner on public.library_sources for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy lsrc_admin on public.library_sources for all to authenticated using (school_id is not null and app.is_admin(school_id)) with check (school_id is not null and app.is_admin(school_id));

-- ---------- showcase comments ----------
create table public.project_comments (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  author_id uuid not null default auth.uid(), author_name text not null default '',
  body text not null check (length(trim(body)) between 1 and 500), created_at timestamptz not null default now()
);
create index project_comments_p on public.project_comments (project_id, created_at);
alter table public.project_comments enable row level security;
create policy pc_read on public.project_comments for select to anon, authenticated using (app.can_read(school_id));
create policy pc_insert on public.project_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and school_id = app.uid_school() and app.can_write(school_id)
    and exists(select 1 from public.projects p where p.id = project_id and p.school_id = school_id));
create policy pc_delete on public.project_comments for delete to authenticated using (author_id = (select auth.uid()) or app.is_admin(school_id) or app.is_console());

-- ---------- requests and reports to DIVIRO ----------
create table public.support_requests (
  id uuid primary key default gen_random_uuid(), school_id uuid references public.schools(id) on delete set null,
  kind text not null check (kind in ('register','report','language','feedback','other')),
  from_name text not null default '', contact text not null default '', message text not null check (length(trim(message)) between 2 and 1000),
  status text not null default 'open' check (status in ('open','done')), created_at timestamptz not null default now()
);
alter table public.support_requests enable row level security;
create policy sr_console on public.support_requests for select to authenticated using (app.is_console());
create policy sr_console_upd on public.support_requests for update to authenticated using (app.is_console()) with check (app.is_console());
create policy sr_school on public.support_requests for select to authenticated using (school_id is not null and school_id = app.uid_school() and app.is_admin(school_id));
create function public.submit_request(p_kind text, p_name text, p_contact text, p_message text, p_school uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_kind not in ('register','report','language','feedback','other') then raise exception 'Bad request'; end if;
  if (select count(*) from public.support_requests where created_at > now() - interval '1 hour') > 200 then raise exception 'Too many requests. Please try again later.'; end if;
  insert into public.support_requests(school_id, kind, from_name, contact, message)
  values (case when p_school is not null and exists(select 1 from public.schools where id = p_school) then p_school end, left(trim(coalesce(p_name,'')),80), left(trim(coalesce(p_contact,'')),80), left(trim(p_message),1000));
end $$;
revoke execute on function public.submit_request(text,text,text,text,uuid) from public;
grant execute on function public.submit_request(text,text,text,text,uuid) to anon, authenticated;

-- ---------- school ratings ----------
create table public.school_ratings (
  school_id uuid not null references public.schools(id) on delete cascade, rater uuid not null default auth.uid(),
  stars smallint not null check (stars between 1 and 5), comment text not null default '' check (length(comment) <= 300),
  created_at timestamptz not null default now(), primary key (school_id, rater)
);
alter table public.school_ratings enable row level security;
create policy rt_console on public.school_ratings for select to authenticated using (app.is_console());
create policy rt_own on public.school_ratings for all to authenticated using (rater = (select auth.uid())) with check (rater = (select auth.uid()) and school_id = app.uid_school());

-- ---------- worker access (no money unless allowed) ----------
create policy schools_worker_read on public.schools for select to authenticated using (app.is_worker());
create policy alerts_worker on public.alerts for all to authenticated using (app.is_worker()) with check (app.is_worker());
create policy payments_worker on public.payments for select to authenticated using (app.worker_finance());
create policy projects_worker on public.projects for all to authenticated using (app.is_worker()) with check (app.is_worker());
create policy post_reports_worker on public.post_reports for select to authenticated using (app.is_worker());
create policy library_worker on public.library_items for all to authenticated using (app.is_worker() and school_id is null) with check (app.is_worker() and school_id is null);
