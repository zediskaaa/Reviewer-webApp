-- 005: Customizable Subject Cover Images (Cloudflare R2-backed)
-- Adds lightweight cover image metadata & focal positioning to public.subjects,
-- enforces owner-scoped media_assets integrity, indexes the foreign key, and
-- updates asset reference / orphan cleanup RPCs so active covers are protected.

-- 1. Add cover image columns idempotently
alter table public.subjects
  add column if not exists cover_image_id uuid,
  add column if not exists cover_position_x smallint not null default 50,
  add column if not exists cover_position_y smallint not null default 50;

-- 2. Add constraints safely (idempotent DO blocks)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'subjects_cover_image_id_fkey'
      and conrelid = 'public.subjects'::regclass
  ) then
    alter table public.subjects
      add constraint subjects_cover_image_id_fkey
      foreign key (cover_image_id)
      references public.media_assets (id)
      on delete set null;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'subjects_cover_position_x_chk'
      and conrelid = 'public.subjects'::regclass
  ) then
    alter table public.subjects
      add constraint subjects_cover_position_x_chk
      check (cover_position_x between 0 and 100);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'subjects_cover_position_y_chk'
      and conrelid = 'public.subjects'::regclass
  ) then
    alter table public.subjects
      add constraint subjects_cover_position_y_chk
      check (cover_position_y between 0 and 100);
  end if;
end $$;

-- 3. Partial index on FK column for fast reference checks and ON DELETE SET NULL cascades
create index if not exists subjects_cover_image_id_idx
  on public.subjects (cover_image_id)
  where cover_image_id is not null;

-- 4. Owner-scoped cover image integrity guard (blocks cross-user asset IDOR at DB layer)
create or replace function public.validate_subject_cover_image_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cover_image_id is null then
    return new;
  end if;

  if not exists (
    select 1
    from public.media_assets ma
    where ma.id = new.cover_image_id
      and ma.user_id = new.user_id
      and ma.asset_kind = 'image'
      and ma.status = 'ready'
  ) then
    raise exception 'Cover image does not exist or is not owned by the current user.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_subjects_validate_cover_owner on public.subjects;
create trigger trg_subjects_validate_cover_owner
  before insert or update of cover_image_id on public.subjects
  for each row execute function public.validate_subject_cover_image_owner();

-- 5. Include subject covers in asset reference counting & orphan cleanup RPCs
create or replace function public.count_my_asset_references(p_asset_id uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  with needle as (
    select p_asset_id as asset_uuid, p_asset_id::text as id_str, (select auth.uid()) as uid
  )
  select (
    (
      select count(*)::int
      from public.subjects s, needle n
      where s.user_id = n.uid
        and s.cover_image_id = n.asset_uuid
    )
    +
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

create or replace function public.get_my_unreferenced_assets(p_grace_minutes integer default 10)
returns table (
  id uuid,
  object_key text,
  storage_provider text,
  size_bytes bigint,
  status text,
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
      timezone('utc', now()) as now_ts,
      timezone('utc', now()) - make_interval(mins => greatest(coalesce(p_grace_minutes, 10), 0)) as cutoff
  )
  select ma.id, ma.object_key, ma.storage_provider, ma.size_bytes, ma.status, ma.created_at
  from public.media_assets ma, me
  where ma.user_id = me.uid
    and (
      ma.status = 'failed'
      or (ma.status = 'pending' and ma.expires_at is not null and ma.expires_at <= me.now_ts)
      or (
        ma.status = 'ready'
        and ma.created_at <= me.cutoff
        and not exists (
          select 1
          from public.subjects s
          where s.user_id = me.uid
            and s.cover_image_id = ma.id
        )
        and not exists (
          select 1
          from public.reviewers r
          where r.user_id = me.uid
            and r.content_json is not null
            and r.content_json::text like '%' || ma.id::text || '%'
        )
        and not exists (
          select 1
          from public.questions q
          where q.user_id = me.uid
            and (
              (q.question_json is not null and q.question_json::text like '%' || ma.id::text || '%')
              or (q.explanation_json is not null and q.explanation_json::text like '%' || ma.id::text || '%')
              or q.answer::text like '%' || ma.id::text || '%'
            )
        )
      )
    )
  order by ma.created_at asc
  limit 100;
$$;

revoke all on function public.count_my_asset_references(uuid) from public, anon;
revoke all on function public.get_my_unreferenced_assets(integer) from public, anon;
grant execute on function public.count_my_asset_references(uuid) to authenticated;
grant execute on function public.get_my_unreferenced_assets(integer) to authenticated;
