-- Ensure the existing Showcase comments table is represented in migrations,
-- then allow any signed-in account to comment on a visible post at a readable school.
create table if not exists public.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists project_comments_project_created_idx
  on public.project_comments(project_id, created_at);
alter table public.project_comments enable row level security;
grant select on public.project_comments to anon, authenticated;
grant insert, update, delete on public.project_comments to authenticated;
drop policy if exists pc_insert on public.project_comments;
create policy pc_insert on public.project_comments
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.projects p
    where p.id = project_comments.project_id
      and p.school_id = project_comments.school_id
      and not p.hidden
      and app.can_read(p.school_id)
  )
);
