-- Allow note_ai to store one cached explanation per note and normalized term.
-- Explanations use lang='term:<normalized term>' so the existing composite key
-- keeps separate terms independent without adding a new table.
alter table public.note_ai
  drop constraint if exists note_ai_kind_check;

alter table public.note_ai
  add constraint note_ai_kind_check
  check (kind in ('questions', 'text', 'summary', 'translation', 'explanation'));
