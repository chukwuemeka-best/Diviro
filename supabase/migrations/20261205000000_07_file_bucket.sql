-- Private bucket for files until Backblaze B2 is connected. No public or user policies: only the server functions (service role) can reach it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('diviro-files', 'diviro-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;
