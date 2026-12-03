-- 002: Strict User-Owned Row Level Security, Active/Verified Session Enforcement, and User Helpers
-- Security guarantees:
-- 1. Unauthenticated (anon) visitors have ZERO access to all tables and RPCs.
-- 2. Every SELECT, INSERT, UPDATE, DELETE policy requires user_id = auth.uid().
-- 3. Suspended (banned_until > now()) or unverified (email_confirmed_at is null) users are
--    blocked immediately at the database RLS layer even if an access JWT has not yet expired.
-- 4. Administrators do NOT receive blanket RLS access to users' private study tables.

-- Active + email-verified check in non-exposed `private` schema
create or replace function private.is_active_verified_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= timezone('utc', now()))
  );
$$;

revoke all on function private.is_active_verified_user() from public, anon;
grant execute on function private.is_active_verified_user() to authenticated;

-- Revoke all access from public and anon; grant explicit privileges to authenticated only
revoke all on public.subjects, public.topics, public.reviewers, public.questions from public, anon;
grant select, insert, update, delete on public.subjects, public.topics, public.reviewers, public.questions to authenticated;

-- Enable RLS on every application table
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.reviewers enable row level security;
alter table public.questions enable row level security;

-- SUBJECTS RLS
create policy "subjects_select_own"
  on public.subjects for select to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "subjects_insert_own"
  on public.subjects for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "subjects_update_own"
  on public.subjects for update to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()))
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "subjects_delete_own"
  on public.subjects for delete to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

-- TOPICS RLS
create policy "topics_select_own"
  on public.topics for select to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "topics_insert_own"
  on public.topics for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "topics_update_own"
  on public.topics for update to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()))
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "topics_delete_own"
  on public.topics for delete to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

-- REVIEWERS RLS
create policy "reviewers_select_own"
  on public.reviewers for select to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "reviewers_insert_own"
  on public.reviewers for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "reviewers_update_own"
  on public.reviewers for update to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()))
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "reviewers_delete_own"
  on public.reviewers for delete to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

-- QUESTIONS RLS
create policy "questions_select_own"
  on public.questions for select to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "questions_insert_own"
  on public.questions for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "questions_update_own"
  on public.questions for update to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()))
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

create policy "questions_delete_own"
  on public.questions for delete to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

-- Lightweight SECURITY INVOKER read helpers (egress-minimal, RLS-enforced per authenticated user)

create or replace function public.get_my_catalog_version()
returns table (
  catalog_version text,
  subject_count integer,
  topic_count integer,
  reviewer_count integer,
  question_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with
    me as (select (select auth.uid()) as uid),
    s as (select count(*)::int as cnt, max(updated_at) as ts from public.subjects where user_id = (select uid from me)),
    t as (select count(*)::int as cnt, max(updated_at) as ts from public.topics where user_id = (select uid from me)),
    r as (select count(*)::int as cnt, max(updated_at) as ts from public.reviewers where user_id = (select uid from me)),
    q as (select count(*)::int as cnt, max(updated_at) as ts from public.questions where user_id = (select uid from me))
  select
    concat_ws(
      '|',
      coalesce(extract(epoch from s.ts)::bigint, 0), s.cnt,
      coalesce(extract(epoch from t.ts)::bigint, 0), t.cnt,
      coalesce(extract(epoch from r.ts)::bigint, 0), r.cnt,
      coalesce(extract(epoch from q.ts)::bigint, 0), q.cnt
    ) as catalog_version,
    s.cnt as subject_count,
    t.cnt as topic_count,
    r.cnt as reviewer_count,
    q.cnt as question_count
  from s, t, r, q;
$$;

create or replace function public.get_my_topic_question_stats()
returns table (
  topic_id uuid,
  question_count integer,
  latest_updated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    q.topic_id,
    count(*)::int as question_count,
    max(q.updated_at) as latest_updated_at
  from public.questions q
  where q.user_id = (select auth.uid())
  group by q.topic_id;
$$;

create or replace function public.search_my_catalog(
  search_query text,
  result_limit integer default 16
)
returns table (
  entity_type text,
  entity_id uuid,
  title text,
  subtitle text,
  subject_id uuid,
  topic_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select
      (select auth.uid()) as uid,
      '%' || lower(btrim(coalesce(search_query, ''))) || '%' as pattern,
      least(greatest(coalesce(result_limit, 16), 1), 25) as lim
  )
  select * from (
    (
      select
        'subject'::text as entity_type,
        s.id as entity_id,
        s.name as title,
        coalesce(s.description, '') as subtitle,
        s.id as subject_id,
        null::uuid as topic_id
      from public.subjects s, params p
      where s.user_id = p.uid
        and (lower(s.name) like p.pattern or lower(coalesce(s.description, '')) like p.pattern)
      order by s.name asc
      limit (select lim from params)
    )
    union all
    (
      select
        'topic'::text as entity_type,
        t.id as entity_id,
        t.name as title,
        s.name as subtitle,
        t.subject_id as subject_id,
        t.id as topic_id
      from public.topics t
      join public.subjects s on s.id = t.subject_id and s.user_id = t.user_id,
      params p
      where t.user_id = p.uid
        and (lower(t.name) like p.pattern or lower(coalesce(t.description, '')) like p.pattern)
      order by t.name asc
      limit (select lim from params)
    )
    union all
    (
      select
        'reviewer'::text as entity_type,
        r.id as entity_id,
        r.title as title,
        s.name || ' · ' || t.name as subtitle,
        t.subject_id as subject_id,
        r.topic_id as topic_id
      from public.reviewers r
      join public.topics t on t.id = r.topic_id and t.user_id = r.user_id
      join public.subjects s on s.id = t.subject_id and s.user_id = t.user_id,
      params p
      where r.user_id = p.uid
        and lower(r.title) like p.pattern
      order by r.updated_at desc
      limit (select lim from params)
    )
    union all
    (
      select
        'question'::text as entity_type,
        q.id as entity_id,
        left(q.question, 140) as title,
        s.name || ' · ' || t.name as subtitle,
        t.subject_id as subject_id,
        q.topic_id as topic_id
      from public.questions q
      join public.topics t on t.id = q.topic_id and t.user_id = q.user_id
      join public.subjects s on s.id = t.subject_id and s.user_id = t.user_id,
      params p
      where q.user_id = p.uid
        and lower(q.question) like p.pattern
      order by q.updated_at desc
      limit 8
    )
  ) combined
  limit (select lim from params);
$$;

revoke all on function public.get_my_catalog_version() from public, anon;
revoke all on function public.get_my_topic_question_stats() from public, anon;
revoke all on function public.search_my_catalog(text, integer) from public, anon;

grant execute on function public.get_my_catalog_version() to authenticated;
grant execute on function public.get_my_topic_question_stats() to authenticated;
grant execute on function public.search_my_catalog(text, integer) to authenticated;
