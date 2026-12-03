-- 001: Private Multi-User Personal Reviewer Schema (4 core application tables only)
-- Enforces cross-user relationship isolation via composite foreign keys
-- and prevents ownership transfer via BEFORE UPDATE triggers.

create extension if not exists pgcrypto with schema extensions;

-- Non-exposed private schema for security helpers
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Automatic updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- Prevent transferring record ownership between users
create or replace function public.prevent_user_id_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'Record ownership cannot be transferred.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 1. Subjects
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint subjects_id_user_unique unique (id, user_id),
  constraint subjects_name_length_chk check (char_length(btrim(name)) between 1 and 160),
  constraint subjects_description_length_chk check (description is null or char_length(description) <= 1000)
);

-- 2. Topics (composite FK guarantees topic.user_id === subject.user_id)
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid not null,
  name text not null,
  description text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint topics_id_user_unique unique (id, user_id),
  constraint topics_subject_owner_fkey
    foreign key (subject_id, user_id)
    references public.subjects (id, user_id)
    on delete cascade,
  constraint topics_name_length_chk check (char_length(btrim(name)) between 1 and 160),
  constraint topics_description_length_chk check (description is null or char_length(description) <= 1000)
);

-- 3. Reviewers (composite FK guarantees reviewer.user_id === topic.user_id)
create table public.reviewers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic_id uuid not null,
  title text not null,
  content text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint reviewers_topic_owner_fkey
    foreign key (topic_id, user_id)
    references public.topics (id, user_id)
    on delete cascade,
  constraint reviewers_title_length_chk check (char_length(btrim(title)) between 1 and 240),
  constraint reviewers_content_nonempty_chk check (char_length(btrim(content)) >= 1)
);

-- 4. Questions (centralized per-user question bank; composite FK enforces topic ownership)
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic_id uuid not null,
  type text not null,
  question text not null,
  choices jsonb,
  answer jsonb not null,
  explanation text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint questions_topic_owner_fkey
    foreign key (topic_id, user_id)
    references public.topics (id, user_id)
    on delete cascade,
  constraint questions_type_allowed_chk check (
    type in (
      'multiple_choice',
      'identification',
      'true_or_false',
      'modified_true_or_false',
      'enumeration',
      'matching'
    )
  ),
  constraint questions_question_nonempty_chk check (char_length(btrim(question)) >= 1),
  constraint questions_answer_object_chk check (jsonb_typeof(answer) = 'object'),
  constraint questions_choices_type_chk check (
    choices is null or jsonb_typeof(choices) in ('array', 'object')
  ),
  constraint questions_explanation_length_chk check (
    explanation is null or char_length(explanation) <= 4000
  )
);

-- Automatic updated_at triggers
create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

create trigger trg_topics_updated_at
  before update on public.topics
  for each row execute function public.set_updated_at();

create trigger trg_reviewers_updated_at
  before update on public.reviewers
  for each row execute function public.set_updated_at();

create trigger trg_questions_updated_at
  before update on public.questions
  for each row execute function public.set_updated_at();

-- Immutable user_id ownership triggers
create trigger trg_subjects_immutable_owner
  before update on public.subjects
  for each row execute function public.prevent_user_id_change();

create trigger trg_topics_immutable_owner
  before update on public.topics
  for each row execute function public.prevent_user_id_change();

create trigger trg_reviewers_immutable_owner
  before update on public.reviewers
  for each row execute function public.prevent_user_id_change();

create trigger trg_questions_immutable_owner
  before update on public.questions
  for each row execute function public.prevent_user_id_change();

-- Indexes for user_id, foreign keys, sorting, and scoped search
create index subjects_user_name_lower_idx
  on public.subjects (user_id, lower(name));

create index topics_user_subject_idx
  on public.topics (user_id, subject_id);

create index topics_user_subject_name_lower_idx
  on public.topics (user_id, subject_id, lower(name));

create index reviewers_user_topic_updated_idx
  on public.reviewers (user_id, topic_id, updated_at desc);

create index reviewers_user_title_lower_idx
  on public.reviewers (user_id, lower(title));

create index questions_user_topic_idx
  on public.questions (user_id, topic_id);

create index questions_user_topic_type_idx
  on public.questions (user_id, topic_id, type);

create index questions_user_topic_updated_idx
  on public.questions (user_id, topic_id, updated_at desc);

-- Covering indexes matching composite FK column order for optimal CASCADE & JOIN performance
create index topics_subject_user_fk_idx
  on public.topics (subject_id, user_id);

create index reviewers_topic_user_fk_idx
  on public.reviewers (topic_id, user_id);

create index questions_topic_user_fk_idx
  on public.questions (topic_id, user_id);
