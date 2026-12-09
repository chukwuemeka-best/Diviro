-- Phone numbers are only required for schools. Students and teachers may leave it empty.
-- (Applied live; functions join_school and register_school now store an empty phone as null.)
alter table public.profiles alter column phone drop not null;
alter table public.profiles drop constraint if exists profiles_phone_check;
alter table public.profiles add constraint profiles_phone_check check (phone is null or char_length(phone) >= 10);
