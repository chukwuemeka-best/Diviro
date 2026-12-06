-- Store (owner-defined products), school groups with discounts, verified badge, school gallery.

-- ===== groups =====
create table public.school_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  discount_pct integer not null default 0 check (discount_pct between 0 and 100),
  created_at timestamptz not null default now()
);
alter table public.schools add column group_id uuid references public.school_groups(id) on delete set null;
alter table public.schools add column verified boolean not null default false;
create index schools_group_idx on public.schools(group_id);

-- ===== products =====
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 400),
  kind text not null default 'other' check (kind in ('badge','storage','service','other')),
  price_kobo bigint not null check (price_kobo > 0),
  storage_mb integer not null default 0 check (storage_mb >= 0),
  billing text not null default 'once' check (billing in ('once','yearly')),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.school_products (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  status text not null default 'active' check (status in ('active','revoked')),
  granted_by text not null default 'payment' check (granted_by in ('payment','owner')),
  granted_at timestamptz not null default now(),
  expires_at date,
  payment_id uuid references public.payments(id) on delete set null,
  unique (school_id, product_id)
);
create index school_products_product_idx on public.school_products(product_id);
create index school_products_payment_idx on public.school_products(payment_id);

alter table public.payments drop constraint if exists payments_purpose_check;
alter table public.payments add constraint payments_purpose_check check (purpose in ('term','year','addon','product'));
alter table public.payments add column product_id uuid references public.products(id) on delete set null;
create index payments_product_idx on public.payments(product_id);

-- ===== gallery (up to 3 pictures per school) =====
create table public.school_gallery (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  image_path text not null,
  image_bytes bigint not null default 0 check (image_bytes >= 0),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index school_gallery_school_idx on public.school_gallery(school_id, sort);

create function app.gallery_limit() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.school_gallery where school_id = new.school_id) >= 3 then
    raise exception 'A school can show up to 3 pictures. Remove one first.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger gallery_limit before insert on public.school_gallery for each row execute function app.gallery_limit();
create trigger gallery_quota before insert on public.school_gallery for each row execute function app.enforce_write();

-- gallery pictures count in the school's storage
create or replace function app.used_bytes(sid uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce((select sum(file_bytes) from public.notes where school_id = sid),0)
      + coalesce((select sum(file_bytes) from public.library_items where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.notices where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.projects where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.school_gallery where school_id = sid),0) $$;

-- ===== helpers =====
create function app.uid_group() returns uuid language sql stable security definer set search_path = '' as
$$ select group_id from public.schools where id = (select app.uid_school()) $$;
grant execute on function app.uid_group() to anon, authenticated;

-- keeps schools.verified in step with the badge products a school holds
create function app.sync_verified() returns trigger language plpgsql security definer set search_path = '' as $$
declare sid uuid := coalesce(new.school_id, old.school_id);
begin
  update public.schools set verified = exists (
    select 1 from public.school_products sp join public.products p on p.id = sp.product_id
    where sp.school_id = sid and sp.status = 'active' and p.kind = 'badge') where id = sid;
  return null;
end $$;
create trigger school_products_verified after insert or update or delete on public.school_products
  for each row execute function app.sync_verified();

-- a school admin may not move itself into a group or give itself the tick
create or replace function app.lock_school() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and not app.is_owner() and (new.status <> old.status or new.plan_start is distinct from old.plan_start
     or new.plan_end is distinct from old.plan_end or new.free_first_year <> old.free_first_year
     or new.extra_storage_mb <> old.extra_storage_mb or new.code <> old.code or new.type <> old.type
     or new.group_id is distinct from old.group_id or new.verified <> old.verified) then
    raise exception 'only DIVIRO can change the plan, status or storage' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ===== security rules =====
alter table public.school_groups enable row level security;
alter table public.products enable row level security;
alter table public.school_products enable row level security;
alter table public.school_gallery enable row level security;
revoke all on public.school_groups, public.products, public.school_products from anon;

create policy school_groups_owner on public.school_groups for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy school_groups_own on public.school_groups for select to authenticated using (id = (select app.uid_group()));
create policy products_owner on public.products for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy products_read on public.products for select to authenticated using (active);
create policy school_products_owner on public.school_products for all to authenticated using (app.is_owner()) with check (app.is_owner());
create policy school_products_admin_read on public.school_products for select to authenticated using (app.is_admin(school_id));
create policy gallery_read on public.school_gallery for select to anon, authenticated using (app.can_read(school_id));
create policy gallery_admin_insert on public.school_gallery for insert to authenticated with check (app.is_admin(school_id));
create policy gallery_admin_delete on public.school_gallery for delete to authenticated using (app.is_admin(school_id));
create policy gallery_owner on public.school_gallery for all to authenticated using (app.is_owner()) with check (app.is_owner());

-- ===== owner grants / revokes a product by hand =====
create function public.owner_grant_product(p_school uuid, p_product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.products%rowtype; had boolean;
begin
  if not app.is_owner() then raise exception 'not allowed'; end if;
  select * into pr from public.products where id = p_product;
  if not found then raise exception 'product not found'; end if;
  select exists (select 1 from public.school_products where school_id = p_school and product_id = p_product and status = 'active') into had;
  insert into public.school_products(school_id, product_id, status, granted_by, expires_at)
    values (p_school, p_product, 'active', 'owner', case pr.billing when 'yearly' then current_date + 365 end)
    on conflict (school_id, product_id) do update set status = 'active', granted_by = 'owner', granted_at = now(), expires_at = excluded.expires_at;
  if pr.kind = 'storage' and not had then
    update public.schools set extra_storage_mb = extra_storage_mb + pr.storage_mb where id = p_school;
  end if;
end $$;

create function public.owner_revoke_product(p_school uuid, p_product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pr public.products%rowtype; had boolean;
begin
  if not app.is_owner() then raise exception 'not allowed'; end if;
  select * into pr from public.products where id = p_product;
  select exists (select 1 from public.school_products where school_id = p_school and product_id = p_product and status = 'active') into had;
  update public.school_products set status = 'revoked' where school_id = p_school and product_id = p_product;
  if had and pr.kind = 'storage' then
    update public.schools set extra_storage_mb = greatest(0, extra_storage_mb - pr.storage_mb) where id = p_school;
  end if;
end $$;
revoke execute on function public.owner_grant_product(uuid,uuid), public.owner_revoke_product(uuid,uuid) from public, anon;
grant execute on function public.owner_grant_product(uuid,uuid), public.owner_revoke_product(uuid,uuid) to authenticated;

-- ===== uploads and file reads now know about gallery pictures =====
create or replace function public.check_upload(p_school uuid, p_kind text, p_bytes bigint) returns void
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
    when 'gallery' then app.is_admin(p_school)
    when 'project' then (select app.uid_school()) = p_school
    else false end;
  if not coalesce(ok,false) then raise exception 'You are not allowed to upload here'; end if;
  if not app.can_write(p_school) then raise exception 'plan_inactive: this school plan has ended, uploads are paused'; end if;
  if p_kind <> 'logo' and app.used_bytes(p_school) + p_bytes > app.limit_bytes(p_school) then raise exception 'storage_full: this school has no storage left'; end if;
end $$;

create or replace function public.file_access(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.notes where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.library_items where file_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.notices where image_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.projects where image_path = p_path and not hidden and app.can_read(school_id))
      or exists (select 1 from public.school_gallery where image_path = p_path and app.can_read(school_id))
      or exists (select 1 from public.schools where logo_path = p_path and status = 'active')
$$;

-- ===== a confirmed payment: plan, storage pack, or store product =====
create or replace function public.apply_payment(p_reference text, p_amount_kobo bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
    base := greatest(coalesce(s.plan_end, current_date), current_date);
    nxt := (base + case pay.purpose when 'year' then interval '1 year' else interval '4 months' end)::date;
    update public.schools set status = 'active', plan_start = coalesce(plan_start, current_date), plan_end = nxt where id = s.id;
    update public.payments set period_from = base, period_to = nxt where id = pay.id;
  end if;
  return jsonb_build_object('ok', true, 'school_id', s.id);
end $$;
