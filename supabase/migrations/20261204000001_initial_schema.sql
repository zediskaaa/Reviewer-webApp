-- 001: Core Reviewer WebApp schema (4 core application tables only)
-- Optimized for Supabase Free Plan with strict constraints, FK indexes, and partial indexes.

create extension if not exists pgcrypto with schema extensions;

-- Automatic updated_at trigger function with immutable search_path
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

-- 1. Subjects
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint subjects_name_length_chk check (char_length(btrim(name)) between 1 and 160),
  constraint subjects_description_length_chk check (description is null or char_length(description) <= 1000)
);

-- 2. Topics
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint topics_name_length_chk check (char_length(btrim(name)) between 1 and 160),
  constraint topics_description_length_chk check (description is null or char_length(description) <= 1000)
);

-- 3. Reviewers
create table if not exists public.reviewers (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics (id) on delete cascade,
  title text not null,
  content text not null,
  is_published boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint reviewers_title_length_chk check (char_length(btrim(title)) between 1 and 240),
  constraint reviewers_content_nonempty_chk check (char_length(btrim(content)) >= 1)
);

-- 4. Questions (centralized question bank for Practice Quiz and Flashcards)
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics (id) on delete cascade,
  type text not null,
  question text not null,
  choices jsonb,
  answer jsonb not null,
  explanation text,
  is_published boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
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
drop trigger if exists trg_subjects_updated_at on public.subjects;
create trigger trg_subjects_updated_at
before update on public.subjects
for each row execute function public.set_updated_at();

drop trigger if exists trg_topics_updated_at on public.topics;
create trigger trg_topics_updated_at
before update on public.topics
for each row execute function public.set_updated_at();

drop trigger if exists trg_reviewers_updated_at on public.reviewers;
create trigger trg_reviewers_updated_at
before update on public.reviewers
for each row execute function public.set_updated_at();

drop trigger if exists trg_questions_updated_at on public.questions;
create trigger trg_questions_updated_at
before update on public.questions
for each row execute function public.set_updated_at();

-- Foreign-key, filtering, and partial indexes
create index if not exists subjects_name_lower_idx
  on public.subjects (lower(name));

create index if not exists topics_subject_id_idx
  on public.topics (subject_id);

create index if not exists topics_subject_name_lower_idx
  on public.topics (subject_id, lower(name));

create index if not exists reviewers_topic_id_idx
  on public.reviewers (topic_id);

create index if not exists reviewers_published_topic_updated_idx
  on public.reviewers (topic_id, updated_at desc)
  where is_published = true;

create index if not exists reviewers_published_title_lower_idx
  on public.reviewers (lower(title))
  where is_published = true;

create index if not exists questions_topic_id_idx
  on public.questions (topic_id);

create index if not exists questions_published_topic_type_idx
  on public.questions (topic_id, type)
  where is_published = true;

create index if not exists questions_published_topic_updated_idx
  on public.questions (topic_id, updated_at desc)
  where is_published = true;
