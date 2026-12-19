-- Free plan: 100 MB, 20 accounts, no AI, no extra storage. Upgrading to Pro by payment keeps all data.
alter table public.schools add column if not exists plan text not null default 'pro' check (plan in ('free','pro'));

create or replace function app.lock_school() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and not app.is_owner() and (new.status <> old.status or new.plan_start is distinct from old.plan_start
     or new.plan_end is distinct from old.plan_end or new.free_first_year <> old.free_first_year
     or new.extra_storage_mb <> old.extra_storage_mb or new.code <> old.code or new.type <> old.type
     or new.group_id is distinct from old.group_id or new.verified <> old.verified or new.plan is distinct from old.plan) then
    raise exception 'only DIVIRO can change the plan, status or storage' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function app.limit_bytes(sid uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select case when s.plan = 'free' then 100::bigint * 1048576
               else (case s.type when 'primary' then 700 else 1024 end + s.extra_storage_mb)::bigint * 1048576 end from public.schools s where s.id = sid $$;

-- A school admin starts the Free plan (only before any payment or code).
create or replace function public.start_free_plan() returns text language plpgsql security definer set search_path = '' as $$
declare sid uuid := app.uid_school(); s public.schools%rowtype;
begin
  if sid is null or not app.is_admin(sid) then raise exception 'Only the school admin can do this'; end if;
  select * into s from public.schools where id = sid for update;
  if s.plan = 'free' and s.status = 'active' then return 'free'; end if;
  if s.status in ('suspended','archived') then raise exception 'This school is closed'; end if;
  if exists (select 1 from public.payments where school_id = sid and status = 'success') or (s.plan_end is not null and s.plan_end >= current_date) then
    raise exception 'This school already has a plan';
  end if;
  update public.schools set plan = 'free', status = 'active', plan_start = current_date, plan_end = date '2099-12-31' where id = sid;
  return 'free';
end $$;
revoke all on function public.start_free_plan() from public, anon;
grant execute on function public.start_free_plan() to authenticated;

-- Payment: a Free school becomes Pro and its Pro period starts today (not in 2099).
create or replace function public.apply_payment(p_reference text, p_amount_kobo bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare pay public.payments%rowtype; s public.schools%rowtype; base date; nxt date; gb integer; pr public.products%rowtype;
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
  if pay.purpose = 'product' then
    select * into pr from public.products where id = pay.product_id;
    if not found then
      insert into public.alerts(kind, detail, school_id) values ('product_missing', 'Payment ' || pay.reference || ' was for a product that no longer exists', pay.school_id);
      return jsonb_build_object('ok', true, 'school_id', s.id, 'warning', 'product_missing');
    end if;
    insert into public.school_products(school_id, product_id, status, granted_by, payment_id, expires_at)
      values (s.id, pr.id, 'active', 'payment', pay.id, case pr.billing when 'yearly' then current_date + 365 end)
      on conflict (school_id, product_id) do update set status = 'active', granted_by = 'payment', granted_at = now(), payment_id = excluded.payment_id,
        expires_at = case pr.billing when 'yearly' then greatest(coalesce(public.school_products.expires_at, current_date), current_date) + 365 end;
    if pr.kind = 'storage' then
      update public.schools set extra_storage_mb = extra_storage_mb + pr.storage_mb where id = s.id;
    end if;
  elsif pay.purpose = 'addon' then
    gb := greatest(1, (pay.amount_kobo / 600000)::integer);
    update public.schools set extra_storage_mb = extra_storage_mb + gb * 1024, renew_extra = true where id = s.id;
  else
    base := case when s.plan = 'free' then current_date else greatest(coalesce(s.plan_end, current_date), current_date) end;
    nxt := (base + case pay.purpose when 'year' then interval '1 year' else interval '4 months' end)::date;
    update public.schools set status = 'active', plan = 'pro', plan_start = case when s.plan = 'free' then current_date else coalesce(plan_start, current_date) end, plan_end = nxt where id = s.id;
    update public.payments set period_from = base, period_to = nxt where id = pay.id;
  end if;
  return jsonb_build_object('ok', true, 'school_id', s.id);
end $$;

-- An access code upgrades a Free school to Pro for the code's months.
create or replace function public.apply_referral(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare sid uuid := app.uid_school(); c public.referral_codes; ac public.access_codes; cur text; pe date; pl text;
begin
  if sid is null or not app.is_admin(sid) then raise exception 'Only the school admin can do this'; end if;
  select * into ac from public.access_codes where code = upper(trim(p_code)) for update;
  if found then
    if ac.paused or ac.uses >= ac.max_uses or (ac.expires_on is not null and current_date > ac.expires_on) then raise exception 'This code is not valid'; end if;
    if exists(select 1 from public.access_code_uses where school_id = sid) then raise exception 'A code was already used for this school'; end if;
    if exists(select 1 from public.payments where school_id = sid and status = 'success') then raise exception 'A code can only be added before the first payment'; end if;
    select plan_end, plan into pe, pl from public.schools where id = sid;
    if pe is not null and pe >= current_date and pl <> 'free' then raise exception 'This school already has an active plan'; end if;
    insert into public.access_code_uses(school_id, code) values (sid, ac.code);
    update public.access_codes set uses = uses + 1 where code = ac.code;
    update public.schools set status = 'active', plan = 'pro', plan_start = current_date, plan_end = (current_date + make_interval(months => ac.months))::date where id = sid;
    return 'access';
  end if;
  select referral_code into cur from public.schools where id = sid;
  if cur is not null then raise exception 'A code is already saved for this school'; end if;
  if exists(select 1 from public.payments where school_id = sid and status = 'success') then raise exception 'A code can only be added before the first payment'; end if;
  select * into c from public.referral_codes where code = upper(trim(p_code));
  if not found or c.paused or current_date not between c.starts_on and c.ends_on then raise exception 'This code is not valid'; end if;
  update public.schools set referral_code = c.code where id = sid;
  return c.code;
end $$;

-- Free schools hold at most 20 accounts.
create or replace function public.join_school(p_school uuid, p_name text, p_phone text, p_invite text default null, p_username text default null, p_join_id text default null) returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r text := 'student'; inv public.invites%rowtype; jm text; tok text := trim(coalesce(p_invite,'')); k public.school_secrets%rowtype; cur public.profiles%rowtype; has boolean; via_inv boolean := false; want text;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select * into cur from public.profiles where id = uid; has := found;
  if not app.plan_ok(p_school) then raise exception 'this school is not open yet'; end if;
  select join_mode into jm from public.school_settings where school_id = p_school;
  select * into k from public.school_secrets where school_id = p_school;
  if tok <> '' then
    select * into inv from public.invites where token = tok and school_id = p_school and used_by is null and expires_at > now() for update;
    if found then via_inv := true; r := inv.role; update public.invites set used_by = uid where token = inv.token;
    elsif k.teacher_hash is not null and k.teacher_hash = extensions.crypt(tok, k.teacher_hash) then r := 'teacher';
    elsif k.student_hash is not null and k.student_hash = extensions.crypt(tok, k.student_hash) then r := 'student';
    else raise exception 'That password is not right.'; end if;
  else
    if coalesce(jm,'open') = 'invite' or k.student_hash is not null then raise exception 'This school needs its student password. Please ask your school for it.'; end if;
  end if;
  if not via_inv then
    if (select count(*) from public.join_attempts where user_id = uid and at > now() - interval '15 minutes') >= 8 then
      raise exception 'Too many wrong tries. Please wait 15 minutes and try again.';
    end if;
    select join_id into want from public.schools where id = p_school;
    if want is null or upper(regexp_replace(coalesce(p_join_id,''), '\s', '', 'g')) <> upper(want) then
      insert into public.join_attempts(user_id) values (uid);
      return 'bad_id';
    end if;
  end if;
  if has then
    if r = 'teacher' then
      insert into public.memberships(user_id,school_id,role) values (uid,p_school,'teacher')
        on conflict (user_id, school_id) do update set role = case when public.memberships.role = 'admin' then 'admin' else 'teacher' end;
      if cur.school_id = p_school and cur.role = 'student' then update public.profiles set role = 'teacher' where id = uid; end if;
      return 'teacher';
    end if;
    raise exception 'this account already belongs to a school';
  end if;
  if (select plan from public.schools where id = p_school) = 'free' and (select count(*) from public.profiles where school_id = p_school) >= 20 then
    raise exception 'This school has reached the 20 accounts of the Free plan. Please ask your school admin to upgrade to Pro.';
  end if;
  insert into public.profiles(id,role,school_id,full_name,phone,username) values (uid,r,p_school,trim(p_name),nullif(trim(coalesce(p_phone,'')),''),app.pick_username(p_username,p_name));
  insert into public.memberships(user_id,school_id,role) values (uid,p_school,r);
  return r;
end $$;

create or replace function public.school_usage(p_school uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.is_staff(p_school) or app.is_owner()) then raise exception 'not allowed'; end if;
  return (select jsonb_build_object('used_bytes', app.used_bytes(p_school), 'limit_bytes', app.limit_bytes(p_school),
          'can_write', app.can_write(p_school), 'plan_end', s.plan_end, 'status', s.status, 'plan', s.plan,
          'accounts', (select count(*) from public.profiles where school_id = p_school)) from public.schools s where s.id = p_school);
end $$;
