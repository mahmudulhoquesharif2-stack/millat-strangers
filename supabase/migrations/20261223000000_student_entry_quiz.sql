create extension if not exists pgcrypto;

create table if not exists public.students (
  student_id text primary key,
  note text,
  created_at timestamptz not null default now()
);

alter table public.sessions
  add column if not exists student_id text references public.students(student_id) on delete set null;

create index if not exists sessions_student_id_idx on public.sessions(student_id);

create table if not exists public.entry_checks (
  challenge_id uuid primary key default gen_random_uuid(),
  student_id text not null references public.students(student_id) on delete cascade,
  terms_accepted boolean not null default false,
  age_confirmed boolean not null default false,
  q1_passed boolean not null default false,
  q2_passed boolean not null default false,
  session_token uuid unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '20 minutes')
);

create index if not exists entry_checks_student_created_idx
  on public.entry_checks(student_id, created_at desc);
create index if not exists entry_checks_session_token_idx
  on public.entry_checks(session_token);
alter table public.entry_checks enable row level security;
