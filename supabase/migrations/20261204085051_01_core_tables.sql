
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app;

-- ============ schools and people ============
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{2,6}$'),
  name text not null check (char_length(name) between 3 and 120),
  type text not null check (type in ('primary','secondary')),
  town text, state text,
  phone text not null check (char_length(phone) >= 10),
  email text,
  logo_path text,
  status text not null default 'pending' check (status in ('pending','active','suspended','archived')),
  free_first_year boolean not null default false,
  plan_start date,
  plan_end date,
  extra_storage_mb integer not null default 0 check (extra_storage_mb >= 0),
  renew_extra boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('student','teacher','admin','ambassador')),
  school_id uuid references public.schools(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone text not null check (char_length(phone) >= 10),
  avatar_path text,
  created_at timestamptz not null default now(),
  check (role = 'ambassador' or school_id is not null)
);
create index profiles_school_idx on public.profiles(school_id);

create table public.platform_owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.invites (
  token text primary key default encode(extensions.gen_random_bytes(9),'hex'),
  school_id uuid not null references public.schools(id) on delete cascade,
  role text not null default 'teacher' check (role = 'teacher'),
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index invites_school_idx on public.invites(school_id);

-- ============ content ============
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text,
  title text not null check (char_length(title) between 3 and 120),
  class_level text not null,
  term text not null check (term in ('First term','Second term','Third term')),
  session text not null,
  subject text not null,
  description text not null default '' check (char_length(description) <= 200),
  file_path text,
  file_name text,
  file_bytes bigint not null default 0 check (file_bytes >= 0),
  created_at timestamptz not null default now()
);
create index notes_school_idx on public.notes(school_id, class_level, term);
create index notes_author_idx on public.notes(author_id);

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  image_path text,
  image_bytes bigint not null default 0 check (image_bytes >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index notices_school_idx on public.notices(school_id, created_at desc);

create table public.library_items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete cascade, -- null = DIVIRO general library
  title text not null check (char_length(title) between 3 and 120),
  kind text not null default 'Document',
  source_url text,
  file_path text,
  file_bytes bigint not null default 0 check (file_bytes >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index library_school_idx on public.library_items(school_id);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text,
  title text not null check (char_length(title) between 3 and 120),
  body text not null default '' check (char_length(body) <= 8000),
  type text not null default 'Story',
  image_path text,
  image_bytes bigint not null default 0 check (image_bytes >= 0),
  likes integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index projects_school_idx on public.projects(school_id, created_at desc);
create index projects_author_idx on public.projects(author_id);

create table public.project_likes (
  project_id uuid not null references public.projects(id) on delete cascade,
  device text not null check (char_length(device) between 8 and 64),
  primary key (project_id, device)
);

create table public.note_stats (
  note_id uuid not null references public.notes(id) on delete cascade,
  day date not null default current_date,
  views integer not null default 0,
  primary key (note_id, day)
);

-- ============ results ============
create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  seq integer not null,
  student_no text not null,
  name text not null check (char_length(name) between 2 and 120),   -- same names are allowed
  class_name text,
  admission_no text,
  pin_hash text not null,
  created_at timestamptz not null default now(),
  unique (school_id, seq),
  unique (school_id, student_no)
);

create table public.result_sets (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  term_label text not null,
  template text not null default 'classic' check (template in ('classic','report','tiles','compact','bars')),
  subjects text[] not null,
  visible boolean not null default true,
  published_at timestamptz not null default now(),
  unique (school_id, term_label)
);

create table public.result_scores (
  set_id uuid not null references public.result_sets(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  scores jsonb not null,           -- array of numbers; null = absent (AB)
  primary key (set_id, student_id)
);
create index result_scores_student_idx on public.result_scores(student_id);

create table public.result_log (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools(id) on delete cascade,
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index result_log_school_idx on public.result_log(school_id, created_at desc);

create table public.result_attempts (
  key text primary key,
  fails integer not null default 0,
  locked_until timestamptz
);

-- ============ money ============
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  provider text not null default 'paystack',
  reference text not null unique,
  status text not null default 'pending' check (status in ('pending','success','failed','refunded')),
  purpose text not null default 'term' check (purpose in ('term','year','addon')),
  period_from date, period_to date,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index payments_school_idx on public.payments(school_id, created_at desc);

-- ============ helper functions (not exposed through the API) ============
create function app.uid_school() returns uuid language sql stable security definer set search_path = '' as
$$ select school_id from public.profiles where id = (select auth.uid()) $$;
create function app.uid_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = (select auth.uid()) $$;
create function app.is_owner() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.platform_owners where user_id = (select auth.uid())) $$;
create function app.is_staff(sid uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = (select auth.uid()) and school_id = sid and role in ('teacher','admin')) $$;
create function app.is_admin(sid uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = (select auth.uid()) and school_id = sid and role = 'admin') $$;
-- readable: active school until plan end + 14 days grace + 90 days read-only
create function app.can_read(sid uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select sid is null or exists (select 1 from public.schools s where s.id = sid and s.status = 'active' and s.plan_end is not null and current_date <= s.plan_end + 104) $$;
-- writable: active school until plan end + 14 days grace
create function app.can_write(sid uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.schools s where s.id = sid and s.status = 'active' and s.plan_end is not null and current_date <= s.plan_end + 14) $$;
create function app.limit_bytes(sid uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select (case s.type when 'primary' then 700 else 1024 end + s.extra_storage_mb)::bigint * 1048576 from public.schools s where s.id = sid $$;
create function app.used_bytes(sid uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce((select sum(file_bytes) from public.notes where school_id = sid),0)
      + coalesce((select sum(file_bytes) from public.library_items where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.notices where school_id = sid),0)
      + coalesce((select sum(image_bytes) from public.projects where school_id = sid),0) $$;

grant usage on schema app to anon, authenticated;
grant execute on all functions in schema app to anon, authenticated;
