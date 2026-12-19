-- Flashcards + teacher tests (cached in note_ai) and anonymous weak-topic stats. Already applied live.
alter table public.note_ai drop constraint if exists note_ai_kind_check;
alter table public.note_ai add constraint note_ai_kind_check check (kind in ('questions','text','summary','translation','explanation','flashcards','test'));
create table if not exists public.note_quiz_runs(note_id uuid primary key references public.notes(id) on delete cascade, runs int not null default 0, score_sum int not null default 0, q_sum int not null default 0, updated_at timestamptz not null default now());
create table if not exists public.note_quiz_stats(note_id uuid not null references public.notes(id) on delete cascade, qkey text not null, question text not null, tries int not null default 0, wrong int not null default 0, primary key(note_id,qkey));
alter table public.note_quiz_runs enable row level security;
alter table public.note_quiz_stats enable row level security;
-- record_quiz(p_note uuid, p_items jsonb) and quiz_report(p_school uuid) are defined live (security definer);
-- see migration "38_ai_flashcards_tests_insights" in the Supabase migration history for their full text.
