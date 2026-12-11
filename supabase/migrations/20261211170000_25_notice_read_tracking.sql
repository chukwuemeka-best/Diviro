-- Track which school announcements each signed-in member has read.
create table public.notice_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  notice_id uuid not null references public.notices(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, notice_id)
);

alter table public.notice_reads enable row level security;
grant select, insert on public.notice_reads to authenticated;

create policy notice_reads_select_own on public.notice_reads
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.notices n
      where n.id = notice_reads.notice_id
        and app.can_read(n.school_id)
    )
  );

create policy notice_reads_insert_own on public.notice_reads
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.notices n
      where n.id = notice_reads.notice_id
        and app.can_read(n.school_id)
    )
  );

notify pgrst, 'reload schema';
