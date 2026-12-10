-- Public comments on the Diviro-wide Showcase.
-- Any signed-in account can comment on a visible post from any readable active school.
drop policy if exists pc_read on public.project_comments;
create policy pc_read on public.project_comments
for select to anon, authenticated
using (
  exists (
    select 1
    from public.projects p
    where p.id = project_comments.project_id
      and p.school_id = project_comments.school_id
      and not p.hidden
      and app.can_read(p.school_id)
  )
);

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
