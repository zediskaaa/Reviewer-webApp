-- 003: Rich-Text JSON Content, Private Compressed Image Storage, Quota Enforcement,
-- Enhanced Flashcards (Basic, Cloze, Image Occlusion), and Tags
-- Backward-compatible: preserves all existing reviewers.content (Markdown) and 6 quiz question types.

-- 1. Extend public.reviewers with validated Tiptap JSON and tags
alter table public.reviewers
  add column if not exists content_json jsonb,
  add column if not exists tags text[] not null default '{}';

alter table public.reviewers
  drop constraint if exists reviewers_content_json_object_chk,
  add constraint reviewers_content_json_object_chk check (
    content_json is null or jsonb_typeof(content_json) = 'object'
  ),
  drop constraint if exists reviewers_tags_count_chk,
  add constraint reviewers_tags_count_chk check (
    cardinality(tags) <= 10
  );

-- 2. Extend public.questions with rich-text display JSON, flashcard-only types, and tags
alter table public.questions
  add column if not exists question_json jsonb,
  add column if not exists explanation_json jsonb,
  add column if not exists tags text[] not null default '{}';

alter table public.questions
  drop constraint if exists questions_type_allowed_chk,
  add constraint questions_type_allowed_chk check (
    type in (
      'multiple_choice',
      'identification',
      'true_or_false',
      'modified_true_or_false',
      'enumeration',
      'matching',
      'flashcard_basic',
      'flashcard_cloze',
      'flashcard_occlusion'
    )
  ),
  drop constraint if exists questions_question_json_object_chk,
  add constraint questions_question_json_object_chk check (
    question_json is null or jsonb_typeof(question_json) = 'object'
  ),
  drop constraint if exists questions_explanation_json_object_chk,
  add constraint questions_explanation_json_object_chk check (
    explanation_json is null or jsonb_typeof(explanation_json) = 'object'
  ),
  drop constraint if exists questions_tags_count_chk,
  add constraint questions_tags_count_chk check (
    cardinality(tags) <= 10
  );

-- 3. Minimal image metadata table for ownership, reference checks, and quota enforcement
create table if not exists public.study_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null,
  byte_size integer not null,
  width integer not null,
  height integer not null,
  sha256 text,
  alt_text text,
  created_at timestamptz not null default timezone('utc', now()),
  constraint study_images_mime_chk check (
    mime_type in ('image/jpeg', 'image/png', 'image/webp')
  ),
  constraint study_images_size_chk check (byte_size > 0 and byte_size <= 2097152),
  constraint study_images_width_chk check (width > 0 and width <= 4096),
  constraint study_images_height_chk check (height > 0 and height <= 4096),
  constraint study_images_path_owner_chk check (
    storage_path like (user_id::text || '/%')
  ),
  constraint study_images_alt_length_chk check (
    alt_text is null or char_length(alt_text) <= 300
  )
);

drop trigger if exists trg_study_images_immutable_owner on public.study_images;
create trigger trg_study_images_immutable_owner
  before update on public.study_images
  for each row execute function public.prevent_user_id_change();

create index if not exists study_images_user_created_idx
  on public.study_images (user_id, created_at desc);

create index if not exists study_images_user_sha256_idx
  on public.study_images (user_id, sha256)
  where sha256 is not null;

revoke all on public.study_images from public, anon;
grant select, insert, update, delete on public.study_images to authenticated;

alter table public.study_images enable row level security;

drop policy if exists "study_images_select_own" on public.study_images;
create policy "study_images_select_own"
  on public.study_images for select to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

drop policy if exists "study_images_insert_own" on public.study_images;
create policy "study_images_insert_own"
  on public.study_images for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

drop policy if exists "study_images_update_own" on public.study_images;
create policy "study_images_update_own"
  on public.study_images for update to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()))
  with check ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

drop policy if exists "study_images_delete_own" on public.study_images;
create policy "study_images_delete_own"
  on public.study_images for delete to authenticated
  using ((select auth.uid()) = user_id and (select private.is_active_verified_user()));

-- 4. Private Supabase Storage bucket (`study-images`) + user-scoped Storage RLS
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'study-images',
  'study-images',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "study_images_storage_select_own" on storage.objects;
create policy "study_images_storage_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'study-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_verified_user())
  );

drop policy if exists "study_images_storage_insert_own" on storage.objects;
create policy "study_images_storage_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'study-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_verified_user())
  );

drop policy if exists "study_images_storage_update_own" on storage.objects;
create policy "study_images_storage_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'study-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_verified_user())
  )
  with check (
    bucket_id = 'study-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_verified_user())
  );

drop policy if exists "study_images_storage_delete_own" on storage.objects;
create policy "study_images_storage_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'study-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_verified_user())
  );

-- 5. Updated catalog & topic stats helpers (distinguishes quiz questions from total flashcards)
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
    q as (
      select
        count(*) filter (
          where type in (
            'multiple_choice',
            'identification',
            'true_or_false',
            'modified_true_or_false',
            'enumeration',
            'matching'
          )
        )::int as quiz_cnt,
        count(*)::int as total_cnt,
        max(updated_at) as ts
      from public.questions
      where user_id = (select uid from me)
    )
  select
    concat_ws(
      '|',
      coalesce(extract(epoch from s.ts)::bigint, 0), s.cnt,
      coalesce(extract(epoch from t.ts)::bigint, 0), t.cnt,
      coalesce(extract(epoch from r.ts)::bigint, 0), r.cnt,
      coalesce(extract(epoch from q.ts)::bigint, 0), q.quiz_cnt, q.total_cnt
    ) as catalog_version,
    s.cnt as subject_count,
    t.cnt as topic_count,
    r.cnt as reviewer_count,
    q.quiz_cnt as question_count
  from s, t, r, q;
$$;

drop function if exists public.get_my_topic_question_stats();
create function public.get_my_topic_question_stats()
returns table (
  topic_id uuid,
  question_count integer,
  flashcard_count integer,
  latest_updated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    q.topic_id,
    count(*) filter (
      where q.type in (
        'multiple_choice',
        'identification',
        'true_or_false',
        'modified_true_or_false',
        'enumeration',
        'matching'
      )
    )::int as question_count,
    count(*)::int as flashcard_count,
    max(q.updated_at) as latest_updated_at
  from public.questions q
  where q.user_id = (select auth.uid())
  group by q.topic_id;
$$;

-- 6. Concurrency-safe image quota reservation & registration (SECURITY INVOKER)
create or replace function public.register_study_image(
  p_id uuid,
  p_storage_path text,
  p_mime_type text,
  p_byte_size integer,
  p_width integer,
  p_height integer,
  p_sha256 text default null,
  p_alt_text text default null,
  p_quota_bytes bigint default 5242880
)
returns table (
  id uuid,
  storage_path text,
  used_bytes bigint
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_used bigint := 0;
  v_limit bigint := greatest(coalesce(p_quota_bytes, 5242880), 1048576);
begin
  if v_uid is null or not (select private.is_active_verified_user()) then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  -- Serialize concurrent uploads for this user so quota cannot be exceeded by parallel requests
  perform pg_advisory_xact_lock(hashtext('study_img:' || v_uid::text));

  select coalesce(sum(si.byte_size), 0)::bigint
    into v_used
  from public.study_images si
  where si.user_id = v_uid;

  if v_used + p_byte_size > v_limit then
    raise exception 'Storage quota exceeded (% bytes used of % bytes allowed).', v_used, v_limit
      using errcode = 'P0001';
  end if;

  insert into public.study_images (
    id, user_id, storage_path, mime_type, byte_size, width, height, sha256, alt_text
  )
  values (
    p_id, v_uid, p_storage_path, p_mime_type, p_byte_size, p_width, p_height, p_sha256, p_alt_text
  );

  return query
  select p_id, p_storage_path, (v_used + p_byte_size)::bigint;
end;
$$;

create or replace function public.get_my_storage_usage()
returns table (
  used_bytes bigint,
  image_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(si.byte_size), 0)::bigint as used_bytes,
    count(*)::int as image_count
  from public.study_images si
  where si.user_id = (select auth.uid());
$$;

create or replace function public.count_my_image_references(p_image_id uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  with needle as (
    select p_image_id::text as id_str, (select auth.uid()) as uid
  )
  select (
    (
      select count(*)::int
      from public.reviewers r, needle n
      where r.user_id = n.uid
        and r.content_json is not null
        and r.content_json::text like '%' || n.id_str || '%'
    )
    +
    (
      select count(*)::int
      from public.questions q, needle n
      where q.user_id = n.uid
        and (
          (q.question_json is not null and q.question_json::text like '%' || n.id_str || '%')
          or (q.explanation_json is not null and q.explanation_json::text like '%' || n.id_str || '%')
          or q.answer::text like '%' || n.id_str || '%'
        )
    )
  )::int;
$$;

create or replace function public.get_my_unreferenced_images(p_grace_minutes integer default 15)
returns table (
  id uuid,
  storage_path text,
  byte_size integer,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select
      (select auth.uid()) as uid,
      timezone('utc', now()) - make_interval(mins => greatest(coalesce(p_grace_minutes, 15), 0)) as cutoff
  )
  select si.id, si.storage_path, si.byte_size, si.created_at
  from public.study_images si, me
  where si.user_id = me.uid
    and si.created_at <= me.cutoff
    and not exists (
      select 1
      from public.reviewers r
      where r.user_id = me.uid
        and r.content_json is not null
        and r.content_json::text like '%' || si.id::text || '%'
    )
    and not exists (
      select 1
      from public.questions q
      where q.user_id = me.uid
        and (
          (q.question_json is not null and q.question_json::text like '%' || si.id::text || '%')
          or (q.explanation_json is not null and q.explanation_json::text like '%' || si.id::text || '%')
          or q.answer::text like '%' || si.id::text || '%'
        )
    )
  order by si.created_at asc
  limit 100;
$$;

revoke all on function public.get_my_catalog_version() from public, anon;
revoke all on function public.get_my_topic_question_stats() from public, anon;
revoke all on function public.register_study_image(uuid, text, text, integer, integer, integer, text, text, bigint) from public, anon;
revoke all on function public.get_my_storage_usage() from public, anon;
revoke all on function public.count_my_image_references(uuid) from public, anon;
revoke all on function public.get_my_unreferenced_images(integer) from public, anon;

grant execute on function public.get_my_catalog_version() to authenticated;
grant execute on function public.get_my_topic_question_stats() to authenticated;
grant execute on function public.register_study_image(uuid, text, text, integer, integer, integer, text, text, bigint) to authenticated;
grant execute on function public.get_my_storage_usage() to authenticated;
grant execute on function public.count_my_image_references(uuid) to authenticated;
grant execute on function public.get_my_unreferenced_images(integer) to authenticated;
