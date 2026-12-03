-- 002: Row Level Security (RLS), explicit Data API grants, and lightweight read RPCs
-- Security model:
-- - Students (anon) have read-only access to subjects, topics, and published reviewers/questions.
-- - Administrators are verified strictly via server-managed JWT app_metadata.role = 'admin'.
-- - Never trusts editable user_metadata or client-side claims.

-- Explicit schema & table grants
revoke all on public.subjects, public.topics, public.reviewers, public.questions from public;

grant select on public.subjects, public.topics, public.reviewers, public.questions
  to anon, authenticated;

grant insert, update, delete on public.subjects, public.topics, public.reviewers, public.questions
  to authenticated;

-- Enable RLS on all core tables
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.reviewers enable row level security;
alter table public.questions enable row level security;

-- Subjects policies
drop policy if exists "subjects_select_public" on public.subjects;
create policy "subjects_select_public"
  on public.subjects
  for select
  to anon, authenticated
  using (true);

drop policy if exists "subjects_insert_admin" on public.subjects;
create policy "subjects_insert_admin"
  on public.subjects
  for insert
  to authenticated
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "subjects_update_admin" on public.subjects;
create policy "subjects_update_admin"
  on public.subjects
  for update
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "subjects_delete_admin" on public.subjects;
create policy "subjects_delete_admin"
  on public.subjects
  for delete
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

-- Topics policies
drop policy if exists "topics_select_public" on public.topics;
create policy "topics_select_public"
  on public.topics
  for select
  to anon, authenticated
  using (true);

drop policy if exists "topics_insert_admin" on public.topics;
create policy "topics_insert_admin"
  on public.topics
  for insert
  to authenticated
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "topics_update_admin" on public.topics;
create policy "topics_update_admin"
  on public.topics
  for update
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "topics_delete_admin" on public.topics;
create policy "topics_delete_admin"
  on public.topics
  for delete
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

-- Reviewers policies (single permissive SELECT policy per role to prevent policy overlap)
drop policy if exists "reviewers_select_anon" on public.reviewers;
create policy "reviewers_select_anon"
  on public.reviewers
  for select
  to anon
  using (is_published = true);

drop policy if exists "reviewers_select_authenticated" on public.reviewers;
create policy "reviewers_select_authenticated"
  on public.reviewers
  for select
  to authenticated
  using (
    is_published = true
    or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  );

drop policy if exists "reviewers_insert_admin" on public.reviewers;
create policy "reviewers_insert_admin"
  on public.reviewers
  for insert
  to authenticated
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "reviewers_update_admin" on public.reviewers;
create policy "reviewers_update_admin"
  on public.reviewers
  for update
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "reviewers_delete_admin" on public.reviewers;
create policy "reviewers_delete_admin"
  on public.reviewers
  for delete
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

-- Questions policies
drop policy if exists "questions_select_anon" on public.questions;
create policy "questions_select_anon"
  on public.questions
  for select
  to anon
  using (is_published = true);

drop policy if exists "questions_select_authenticated" on public.questions;
create policy "questions_select_authenticated"
  on public.questions
  for select
  to authenticated
  using (
    is_published = true
    or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  );

drop policy if exists "questions_insert_admin" on public.questions;
create policy "questions_insert_admin"
  on public.questions
  for insert
  to authenticated
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "questions_update_admin" on public.questions;
create policy "questions_update_admin"
  on public.questions
  for update
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
  with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists "questions_delete_admin" on public.questions;
create policy "questions_delete_admin"
  on public.questions
  for delete
  to authenticated
  using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

-- Lightweight SECURITY INVOKER functions for egress-minimal catalog checks & aggregations.
-- All execute with the caller's RLS permissions and an empty search_path.

create or replace function public.get_catalog_version()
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
    s as (select count(*)::int as cnt, max(updated_at) as ts from public.subjects),
    t as (select count(*)::int as cnt, max(updated_at) as ts from public.topics),
    r as (select count(*)::int as cnt, max(updated_at) as ts from public.reviewers where is_published = true),
    q as (select count(*)::int as cnt, max(updated_at) as ts from public.questions where is_published = true)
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

create or replace function public.get_published_topic_question_stats()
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
  where q.is_published = true
  group by q.topic_id;
$$;

create or replace function public.search_published_catalog(
  search_query text,
  result_limit integer default 12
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
      '%' || lower(btrim(coalesce(search_query, ''))) || '%' as pattern,
      least(greatest(coalesce(result_limit, 12), 1), 30) as lim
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
      where lower(s.name) like p.pattern or lower(coalesce(s.description, '')) like p.pattern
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
      join public.subjects s on s.id = t.subject_id,
      params p
      where lower(t.name) like p.pattern or lower(coalesce(t.description, '')) like p.pattern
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
      join public.topics t on t.id = r.topic_id
      join public.subjects s on s.id = t.subject_id,
      params p
      where r.is_published = true
        and lower(r.title) like p.pattern
      order by r.updated_at desc
      limit (select lim from params)
    )
  ) combined
  limit (select lim from params);
$$;

revoke all on function public.get_catalog_version() from public;
revoke all on function public.get_published_topic_question_stats() from public;
revoke all on function public.search_published_catalog(text, integer) from public;

grant execute on function public.get_catalog_version() to anon, authenticated;
grant execute on function public.get_published_topic_question_stats() to anon, authenticated;
grant execute on function public.search_published_catalog(text, integer) to anon, authenticated;
